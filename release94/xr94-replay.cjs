'use strict'
// Executed in an ephemeral, read-only Node child by tests/xr94-hosted.test.cjs.
// No browser, accounts, persistent caches or user projects.
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const M = require('./r14-mesh')
const P = require('./r14-properties')
const D = require('./r14-dynamics')
const L = require('./linked')
const X = require('./xr87')
const R = require('./revision87')
const Replay = require('./replay91')
const Design = require('./capture/design94')

// Encode every scalar, field and array position. Keep signed zero and undefined.
// JSON alone would lose both. Reject arrays with holes and unsupported types.
function fingerprint(value) {
  const bytes = Buffer.alloc(8)
  let numbers = 0
  function encode(x) {
    if (typeof x === 'number') {
      assert(Number.isFinite(x))
      numbers++
      bytes.writeDoubleBE(x)
      return 'd' + bytes.toString('hex')
    }
    if (x === undefined) return 'u'
    if (x === null || typeof x === 'string' || typeof x === 'boolean') return JSON.stringify(x)
    if (Array.isArray(x)) {
      assert.equal(Object.keys(x).length, x.length)
      return (
        '[' +
        Array.from(x, (v, i) => {
          assert(Object.hasOwn(x, i))
          return encode(v)
        }).join(',') +
        ']'
      )
    }
    assert.equal(typeof x, 'object')
    assert([Object.prototype, null].includes(Object.getPrototypeOf(x)))
    return (
      '{' +
      Object.keys(x)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + encode(x[k]))
        .join(',') +
      '}'
    )
  }
  const digest = createHash('sha256').update(encode(value)).digest('hex')
  return { digest, numbers }
}
function cases(sources, base) {
  const rows = []
  function add(id, change = () => {}) {
    const d = structuredClone(base)
    change(d)
    rows.push([id, d])
  }
  add('baseline')
  for (const { id } of sources)
    add(id, (d) => {
      d.edits[id] = { ...d.edits[id], move: [0, 0, 1] }
    })
  for (const id of ['P51', 'P30', 'P33'])
    add('enter ' + id, (d) => {
      const p = sources.find((p) => p.id === id)
      d.edits[id] = { move: [0, 350.5 - (p.minMm[1] + p.maxMm[1]) / 2, 0] }
    })
  add('return')
  add('avionics mass', (d) => {
    d.equipment.find((e) => e.id === 'avionics').massG += 20
  })
  add('avionics center', (d) => {
    d.equipment.find((e) => e.id === 'avionics').centerMm[0] += 25
  })
  add('density', (d) => {
    d.densityGcm3 = { LWPLA: 0.52, PETG: 1.14 }
  })
  for (const [key, val] of Object.entries({ reserve: 30, speed: 22, ambient: 33, wh: 120 }))
    add(key, (d) => {
      d.powerPack = { ...L.defaults(), [key]: val }
    })
  add('rename', (d) => {
    d.name = 'XR review copy'
  })
  add('restore')
  add('repeat')
  assert.equal(rows.length, 111)
  return rows
}
function gusts(fast, full, design) {
  const opts = {
    scenario: 'gust',
    dt: 0.01,
    seed: 75,
    assist: true,
    powerPack: L.defaults(),
    batteryMassG: design.equipment.find((e) => e.id === 'battery').massG,
  }
  const replay = Replay.create()
  const outputs = []
  for (const revised of [false, true]) {
    const commands = Array.from({ length: 1200 }, (_, i) =>
      revised && i >= 1029 && i < 1049 ? { pitch: 0.04, roll: 0.12 } : {}
    )
    const inc = replay.run(fast, opts, commands)
    assert.equal(inc.audit.integrated, revised ? 200 : 1200)
    const state = globalThis.SWORT_CONTINUUM
    try {
      globalThis.SWORT_CONTINUUM = { enabled: false }
      D.resetWing()
      const sim = D.create(full, opts)
      const frames = [sim.state]
      for (const c of commands) {
        assert(!sim.state.stop)
        frames.push(sim.step(c))
      }
      const { dt, trim, info } = sim
      const direct = { dt, trim, info, frames }
      const comparison = R.compare(
        { dt: inc.dt, trim: inc.trim, info: inc.info, frames: inc.frames },
        direct
      )
      assert.equal(inc.frames.length, 1201)
      const checked = fingerprint(direct)
      assert.equal(comparison.numbers, checked.numbers)
      outputs.push(checked)
    } finally {
      if (state === undefined) delete globalThis.SWORT_CONTINUUM
      else globalThis.SWORT_CONTINUUM = state
    }
  }
  assert.notEqual(outputs[0].digest, outputs[1].digest)
  return outputs
}
async function main() {
  const load = () => M.load(undefined, { precompute: false })
  const source = await load(),
    reference = await load()
  assert.equal(source.length, 96)
  assert.equal(new Set(source.map((p) => p.id)).size, 96)
  const base = { name: 'XR-AHE-1', edits: M.repairedEdits(source), equipment: P.defaults() }
  const rows = cases(source, base)
  const candidate = await Design.open(),
    baseline = X.create()
  assert.equal(candidate.captured, true, 'Both 94 captures must be active')
  const measurement = { captured: 0, reused: 0, fullMs: 0, candidateMs: 0 }
  let triangleCount = 0,
    numbers = 0,
    baselineDigest,
    p26Digest,
    flights
  const records = []
  for (const [id, recipe] of rows) {
    const d = M.parse(M.stringify(recipe, reference), reference)
    const start = performance.now()
    const parts = M.build(reference, d.edits)
    const full = baseline.run(parts, d, { full: true }).data
    measurement.fullMs += performance.now() - start
    if (id === 'baseline') {
      triangleCount = parts.reduce((n, p) => n + p.pos.length / 9, 0)
      assert.equal(triangleCount, 520842)
    }
    const input = structuredClone(d)
    const tic = performance.now()
    const one = candidate.run(input)
    measurement.candidateMs += performance.now() - tic
    assert.equal(one.audit.captured93 + one.audit.reused93, 96)
    if (id === 'baseline') assert.equal(one.audit.captured93, 96)
    if (id === 'P26') assert(one.audit.reused93 >= 94)
    measurement.captured += one.audit.captured93
    measurement.reused += one.audit.reused93
    assert.equal(one.receipt.status, 'pass')
    assert.equal(full.model.parts.length, 96)
    assert.equal(full.liftCheck.status, 'pass')
    assert.equal(full.beamCheck.status, 'pass')
    assert.equal(Object.keys(full).length, 11)
    const comparison = R.compare(one.data, full)
    const checked = fingerprint(full)
    assert.equal(comparison.numbers, checked.numbers)
    numbers += checked.numbers
    records.push([id, checked.digest])
    if (id === 'baseline') baselineDigest = checked.digest
    if (id === 'P26') {
      p26Digest = checked.digest
      flights = gusts(one.data.model, full.model, d)
    }
  }
  assert.notEqual(baselineDigest, p26Digest)
  const out = {
    measurement,
    parts: source.length,
    triangles: triangleCount,
    groups: 11,
    edits: rows.length - 1,
    numbers,
    baselineDigest,
    p26Digest,
    allDesigns: fingerprint(records).digest,
    framesPerFlight: 1201,
    flights,
  }
  console.log(JSON.stringify(out))
}
main().catch((err) => {
  console.error(err.stack)
  process.exitCode = 1
})
