'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { csv } = require('../engine.js')
const { example, compare, alignedCSV } = require('../validation-lab.js')
const ramp = { t: [0, 1, 2, 3], v: [0, 2, 4, 6] }
const close = (v, w) => assert.ok(Math.abs(v - w) < 1e-12, v + ' ≠ ' + w)

test('validation lab aligns mismatched sample rates and computes signed statistics', () => {
  const r = compare(ramp, { t: [0, 0.5, 2.25, 3], v: [0, 2, 2.5, 9] }, { simU: 0.3, obsU: 0.4 })
  assert.deepEqual([...r.predicted], [0, 1, 4.5, 6])
  assert.deepEqual([...r.residual], [0, 1, -2, 3])
  assert.equal(r.summary.mae, 1.5)
  assert.equal(r.summary.bias, 0.5)
  close(r.summary.rmse, Math.sqrt(3.5))
  assert.equal(r.summary.peakAbsolute, 3)
  assert.equal(r.summary.peakTime_s, 3)
  assert.equal(r.summary.expandedUncertainty, 1)
  assert.equal(r.summary.outsideBand, 2)
  assert.equal(r.summary.outsideFraction, 0.5)
})

test('validation lab shifts measurements without extrapolation, preserves both clocks on export', () => {
  const obs = { t: [0, 1, 2, 3], v: [1, 3, 5, 7] }
  const r = compare(ramp, obs, { shift: 0.5 })
  assert.deepEqual([...r.time], [0.5, 1.5, 2.5])
  assert.deepEqual([...r.original], [0, 1, 2])
  assert.equal(r.summary.outsideTimeRange, 1)
  assert.equal(r.summary.rmse, 0)
  assert.equal(r.summary.outsideBand, null)
  assert.equal(r.summary.expandedUncertainty, null)
  assert.equal(alignedCSV(r).split('\r\n')[1], '0.5,0,1,1,0,,')
  const shifted = compare(ramp, obs, { shift: -1, simU: 0, obsU: 0 })
  assert.equal(shifted.summary.outsideBand, 3)
  assert.equal(alignedCSV(shifted).split('\r\n')[1], '0,1,0,3,3,0,1')
})

test('validation lab rejects interpolation across dropped simulation intervals but keeps endpoints', () => {
  const sim = { t: [0, 0.1, 0.2, 2, 2.1], v: [0, 1, 2, 20, 21] }
  const obs = { t: [0.1, 0.2, 0.3, 1, 2, 2.1], v: [1, 2, 3, 10, 20, 21] }
  const r = compare(sim, obs)
  assert.deepEqual([...r.time], [0.1, 0.2, 2, 2.1])
  assert.equal(r.summary.skippedInGaps, 2)
  assert.equal(r.summary.matched, 4)
  assert.deepEqual([...r.breaks], [1, 0, 1, 0])
  assert.equal(compare(sim, obs, { gap: 2 }).summary.matched, 6)
  assert.equal(compare(sim, sim).breaks[3], 1)
})

test('validation lab uses the flight CSV parser with mixed clock units', () => {
  const sim = csv('time_ms,alt_m\n1000,0\n1100,1\n1200,2\n1300,3')
  const obs = csv('timestamp_us;altitude_m\n1800000;1\n1900000;2\n2000000;3')
  const r = compare(sim.signals['Altitude · m'], obs.signals['Altitude · m'], {
    shift: 0.1,
    simU: 0.05,
  })
  assert.equal(r.summary.rmse, 0)
  assert.equal(r.summary.matched, 3)
  assert.equal(r.summary.expandedUncertainty, null)
  assert.equal(csv(alignedCSV(r)).signals['CSV · simulated'].v.length, 3)
})

test('validation lab rejects bad clocks, bad uncertainties, disconnected records and malformed data', () => {
  assert.throws(() => compare({ t: [0, 0, 1], v: [1, 1, 2] }, ramp), /duplicates/)
  assert.throws(() => compare(ramp, { t: [1, 2], v: [1, NaN] }), /invalid/)
  assert.throws(() => compare(ramp, ramp, { shift: 4 }), /matched/)
  assert.throws(() => compare(ramp, ramp, { simU: -0.2 }), /uncertainty/)
  assert.throws(() => compare(ramp, ramp, { obsU: Infinity }), /uncertainty/)
  assert.throws(() => compare(ramp, ramp, { gap: 0 }), /gap/)
})

test('validation lab synthetic tutorial has a reproducible excursion', () => {
  const { sim, obs } = example()
  const report = compare(sim.signals['Bus · V'], obs.signals['Bus · V'], {
    simU: 0.035,
    obsU: 0.025,
  }).summary
  assert.equal(report.matched, 401)
  assert.equal(report.outsideBand, 68)
  close(report.peakTime_s, 10.84)
  close(report.peakAbsolute, 0.27327)
})

test('validation lab integrates the pinned PX4 climb trace without inventing uncertainty', () => {
  const fs = require('node:fs')
  const { px4Check } = require('../validation-lab.js')
  const encoded = fs.readFileSync(require.resolve('../data/fixture.js'), 'utf8')
  const sample = JSON.parse(encoded.split('const px4Sample = ')[1].split('\n')[0])
  const { sim, obs } = px4Check(sample)
  const report = compare(sim.signals['Local height · m'], obs.signals['Local height · m']).summary
  assert.equal(report.matched, 308)
  close(report.rmse, 0.43134238787375606)
  close(report.peakTime_s, 31.328)
  assert.equal(report.expandedUncertainty, null)
  sample.signals['Climb · m/s'].t[0] -= 0.001
  assert.throws(() => px4Check(sample), /synchronous/)
})
