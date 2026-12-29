'use strict'
// From the extracted package: node tools/replay91.cjs [path/to/trusted/FlightTrace-90] [--uncached-reference]
const assert = require('node:assert/strict')
const path = require('node:path')
const M = require('../r14-mesh'),
  P = require('../r14-properties'),
  L = require('../linked')
const Replay = require('../replay91')
const source = '67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f'

async function fixture() {
  const src = await M.load()
  assert.equal(src.length, 96)
  assert.equal(M.sourceHash, source)
  const parts = M.build(src, M.repairedEdits(src))
  assert.equal(parts.filter(M.checked866).length, 9)
  const triangles = parts.reduce((s, p) => s + p.pos.length / 9, 0)
  assert.equal(triangles, 520842)
  const model = P.computeFresh(parts)
  assert.deepEqual(model.holdIds, [])
  assert.deepEqual(model.omittedIds, [])
  return { parts, model, triangles }
}

function direct(D, model, setup, inputs) {
  const sim = D.create(model, setup)
  const frames = [sim.state]
  for (const input of inputs) {
    if (sim.state.stop) break
    frames.push(sim.step(input))
  }
  return { dt: sim.dt, trim: sim.trim, info: sim.info, frames }
}
function check(ref, candidate) {
  let numbers = 0
  function walk(a, b) {
    if (typeof a === 'number') {
      if (!Number.isFinite(a) || !Object.is(a, b))
        throw Error('A flight value differs or is non-finite')
      numbers++
    } else if (a && typeof a === 'object') {
      if (
        !b ||
        Object.getPrototypeOf(a) !== Object.getPrototypeOf(b) ||
        Object.keys(a).length !== Object.keys(b).length ||
        (Array.isArray(a) && a.length !== b.length)
      )
        throw Error('Different flight fields')
      for (const k of Object.keys(a)) {
        if (!Object.hasOwn(b, k)) throw Error('Missing ' + k)
        walk(a[k], b[k])
      }
    } else if (!Object.is(a, b)) throw Error('Different discrete event')
  }
  for (const k of ['dt', 'trim', 'info', 'frames']) walk(ref[k], candidate[k])
  return { frames: ref.frames.length, numbers }
}

