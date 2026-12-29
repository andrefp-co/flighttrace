const test = require('node:test')
const assert = require('node:assert/strict')
const { estimate, compare } = require('../xr/swept-reference.js')
function wing(tan = 0) {
  return {
    spanM: 4,
    areaM2: 4,
    wingStations: [-2000, 0, 2000].map((yMm) => ({
      yMm,
      xLeadMm: Math.abs(yMm) * tan,
      xTrailMm: 1000 + Math.abs(yMm) * tan,
    })),
  }
}
test('unswept rectangular analytic limit, mirrored sweep and eta', () => {
  assert.equal(estimate(wing()).slope, (8 * Math.PI) / (2 + Math.sqrt(20)))
  assert.equal(estimate(wing(1)).slope, Math.PI)
  assert.equal(estimate(wing(-1)).slope, Math.PI)
  assert.deepEqual(estimate(wing(1)).sideSweepDeg, [45, 45])
  assert.ok(estimate(wing(), { sectionSlope: 5 }).slope < estimate(wing()).slope)
})
test('interpolate a missing center, preserve input and handle swapped sides', () => {
  const w = wing()
  w.wingStations[1].yMm = 300
  w.wingStations.reverse()
  const before = JSON.stringify(w)
  assert.equal(estimate(w).slope, estimate(wing()).slope)
  assert.equal(JSON.stringify(w), before)
  w.wingStations[1].yMm = 2000
  assert.throws(() => estimate(w), RangeError)
  for (const mach of [NaN, -1, 1, Infinity])
    assert.throws(() => estimate(wing(), { mach }), RangeError)
})
test('paired outcomes make adverse transitions visible', () => {
  const r = [true, false, false, true].map((ok, i) => ({ i, ok })),
    s = r.map((a) => ({ ...a, ok: a.i < 2 })).reverse()
  const check = (x) => compare(r, x, ['i'], (a) => a.ok)
  assert.deepEqual(check(s), { retained: 1, lost: 1, gained: 1, unresolved: 1 })
  assert.throws(() => check(s.slice(1)))
  for (const i of [undefined, NaN, 7, 0])
    assert.throws(() => check([{ i, ok: true }, ...s.slice(1)]))
})
