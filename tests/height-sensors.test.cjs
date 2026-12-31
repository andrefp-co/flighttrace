'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const S = require('../height-sensors')
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, a + ' vs ' + b)
const track = Array.from({ length: 200 }, (_, i) => ({
  t: i / 100,
  x: i * 0.2,
  y: 0,
  z: 30,
  yawRad: 0,
}))
const beam = { halfAnglesDeg: [15, 21.5] }

test('over level ground every mode reads the true height', () => {
  for (const mode of ['nearest', 'nadir', 'mean']) {
    const r = S.radar({ track, ground: () => 2, ...beam, mode })
    assert.ok(r.ok)
    if (mode !== 'mean') near(r.meanErrorM, 0)
    else assert.ok(r.meanErrorM > 0 && r.meanErrorM < 30 * 0.05)
    assert.equal(r.recorded, 200)
    near(r.readings[0].nadirM, 28)
  }
})
test('a ridge beside the track makes a nearest-return altimeter read low', () => {
  // A 6 m wall of terrain 5 m to the right of the track, inside the 21.5 degree half angle.
  const ground = (x, y) => (y > 5 ? 6 : 0)
  const nadir = S.radar({ track, ground, ...beam, mode: 'nadir' })
  const first = S.radar({ track, ground, ...beam, mode: 'nearest', rings: 12 })
  near(nadir.meanErrorM, 0)
  // The closest point on the ridge is its edge, 24 m below and 5 m across: 24.52 m slant.
  // The sampled rays straddle that edge, so the reading sits just above it.
  assert.ok(first.meanErrorM < -4.5 && first.meanErrorM > 24.515 - 30)
  for (const r of first.readings) assert.ok(r.idealM >= Math.hypot(24, 5) - 1e-6 && r.idealM < 25.5)
  // Flying below the terrain is refused instead of returning a negative height.
  assert.match(S.radar({ track, ground: () => 40, ...beam }).reason, /below the terrain/)
})
test('bias, noise, dropouts and range limits behave as stated and repeat with the seed', () => {
  const a = S.radar({
    track,
    ground: () => 0,
    ...beam,
    mode: 'nadir',
    biasM: 0.1,
    sigmaM: 0.05,
    seed: 4,
  })
  const b = S.radar({
    track,
    ground: () => 0,
    ...beam,
    mode: 'nadir',
    biasM: 0.1,
    sigmaM: 0.05,
    seed: 4,
  })
  assert.deepEqual(a.readings, b.readings)
  near(a.meanErrorM, 0.1, 0.015)
  const gap = S.radar({ track, ground: () => 0, ...beam, mode: 'nadir', dropouts: [[0.5, 0.75]] })
  assert.equal(gap.lost, 25)
  assert.equal(gap.readings[50].readingM, null)
  const far = S.radar({ track, ground: () => 0, ...beam, mode: 'nadir', maxM: 20 })
  assert.equal(far.outOfRange, 200)
  assert.equal(far.recorded, 0)
})
test('two sources with a shared bias agree with each other while both are wrong', () => {
  const ground = () => 0
  const one = S.radar({ track, ground, ...beam, mode: 'nadir', biasM: 0.1 })
  const two = S.radar({ track, ground, ...beam, mode: 'nadir', biasM: 0.1 })
  const same = S.disagreement(one.readings, two.readings, 0.05)
  assert.equal(same.overGate, 0)
  near(same.maxAbsM, 0)
  near(one.meanErrorM, 0.1)
  const clean = S.radar({ track, ground, ...beam, mode: 'nadir' })
  const split = S.disagreement(one.readings, clean.readings, 0.05)
  assert.equal(split.overGatePct, 100)
  near(split.meanM, 0.1)
  assert.match(S.disagreement(one.readings, clean.readings.slice(1), 0.05).reason, /same length/)
})
test('camera footprint, ground sample distance, blur and overlap follow the pinhole model', () => {
  const c = S.camera({
    aglM: 60,
    focalMm: 16,
    sensorWidthMm: 23.5,
    sensorHeightMm: 15.6,
    widthPx: 6000,
    heightPx: 4000,
    speedMps: 18,
    exposureS: 1 / 1000,
    frameHz: 1,
  })
  near(c.acrossM, 88.125)
  near(c.alongM, 58.5)
  near(c.gsdAcrossM, 88.125 / 6000)
  near(c.blurPx, 0.018 / (58.5 / 4000))
  near(c.forwardOverlap, 1 - 18 / 58.5)
  near(c.fovAcrossDeg, (2 * Math.atan(23.5 / 32) * 180) / Math.PI)
  assert.match(S.camera({ aglM: 60 }).reason, /positive/)
})
test('bad radar inputs are refused', () => {
  assert.match(S.radar({ track: [], ground: () => 0, ...beam }).reason, /track/)
  assert.match(S.radar({ track, ground: 0, ...beam }).reason, /ground/)
  assert.match(S.radar({ track, ground: () => 0, halfAnglesDeg: [0, 10] }).reason, /halfAnglesDeg/)
  assert.match(S.radar({ track, ground: () => 0, ...beam, mode: 'peak' }).reason, /mode/)
})
test('grid terrain interpolates between posts and holds flat past the edge', () => {
  const g = S.grid({
    originM: [10, 20],
    stepM: 5,
    heightsM: [
      [0, 10],
      [20, 30],
    ],
  })
  assert.equal(g(10, 20), 0)
  assert.equal(g(15, 25), 30)
  near(g(12.5, 20), 5)
  near(g(12.5, 22.5), 15)
  assert.equal(g(-100, -100), 0)
  assert.equal(g(999, 999), 30)
  assert.equal(S.grid({ stepM: 1, heightsM: [[7]] })(3, 4), 7)
  assert.throws(() => S.grid({ stepM: 0, heightsM: [[1]] }), /stepM/)
  assert.throws(() => S.grid({ stepM: 1, heightsM: [[1, 2], [3]] }), /rectangular/)
})