const profiles = [
  ['calm', 12],
  ['gust', 12],
  ['crosswind', 12],
  ['power', 40],
  ['approach', 40],
  ['touchdown', 40],
  ['ridge', 60],
  ['manual', 6],
]
function measure(run) {
  const start = performance.now()
  const data = run()
  return { data, ms: performance.now() - start }
}
async function compare(reference, uncached = false) {
  const at = reference ? path.resolve(reference) : path.resolve(__dirname, '..')
  const D = require(path.join(at, 'r14-dynamics'))
  // The normal reference starts a new integration using production settings.
  // An independent correctness pass can opt out of all prior Continuum paths.
  function referenceRun(model, setup, sequence) {
    if (!uncached) return direct(D, model, setup, sequence)
    const prior = globalThis.SWORT_CONTINUUM
    try {
      globalThis.SWORT_CONTINUUM = { enabled: false }
      D.resetWing()
      return direct(D, model, setup, sequence)
    } finally {
      if (prior === undefined) delete globalThis.SWORT_CONTINUUM
      else globalThis.SWORT_CONTINUUM = prior
    }
  }
  const { model, triangles } = await fixture()
  const rows = []
  let totalNumbers = 0,
    totalFrames = 0
  function audit(a, b) {
    const counts = check(a, b)
    totalNumbers += counts.numbers
    totalFrames += counts.frames
  }
  for (const [id, seconds] of profiles)
    for (const coupled of [false, true]) {
      const manual = id === 'manual',
        dt = manual ? 0.005 : 0.01
      const setup = {
        scenario: manual ? 'calm' : id,
        assist: !manual,
        dt,
        seed: 75,
        ...(coupled ? { powerPack: L.defaults(), batteryMassG: 720 } : {}),
      }
      const sequence = Array.from({ length: Math.round(seconds / dt) }, (_, i) =>
        manual ? { pitch: i < 65 ? 0.02 : 0, roll: i < 40 ? 0.1 : 0 } : {}
      )
      const batch = Replay.create()
      const base = measure(() => referenceRun(model, setup, sequence))
      const cold = measure(() => batch.run(model, setup, sequence))
      audit(base.data, cold.data)
      const end = base.data.frames.length - 1
      const air = base.data.frames.findIndex((s) => s.touchdown)
      const pivot = Math.floor((air > 0 ? air - 1 : end) * 0.85)
      for (let i = pivot; i < Math.min(pivot + 20, end); i++)
        sequence[i] = { roll: 0.12, pitch: 0.04 }
      let a, b
      for (const method of rows.length % 2 ? ['full', 'incremental'] : ['incremental', 'full']) {
        if (method === 'full') a = measure(() => referenceRun(model, setup, sequence))
        else b = measure(() => batch.run(model, setup, sequence))
      }
      audit(a.data, b.data)
      const { avoided, prefix, bridge, integrated } = b.data.audit
      assert.equal(prefix, pivot)
      assert.equal(avoided + integrated, a.data.frames.length - 1)
      assert.ok(bridge < Replay.stride)
      assert.equal(cold.data.frames[pivot], b.data.frames[pivot])
      assert.notEqual(cold.data.frames[pivot + 1], b.data.frames[pivot + 1])
      assert.notDeepEqual(cold.data.frames[pivot + 1], b.data.frames[pivot + 1])
      const repeat = measure(() => batch.run(model, setup, sequence))
      assert.equal(repeat.data.audit.integrated, 0)
      audit(a.data, repeat.data)
      rows.push({
        id,
        coupled,
        dt,
        seconds,
        pivot,
        requestedSteps: sequence.length,
        steps: a.data.frames.length - 1,
        avoided,
        bridge,
        integrated,
        coldDirectMs: base.ms,
        coldMs: cold.ms,
        fullMs: a.ms,
        incrementalMs: b.ms,
        repeatedMs: repeat.ms,
        terminal: a.data.frames.at(-1).stop,
      })
    }
  const total = (k) => rows.reduce((n, r) => n + r[k], 0)
  return {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    source,
    parts: 96,
    triangles,
    reference: reference ? 'External trusted dynamics module' : 'Same-build direct dynamics',
    ...(uncached ? { uncachedReference: true } : {}),
    scope:
      'Sixteen histories each checked at baseline, after a 0.2 s command edit (0.1 s manual), and on repeat. The edit starts 85% through the original flight or airborne segment. Time excludes CAD load, control generation and final equality comparisons. It includes trim on full solves, command intake, checkpoints, restoration, bridge comparisons, and frame retention on incremental runs. Timings are diagnostic. No energy or physical validation.',
    comparisons: rows.length * 3,
    exactNumbers: totalNumbers,
    checkedFrames: totalFrames,
    mismatches: 0,
    coldDirectMs: total('coldDirectMs'),
    coldMs: total('coldMs'),
    fullMs: total('fullMs'),
    incrementalMs: total('incrementalMs'),
    ratio: total('fullMs') / total('incrementalMs'),
    wins: rows.filter((r) => r.incrementalMs < r.fullMs).length,
    steps: total('steps'),
    avoided: total('avoided'),
    bridge: total('bridge'),
    integrated: total('integrated'),
    repeatedMs: total('repeatedMs'),
    rows,
  }
}
if (require.main === module) {
  const args = process.argv.slice(2)
  compare(
    args.find((arg) => arg !== '--uncached-reference'),
    args.includes('--uncached-reference')
  )
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => {
      console.error(e)
      process.exitCode = 1
    })
}
module.exports = { fixture, direct, check, compare }
