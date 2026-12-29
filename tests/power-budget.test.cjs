const test = require('node:test')
const assert = require('node:assert/strict')
const budget = require('../xr/power-budget.js')
const source = {
  sourceV: 20,
  floorV: 16,
  seriesOhm: 0.05,
  currentLimitA: 20,
  temperatureC: 35,
  cutoffC: 50,
  derateWidthC: 10,
  reservedW: 90,
}
test('reserved loads have priority across the derating ramp', () => {
  assert.equal(budget(source).remainingW, 290)
  assert.equal(budget({ ...source, temperatureC: 45 }).remainingW, 105)
  const hot = budget({ ...source, temperatureC: 50 })
  assert.equal(hot.remainingW, 0)
  assert.equal(hot.shortfallW, 90)
})
test('cannot hide lost service on sag or a disabled supply', () => {
  assert.equal(budget({ ...source, seriesOhm: 0.5 }).terminalV, 16)
  assert.equal(budget({ ...source, floorV: 0, seriesOhm: 1 }).totalW, 100)
  assert.equal(budget({ ...source, seriesOhm: 0 }).totalW, 400)
  assert.equal(budget({ ...source, sourceV: 16, seriesOhm: 0 }).shortfallW, 90)
  for (const field of Object.keys(source)) assert.throws(() => budget({ ...source, [field]: NaN }))
  assert.throws(() => budget({ ...source, derateWidthC: 0 }))
})
