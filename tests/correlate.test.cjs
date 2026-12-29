const test = require('node:test')
const assert = require('node:assert/strict')
const { parse, compare, header } = require('../xr/correlate.js')
const workerHash = 'a'.repeat(64),
  predictionHash = 'b'.repeat(64)
const predictions = [
  {
    case: 'C01',
    domain: 'fixture',
    channel: 'length_mm',
    prediction: 4,
    worker_sha256: workerHash,
  },
]
const sample =
  'synthetic,r01,unit1,rig1,cal1,plan1,' +
  'c'.repeat(64) +
  ',' +
  predictionHash +
  ',C01,length_mm,4,0.25,0.5'
const [record] = parse(header + '\r\n' + sample + '\r\n')
const run = (records = [record], opts = {}) =>
  compare({ workerHash, predictionHash, predictions, records, ...opts })
test('inclusion, exclusion, and uncertainty boundaries', () => {
  for (const [observed, state] of [
    [4.25, 'within'],
    [3.75, 'within'],
    [4.75, 'uncertain'],
    [3.25, 'uncertain'],
    [3.24, 'outside'],
    [5, 'outside'],
  ]) {
    const r = run([{ ...record, observed }])
    assert.equal(r[state], 1)
    assert.equal(r.synthetic, 1)
    assert.equal(r.release, 'HOLD')
  }
})
test('a claimed hardware observation never authorizes release', () => {
  const r = run([{ ...record, origin: 'physical_pending_review' }])
  assert.equal(r.provenanceVerified, false)
  assert.equal(r.release, 'HOLD')
})
test('reject corrupt CSV and stale or conflicting observations', () => {
  for (const input of [
    header,
    header + '\n' + sample + ',',
    header + '\n' + sample.replace(',4,', ', ,'),
    header + '\n' + sample.replace(',4,', ',0x4,'),
  ])
    assert.throws(() => parse(input))
  for (const patch of [
    { observed: NaN },
    { expanded_uncertainty: 0 },
    { absolute_tolerance: -1 },
    { origin: 'measured' },
    { hardware_id: '' },
    { channel: 'bad' },
    { raw_capture_sha256: '' },
  ])
    assert.throws(() => run([{ ...record, ...patch }]))
  assert.throws(() => run(undefined, { predictionHash: workerHash }), /Predictions changed/)
  assert.throws(() => run(undefined, { workerHash: predictionHash }), /Model changed/)
  assert.throws(() => run([record, record]), /repeated/)
  assert.throws(() => run([record, { ...record, hardware_id: 'other' }]), /provenance/)
  assert.throws(
    () => run([record, { ...record, run_id: 'r02', absolute_tolerance: 1 }]),
    /tolerance/
  )
})
