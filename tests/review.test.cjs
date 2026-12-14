const { test } = require('node:test')
const assert = require('node:assert/strict')
const ft = require('../api/flighttrace.cjs')
const { presets } = require('../circuit')
const call = (input) => ft.run('review', input)
test('known slide response, margins, two resolutions', () => {
  const { baseline: a, candidate: b } = call()
  assert.equal(a.verdict, 'Pass')
  assert.equal(b.verdict, 'Fail')
  assert.ok(Math.abs(a.nominal.travelMm - 74.34775) < 0.0001)
  assert.ok(Math.abs(b.nominal.peakA - 5.710458) < 0.00001)
  assert.ok(b.refined.travelMarginMm < 0 && b.refined.currentMarginA < 0)
  assert.equal(call({ limits: { peakA: 5.23 } }).baseline.verdict, 'Step sensitive')
})
test('multi edit is isolated, keeps controller and source mode', () => {
  const base = structuredClone(presets.stage)
  const r = call({ base, request: 'mass 750 g, V1 11 V and R1 3 ohm' })
  assert.deepEqual(base, presets.stage)
  assert.equal(r.candidate.config.mass, 0.75)
  assert.match(r.candidate.config.net, /DRIVE 11\nR1 vin arm 3/)
  assert.equal(r.candidate.config.code, base.code)
})
test('fail closed on ambiguous or unsupported inputs', () => {
  for (const request of [
    'mass 3 A',
    'mass 1 kg, load 5 kg',
    'R1 5 V',
    'V7 10',
    'R1 0',
    'mass -2',
    'mass 3; run code',
    'Set mass to 1.2 kg',
  ])
    assert.throws(() => call({ request }))
  assert.throws(() => call({ base: presets.rc }))
  assert.throws(() => call({ limits: { atMs: 2000 } }))
  assert.throws(() => call({ limits: { current: 2 } }))
})
// Reference peak: independent RK4 integration of the same slide equations at 1 us with a
// continuous controller gives 5.5192 A for 1.56 kg (measured, simulated, no hardware). Backward
// Euler samples 5.3383 A at 1500 steps and 5.4239 A at 3000 steps, both under the 5.5 A limit.
test('payload +30% is not passed while the step trend crosses the current limit', () => {
  const review = require('../review')
  const r = review.run({ request: 'Increase payload by 30%' })
  const c = r.candidate
  assert.ok(c.nominal.passed && c.refined.passed)
  assert.ok(Math.abs(c.extrapolated.peakA - 5.5192) < 0.02)
  assert.ok(c.extrapolated.peakA > r.limits.peakA)
  assert.equal(c.extrapolated.passed, false)
  assert.equal(c.verdict, 'Step sensitive')
  assert.equal(r.baseline.verdict, 'Pass')
  assert.ok(Math.abs(r.baseline.extrapolated.peakA - 5.4295) < 0.02)
  assert.deepEqual(review.tune(r), [])
  assert.equal(
    review.tune(review.run({ request: 'Increase payload by 30%', limits: { peakA: 5.6 } })).length,
    7
  )
})
test('a proposal is a preview: inputs stay frozen and results do not alias them', () => {
  const review = require('../review')
  const base = structuredClone(presets.stage)
  const frozen = Object.freeze(structuredClone(presets.stage))
  const r = review.run({ base, request: 'Increase payload by 30%, R1 3 ohm' })
  review.run({ base: frozen, request: 'Increase payload by 30%' })
  assert.deepEqual(base, presets.stage)
  assert.notEqual(r.candidate.config, base)
  assert.equal(r.candidate.config.mass, 1.56)
  assert.deepEqual(
    r.edits.map((e) => [e.key, e.before, e.after]),
    [
      ['mass', 1.2, 1.56],
      ['R1', 2, 3],
    ]
  )
  // Undo data: the baseline held by the result must stay the evaluated one.
  base.mass = 9
  assert.equal(r.baseline.config.mass, 1.2)
  assert.deepEqual(r.baseline.config, presets.stage)
  // A changed bench no longer matches the evaluated baseline, so the result is stale.
  assert.notDeepEqual(base, r.baseline.config)
})
