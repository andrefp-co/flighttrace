'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { summary, cells, source, perturbation } = require('../data/cell-replay.json')

function median(a) {
  const v = a.slice().sort((x, y) => x - y)
  const j = Math.floor(v.length / 2)
  return v.length % 2 ? v[j] : (v[j - 1] + v[j]) / 2
}
function close(a, b) {
  assert(Math.abs(a - b) < 1e-6, `${a} differs from ${b}`)
}
const total = (key) => cells.reduce((sum, r) => sum + r[key], 0)

test('CMU lab replay preserves the 22 distinct cell histories and temporal calibration split', () => {
  assert.equal(source.doi, '10.1184/R1/14226830.v2')
  assert.equal(summary.cells, 22)
  assert.equal(cells.length, summary.cells)
  assert.equal(new Set(cells.map((r) => r.id)).size, cells.length)
  for (const key of ['rows', 'profiles', 'scored']) assert.equal(summary[key], total(key))
  assert.equal(summary.rows, 15309317)
  assert.equal(summary.profiles, 20836)
  assert.equal(summary.scored, 20726)
  for (const r of cells) {
    assert.equal(r.scored, r.profiles - 5)
    assert(r.maeMv.prior > 0 && r.maeMv.prior < r.maeMv.rolling && r.maeMv.rolling < r.maeMv.fixed)
  }
  for (const k of ['fixed', 'rolling', 'prior'])
    close(median(cells.map((c) => c.maeMv[k])), summary.medianMaeMv[k])
  for (const key of ['CruiseA', 'LandingA', 'CurrentRatio']) {
    close(median(cells.map((c) => c[key[0].toLowerCase() + key.slice(1)])), summary['median' + key])
  }
})

test('CMU synthetic offset controls distinguish accumulation, adaptation and threshold sensitivity', () => {
  const { windows, positiveResidualsByThresholdMohm: counts } = perturbation
  assert.equal(windows, total('scored') - 5 * cells.length)
  for (const scenario of Object.values(counts)) {
    for (const runs of Object.values(scenario)) {
      for (const trace of Object.values(runs)) {
        assert.equal(trace.length, 6)
        assert(trace.every((n) => Number.isInteger(n) && n >= 0 && n <= windows))
      }
    }
  }
  const center = counts['5']
  assert.deepEqual(center.oneProfile.guarded, [windows, 0, 0, 0, 0, 0])
  assert.deepEqual(center.persistent.prior, [windows, 0, 0, 0, 0, 0])
  assert.deepEqual(center.persistent.rolling, [windows, windows, windows, 0, 0, 0])
  assert.deepEqual(center.persistent.guarded, Array(6).fill(windows))
  for (const [key, series] of Object.entries(center.ramp)) {
    const sum = cells.reduce((n, c) => n + c.rampSixthAt5Mohm[key], 0)
    assert.equal(series[5], sum)
    close(
      perturbation.medianCellRampSixthFractionAt5Mohm[key],
      median(cells.map((c) => c.rampSixthAt5Mohm[key] / (c.scored - 5)))
    )
  }
  assert.equal(center.ramp.guarded[5], 19063)
  assert.equal(center.ramp.rolling[5], 14295)
  assert.equal(counts['7'].ramp.guarded[5], 8)
})
