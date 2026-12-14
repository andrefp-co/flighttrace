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
