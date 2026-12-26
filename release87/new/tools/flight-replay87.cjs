'use strict'
// From the Studio root: node tools/flight-replay87.cjs [path/to/pristine/SWORT-86.6]
// All calculations are local. No trajectory, trim or power state is reused.
// A pristine reference is optional. Without it, use this release's full recomputation.
const assert = require('node:assert/strict')
const { performance } = require('node:perf_hooks')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const fixture = 'docs/866/XR-AHE-1-86.6.json'
const pins = {
  'data/article-14-source.zip': '67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f',
  'data/article-14.json': '954874990a41b9ed72969acd6d57592c68e3e77783bb34c7ff3a28afbea3ee17',
  [fixture]: '6dcefa9079069fc2683805cb5e8ee17adbf87742442f415d443a52eab4834985',
  'data/r14-site76.js': '7fa14711e0110790ae0eef97aa33b50e66186040acdbdcfff11d529463c1640c',
  'r14-mesh.js': '18c0fcff6c1951f496bb1545ff8e996a24665a6dd59bae3f5c6eb695847649db',
  'r14-properties.js': '27ac749b7c58dd05e7b11d355d06b25c9b5dc67344ff42ca01681dc08fcfa75a',
  'r14-dynamics.js': '02a3d916deb8bf59ef0701da693f344da80b4e08470febc11bdd4a3808f544d2',
  'r14-environment.js': '082c425f981e4ae31b95296ae4b38907c009741fd77a085b88ca2b001cb1a3a3',
  'mesh-repair.js': '0f7784476e6a26d84e082632b1f23c3fc546cdb291d2b04577e89b5d9fc67526',
  'linked.js': '5fac4267621208c65bc833d7c8f10d88be59d4c19a5c8e0fbb506d616fc29b86',
}
function open(dir, pristine) {
  const hashes = {}
  for (const [name, expected] of Object.entries(pins)) {
    const bytes = fs.readFileSync(path.join(dir, name))
    hashes[name] = createHash('sha256').update(bytes).digest('hex')
    if (pristine || name.includes('/')) assert.equal(hashes[name], expected, 'Unexpected ' + name)
  }
  const lib = (name) => require(path.join(dir, name))
  return {
    M: lib('r14-mesh'),
    P: lib('r14-properties'),
    D: lib('r14-dynamics'),
    L: lib('linked'),
    hashes,
  }
}

const revisions = [
  'Repaired XR',
  'Avionics +20 g',
  'Avionics +20 g and +40 mm X',
  'P40 rotation +4 deg Y',
  'Extended pack',
  'Undo to repaired XR',
]
function revision(base, i, defaults) {
  const d = structuredClone(base)
  const avionics = d.equipment.find((e) => e.id === 'avionics')
  if (i === 1 || i === 2) avionics.massG += 20
  if (i === 2) avionics.centerMm[0] += 40
  if (i === 3) d.edits.P40 = { rot: [0, 4, 0] }
  if (i === 4) {
    d.equipment.find((e) => e.id === 'battery').massG = 910
    d.powerPack = { ...defaults, volts: 22.2, wh: 155, mohm: 34, amps: 30 }
  }
  return JSON.stringify(d)
}
const profiles = [
  ['calm', 8],
  ['gust', 8],
  ['crosswind', 8],
  ['power', 40],
  ['approach', 40],
  ['touchdown', 40],
  ['ridge', 80],
  ['pulse', 5],
]
const now = () => performance.now()
const med = (xs) => {
  const a = [...xs].sort((x, y) => x - y)
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2
}
const sum = (a) => a.reduce((s, x) => s + x, 0)
async function prepare(lib, recipe, prior, full, pristine) {
  const { M, P } = lib
  const t = now()
  // Loading pristine CAD again guarantees a fresh WeakMap identity for every
  // source, including the nine repaired parts. Time this separately.
  const source = prior ? prior.source : await M.load()
  const loadMs = prior ? 0 : now() - t
  const start = now()
  const design = M.parse(recipe, source)
  const parts = prior
    ? source.map((s, i) =>
        JSON.stringify(prior.design.edits[s.id]) === JSON.stringify(design.edits[s.id])
          ? prior.parts[i]
          : M.apply(s, design.edits[s.id])
      )
    : M.build(source, design.edits)
  const compute = full && !pristine ? P.computeFresh : P.compute
  const model = compute(parts, design.equipment, design)
  const modelMs = now() - start
  assert.equal(parts.length, 96)
  assert.equal(parts.filter(M.checked866).length, 9)
  assert.deepEqual(model.holdIds, [])
  assert.deepEqual(model.omittedIds, [])
  const dense = P.denseStations(model.wingStations)
  assert.equal(dense.length, 81)
  return { source, design, parts, model, dense, loadMs, modelMs }
}
function fly(lib, prepared, profile, seconds, coupled) {
  const { model, design } = prepared
  const manual = profile === 'pulse'
  const dt = manual ? 0.005 : 0.01
  const cfg = {
    scenario: manual ? 'calm' : profile,
    assist: !manual,
    dt,
    seed: 75,
    ...(coupled
      ? {
          powerPack: design.powerPack ?? lib.L.defaults(),
          batteryMassG: design.equipment.find((e) => e.id === 'battery').massG,
        }
      : {}),
  }
  const t = now()
  const sim = lib.D.create(model, cfg)
  const created = now()
  const frames = [sim.state]
  for (let i = 0; i < Math.round(seconds / dt) && !sim.state.stop; i++) {
    frames.push(
      manual ? sim.step({ roll: i < 80 ? 0.22 : 0, pitch: i < 160 ? 0.085 : 0 }) : sim.step()
    )
  }
  const end = now()
  return {
    setupMs: created - t,
    stepMs: end - created,
    totalMs: end - t,
    frames,
    settings: { cfg, dt: sim.dt, trim: sim.trim, info: sim.info },
  }
}

