'use strict'
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { spawnSync } = require('node:child_process')
const policy = require('../api/energy91.cjs')
const E = require('../tools/energy90.cjs')
const W = require('../tools/workload91.cjs')
const readings = (values) =>
  values.map((joulesPerResult, i) => ({ mode: policy.order[i], operations: 12, joulesPerResult }))

test('Exact CPU reuse stays on unless both equal-work comparisons favor fresh by at least 5%', () => {
  assert.equal(policy.preferReuse(readings([0.95, 1, 1, 0.95])), false)
  for (const values of [
    [1, 0.8, 0.82, 1],
    [0.9, 1, 1, 1.1],
    [0.95, 1, 1, 0.951],
    [NaN, 1, 1, 0.9],
    [0, 1, 1, 0.8],
    [1, Infinity, 1, 0.8],
  ]) {
    assert.equal(policy.preferReuse(readings(values)), true)
  }
  const trials = readings([0.8, 1, 1, 0.87])
  assert.equal(policy.preferReuse(trials.slice(1)), true)
  trials[3].operations = 8
  assert.equal(policy.preferReuse(trials), true)
  trials[3].operations = 12
  trials[2].mode = 'fresh'
  assert.equal(policy.preferReuse(trials), true)
})
test('CPU preference expires automatically and ignores unknown, future or mismatched markers', () => {
  const now = Date.now(),
    id = policy.fingerprint()
  const record = { at: now, id, trials: readings([0.8, 1, 1, 0.9]) }
  assert.equal(policy.readChoice(record, id, now), false)
  assert.equal(policy.readChoice(record, id, now + 30 * 86400000), true)
  assert.equal(policy.readChoice(record, id, now - 1), true)
  assert.equal(policy.readChoice(record, 'wrong', now), true)
  assert.equal(policy.readChoice({}, id, now), true)
})
test('Equal cycle planning accounts for setup, reserves sampler margins and rejects short or excessive work', () => {
  const pilots = [
    { mode: 'fresh', ms: 3200, durations: [1900, 1200] },
    { mode: 'cached', ms: 1600, durations: [900, 600] },
  ]
  assert.deepEqual(W.plan(pilots), { cycles: 3, intervals: 41 })
  assert.throws(() => W.plan(pilots.slice(1)))
  pilots[0].ms = 17000
  assert.throws(() => W.plan(pilots))
  pilots[0].ms = 3200
  pilots[1].durations[1] = 1
  assert.throws(() => W.plan(pilots))
})
test('Extended power windows change only bounded sample count and still require complete telemetry', () => {
  assert.deepEqual(E.sampleArgs(), E.args)
  for (const invalid of [0, 19, 21.1, 81, '20', NaN]) assert.throws(() => E.sampleArgs(invalid))
  const args = E.sampleArgs(41)
  assert.equal(args[args.indexOf('-n') + 1], '41')
  args[args.indexOf('-n') + 1] = '20'
  assert.deepEqual(args, E.args)
  const r = E.reader(41)
  for (let i = 1; i <= 41; i++) {
    const t = i * 200
    r.line('*** Sampled system activity (clock) (200ms elapsed) ***', t)
    r.line('CPU Power: 4 W', t)
    r.line('GPU Power: 0 mW', t)
    if (i === 40) assert.throws(() => r.finish())
  }
  const x = E.integrate(r.finish(), { mode: 'fresh', operations: 12, start: 800, end: 5000 })
  assert.ok(Math.abs(x.joulesPerResult - 1.4) < 1e-10)
})
test(
  'Measurement never requests privileges on an unsupported system',
  { skip: process.platform === 'darwin' && process.arch === 'arm64' },
  () => {
    const result = spawnSync(
      process.execPath,
      [require.resolve('../tools/mac91.cjs'), '--measure'],
      { encoding: 'utf8' }
    )
    assert.equal(result.status, 1)
    assert.match(result.stderr, /physical Apple Silicon Mac/)
  }
)
test('Cancelled work cannot earn credit', async () => {
  await assert.rejects(W.block('fresh', [], 1, AbortSignal.abort()), { name: 'AbortError' })
})
test('32-station XR controls match both CPU routes including both first fills', async () => {
  const cases = await W.controls()
  assert.equal(cases.length, 2)
  for (const mode of ['fresh', 'cached']) {
    const result = await W.block(mode, cases, 1)
    assert.equal(result.operations, 4)
    assert.equal(result.solves, mode === 'fresh' ? 4 : 2)
    assert.equal(result.reuses, mode === 'cached' ? 2 : 0)
    assert.ok(result.ms >= result.durations[0])
  }
})
