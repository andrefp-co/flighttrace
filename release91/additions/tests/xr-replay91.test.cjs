'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const Replay = require('../replay91')
const D = require('../r14-dynamics'),
  L = require('../linked')
const { fixture, direct, check } = require('../tools/replay91.cjs')
const data = fixture()
const setup = { scenario: 'gust', seed: 75, powerPack: L.defaults(), batteryMassG: 720 }
const trace = (n) => Array.from({ length: n }, () => ({}))
function immutable(x) {
  if (!x || typeof x !== 'object') return
  assert.ok(Object.isFrozen(x))
  for (const child of Object.values(x)) immutable(child)
}

test('91 exact replay reacts to edited inputs, trim, wind, mass, environmental and power settings', async () => {
  const { model } = await data
  const m = structuredClone(model),
    config = structuredClone(setup),
    input = trace(317)
  const history = Replay.create()
  function compare(mode) {
    const result = history.run(m, config, input)
    check(direct(D, m, config, input), result)
    assert.equal(result.audit.mode, mode)
    return result
  }
  const old = compare('full')
  immutable(old)
  assert.throws(() => (old.frames[300].wind[2] = 999))
  assert.throws(() => (old.frames[300].pack.amps = 0))
  assert.equal(compare('reuse').audit.integrated, 0)
  input[266].roll = -0
  assert.equal(compare('suffix').audit.bridge, 16)
  input[266].pitch = 0.08
  const changed = compare('suffix')
  assert.strictEqual(changed.frames[266], old.frames[266])
  assert.notDeepEqual(changed.frames[267], old.frames[267])
  assert.equal(changed.audit.avoided, 250)
  assert.equal(changed.audit.integrated, 67)
  input.length = 200
  assert.equal(compare('reuse').frames.length, 201)
  input.push(...trace(53))
  compare('suffix')
  input[0].assist = false
  compare('full')
  for (const edit of [
    () => config.seed++,
    () => (config.height = 85),
    () => (config.scenario = 'crosswind'),
    () => (config.dt = 0.0025),
    () => config.powerPack.wh++,
    () => (config.batteryMassG += 10),
    () => (config.environment = 'field'),
    () => (config.friction = 0.5),
    () => (m.massKg += 0.02),
    () => (m.cgMm[0] += 0.1),
    () => (m.parts[0].minMm[0] += 0.01),
  ]) {
    edit()
    compare('full')
  }
  input.at(-1).pitch = NaN
  assert.throws(() => history.run(m, config, input), /range/)
  input.at(-1).pitch = 0
  compare('full')
  history.reset()
  compare('full')
})

test('91 callback traces and explicit opt-out always run fresh', async () => {
  const { model } = await data
  const history = Replay.create(),
    inputs = trace(70)
  let bias = 0
  const cfg = { windAt: () => [0, bias, 0] }
  const a = history.run(model, cfg, inputs)
  bias = 2
  const b = history.run(model, cfg, inputs)
  assert.equal(b.audit.mode, 'direct')
  assert.notDeepEqual(a.frames[70], b.frames[70])
  check(direct(D, model, cfg, inputs), b)
  const state = globalThis.SWORT_CONTINUUM
  try {
    globalThis.SWORT_CONTINUUM = { enabled: false }
    assert.equal(history.run(model, {}, inputs).audit.mode, 'direct')
  } finally {
    if (state === undefined) delete globalThis.SWORT_CONTINUUM
    else globalThis.SWORT_CONTINUUM = state
  }
  assert.throws(() => Replay.record(model, { controlAt: () => ({}) }), /External/)
})

test('91 fork and restore retain power, six-axis motion, turbulence, skid state and terminal events', async () => {
  const { model } = await data
  for (const [scenario, n, frame] of [
    ['gust', 930, 799],
    ['touchdown', 2600, 1817],
    ['ridge', 320, 313],
  ]) {
    const cfg = { ...setup, scenario }
    const s = Replay.record(model, cfg)
    const baseline = direct(D, model, cfg, trace(n))
    for (let i = 1; i < baseline.frames.length; i++) assert.deepEqual(s.step(), baseline.frames[i])
    if (scenario === 'touchdown') {
      assert.equal(baseline.frames[frame].phase, 'Skid')
      assert.equal(s.state.stop, 'Skid stopped')
      immutable(s.state)
    }
    const old = s.state
    assert.throws(() => s.branch(-1))
    assert.throws(() => s.branch(baseline.frames.length))
    const audit = s.branch(frame)
    assert.equal(audit.bridge, frame % 50)
    assert.equal(s.canUndo, true)
    assert.throws(() => s.branch(0), /Restore/)
    assert.deepEqual(s.state, baseline.frames[frame])
    const next = trace(n)
    next[frame].roll = 0.13
    const alternative = direct(D, model, cfg, next)
    for (let i = frame + 1; i < alternative.frames.length; i++)
      assert.deepEqual(s.step(next[i - 1]), alternative.frames[i])
    assert.equal(s.undo(), baseline.frames.length - 1)
    assert.strictEqual(s.state, old)
    assert.equal(s.canUndo, false)
    assert.throws(() => s.undo())
    s.branch(0)
    for (let i = 1; i <= 101; i++) assert.deepEqual(s.step(), baseline.frames[i])
  }
})

test('91 in-place Teton elevation changes invalidate replay despite an unchanged dataset label', async () => {
  const { model } = await data
  const cfg = { scenario: 'ridge' }
  const sequence = trace(71)
  const grid = require('../r14-environment').site()
  const at = grid.mid * grid.size + grid.mid
  const original = grid.dem[at]
  const batch = Replay.create()
  const first = batch.run(model, cfg, sequence)
  const live = Replay.record(model, cfg)
  live.step()
  try {
    grid.dem[at]++
    const next = batch.run(model, cfg, sequence)
    assert.equal(next.audit.mode, 'full')
    assert.notDeepEqual(next.frames[0], first.frames[0])
    check(direct(D, model, cfg, sequence), next)
    assert.throws(() => live.branch(0), /environment changed/)
  } finally {
    grid.dem[at] = original
  }
  live.branch(0)
  assert.deepEqual(live.state, first.frames[0])
})