// Compare raw values before serialization. Preserve -0 and absent keys, and
// reject non-finite numbers even if both builds produced the same NaN.
function exact(x, y, context) {
  let numbers = 0
  function walk(a, b) {
    if (typeof a === 'number') {
      if (!Number.isFinite(a)) throw Error(context + ' produced a non-finite value.')
      numbers++
    }
    if (a && typeof a === 'object') {
      const keys = Object.keys(a)
      if (
        !b ||
        typeof b !== 'object' ||
        Array.isArray(a) !== Array.isArray(b) ||
        keys.length !== Object.keys(b).length ||
        (Array.isArray(a) && a.length !== b.length)
      )
        return false
      for (const k of keys) if (!Object.hasOwn(b, k) || !walk(a[k], b[k])) return false
      return true
    }
    return Object.is(a, b)
  }
  if (!walk(x, y)) assert.deepStrictEqual(y, x, context + ' differs')
  return numbers
}
// The switch is synchronous and scoped to one in-memory trajectory.
function switched(enabled, evaluate) {
  const present = Object.hasOwn(globalThis, 'SWORT_CONTINUUM')
  const saved = globalThis.SWORT_CONTINUUM
  globalThis.SWORT_CONTINUUM = { ...saved, enabled }
  try {
    return evaluate()
  } finally {
    if (present) globalThis.SWORT_CONTINUUM = saved
    else delete globalThis.SWORT_CONTINUUM
  }
}
async function run(referenceDir) {
  const pristine = !!referenceDir
  const ref = open(pristine ? path.resolve(referenceDir) : root, pristine)
  const inc = open(root, false)
  if (!pristine)
    assert.equal(
      typeof ref.P.computeFresh,
      'function',
      'Expected the FlightTrace 87 full model path'
    )
  const base = JSON.parse(fs.readFileSync(path.join(root, fixture), 'utf8'))
  const reports = [],
    flights = []
  let previous
  for (let i = 0; i < revisions.length; i++) {
    const recipe = revision(base, i, ref.L.defaults())
    const a = await prepare(ref, recipe, null, true, pristine)
    const b = await prepare(inc, recipe, previous, false, false)
    const modelNumbers = exact(
      { model: a.model, dense: a.dense },
      { model: b.model, dense: b.dense },
      revisions[i]
    )
    reports.push({
      revision: revisions[i],
      massKg: a.model.massKg,
      cgMm: a.model.cgMm,
      reusedPartObjects: previous ? b.parts.filter((p, j) => p === previous.parts[j]).length : 0,
      modelNumbers,
      referenceLoadMs: a.loadMs,
      incrementalLoadMs: b.loadMs,
      referenceModelMs: a.modelMs,
      incrementalModelMs: b.modelMs,
    })
    previous = b
    for (const [profile, seconds] of profiles)
      for (const coupled of [false, true]) {
        const context = [revisions[i], profile, coupled ? 'coupled' : 'uncoupled'].join(' / ')
        // Alternate the order to limit systematic runtime/GC bias.
        const refFirst = (flights.length + i) % 2 === 0
        const left = () => switched(false, () => fly(ref, a, profile, seconds, coupled))
        const right = () => switched(true, () => fly(inc, b, profile, seconds, coupled))
        const [u, v] = refFirst ? [left(), right()] : [right(), left()].reverse()
        const setupNumbers = exact(u.settings, v.settings, context + ' settings')
        const n = u.frames.length
        assert.equal(n, v.frames.length, context + ' frame count')
        let frameNumbers = 0
        for (let k = 0; k < n; k++)
          frameNumbers += exact(u.frames[k], v.frames[k], context + ' frame ' + k)
        const last = u.frames[n - 1]
        assert.equal(!!last.pack, coupled)
        if (profile === 'power') assert.equal(last.powerLoss, true)
        if (profile === 'gust') assert(u.frames.some((f) => f.gust > 1.7))
        assert.equal(
          last.stop,
          {
            power: 'Ground contact',
            approach: 'Ground contact',
            touchdown: 'Skid stopped',
            ridge: 'Terrain contact',
          }[profile] ?? '',
          context
        )
        const times = (x) => ({ setupMs: x.setupMs, stepMs: x.stepMs, totalMs: x.totalMs })
        flights.push({
          revision: revisions[i],
          profile,
          coupled,
          dt: u.settings.dt,
          seed: 75,
          secondsLimit: seconds,
          comparedFrames: n,
          setupNumbers,
          frameNumbers,
          stop: last.stop || 'Time limit',
          endTimeS: last.t,
          northM: last.north,
          eastM: last.east,
          altitudeM: last.altitudeM,
          referenceFirst: refFirst,
          reference: times(u),
          incremental: times(v),
        })
      }
  }
  const trajectory = (key) => sum(flights.map((f) => f[key].totalMs))
  const times = (key) => {
    const loadMs = reports[0][key + 'LoadMs']
    const modelMs = sum(reports.map((r) => r[key + 'ModelMs']))
    const solveMs = trajectory(key)
    return {
      loadMs,
      modelMs,
      solveMs,
      oneLoadPlusAllModelsAndFlightsMs: loadMs + modelMs + solveMs,
    }
  }
  const reference = times('reference'),
    incremental = times('incremental')
  return {
    scope:
      'Simulation regression only. Every 6-DOF trajectory is reintegrated. No hardware or flight validation.',
    method: pristine
      ? 'Pinned 86.6 full model with fresh CAD per revision vs 87 incremental model'
      : '87 P.computeFresh with fresh CAD per revision and Continuum disabled for flight vs 87 incremental with Continuum enabled',
    timing:
      'One archive load per side plus model builds, trim and integration including frame retention. Extra reference reloads to force cache misses are listed separately. Excludes runtime launch, source hashing, equality checks and report writing. One run per configuration on a shared host.',
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cases: flights.length,
    frames: sum(flights.map((f) => f.comparedFrames)),
    frameNumbers: sum(flights.map((f) => f.frameNumbers)),
    setupNumbers: sum(flights.map((f) => f.setupNumbers)),
    modelNumbers: sum(reports.map((r) => r.modelNumbers)),
    mismatches: 0,
    maxAbsoluteDifference: 0,
    reference,
    incremental,
    extraReferenceLoadMs: sum(reports.slice(1).map((r) => r.referenceLoadMs)),
    medianPairedFlightTimeRatio: med(
      flights.map((f) => f.reference.totalMs / f.incremental.totalMs)
    ),
    referenceHashes: ref.hashes,
    incrementalHashes: inc.hashes,
    revisions: reports,
    flights,
  }
}

if (require.main === module)
  run(process.argv[2])
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => {
      console.error(e)
      process.exitCode = 1
    })
module.exports = { exact, run }
