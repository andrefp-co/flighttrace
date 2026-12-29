const assert = require('node:assert/strict')
const test = require('node:test')
const { ring, diagnose } = require('../xr/wing-audit')
function geometry(sweep = 0, span = 4) {
  const wingStations = Array.from({ length: 41 }, (_, k) => {
    const y = span * (k / 40 - 0.5)
    return {
      xLeadMm: 1000 * sweep * Math.abs(y),
      xTrailMm: 1000 * (1 + sweep * Math.abs(y)),
      yMm: 1000 * y,
    }
  })
  return { wingStations, areaM2: span }
}
test('rectangular wing reference and high aspect ratio trend', () => {
  const v = ring(geometry(), 3)
  assert.equal(v.panels, 120)
  assert(Math.abs(v.area - 4) < 1e-8)
  assert(v.centerMm > 200 && v.centerMm < 250)
  assert(v.slope > 3.4 && v.slope < 4.4)
  const high = ring(geometry(0, 100))
  assert(Math.abs(high.centerMm - 250) < 1)
  assert(Math.abs(high.slope - 2 * Math.PI) < 0.25)
})
test('translation and normalization do not change the load center arbitrarily', () => {
  const a = geometry(0.5)
  const b = structuredClone(a)
  for (const q of b.wingStations) {
    q.xLeadMm += 134
    q.xTrailMm += 134
    q.yMm -= 83
  }
  const r = ring(a),
    v = ring(b)
  assert(Math.abs(r.slope - v.slope) < 1e-9)
  assert(Math.abs(r.centerMm + 134 - v.centerMm) < 1e-7)
  assert.equal(r.slope / 2, ring({ ...a, areaM2: 8 }).slope)
})
test('sweep is resolved and all comparison contributions reconcile', () => {
  const a = geometry(1)
  const before = JSON.stringify(a)
  const r = diagnose(a, 3.5, 4.1)
  assert(r.sweepPoints < 0)
  assert(Math.abs(r.originalPct - r.sweepPoints - r.straightPoints - r.wakePoints) < 1e-9)
  assert.equal(r.validated, false)
  assert.equal(before, JSON.stringify(a))
})
test('invalid panels, derivatives and grid limits fail explicitly', () => {
  const a = geometry()
  assert.throws(() => diagnose(a, 0, 1))
  for (const n of [0, -1, 3.5, 11]) assert.throws(() => ring(a, n))
  assert.throws(() => ring({ ...a, areaM2: 0 }))
  a.wingStations[2].yMm = a.wingStations[1].yMm
  assert.throws(() => ring(a))
})
