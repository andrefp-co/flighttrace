'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const R = require('../radome')
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, a + ' vs ' + b)
const f = 24.125e9

test('a lossless half-wave wall is transparent and a quarter-wave wall reflects most', () => {
  const half = R.halfWave(f, 4)
  near(half, 299792458 / f / 4, 1e-15)
  const t = R.wall({ frequencyHz: f, permittivity: 4, thicknessM: half })
  near(t.transmission, 1, 1e-12)
  near(t.reflection, 0, 1e-12)
  // At a quarter wave and normal incidence, power reflection is ((er - 1) / (er + 1))^2.
  const q = R.wall({ frequencyHz: f, permittivity: 4, thicknessM: half / 2 })
  near(q.reflection, 0.36, 1e-12)
  near(q.lossDb, -10 * Math.log10(0.64), 1e-10)
})
test('power is conserved without loss for both polarizations at any angle', () => {
  for (const polarization of ['TE', 'TM'])
    for (const angleDeg of [0, 20, 45, 70, 85])
      for (const thicknessM of [0.0003, 0.0012, 0.004]) {
        const w = R.wall({ frequencyHz: f, permittivity: 2.8, thicknessM, angleDeg, polarization })
        near(w.transmission + w.reflection, 1, 1e-12)
        assert.equal(w.absorbed < 1e-12, true)
      }
})
test('TM reflection vanishes at the Brewster angle for any thickness', () => {
  const angleDeg = (Math.atan(Math.sqrt(2.8)) * 180) / Math.PI
  for (const thicknessM of [0.0005, 0.0012, 0.0031])
    near(
      R.wall({ frequencyHz: f, permittivity: 2.8, thicknessM, angleDeg, polarization: 'TM' })
        .reflection,
      0,
      1e-12
    )
  assert.ok(
    R.wall({ frequencyHz: f, permittivity: 2.8, thicknessM: 0.0012, angleDeg, polarization: 'TE' })
      .reflection > 0.1
  )
})
test('a lossy wall absorbs, and a thin wall delays the wave by the expected phase', () => {
  const clean = R.wall({ frequencyHz: f, permittivity: 2.8, thicknessM: 0.0037 })
  const lossy = R.wall({ frequencyHz: f, permittivity: 2.8, thicknessM: 0.0037, lossTangent: 0.02 })
  assert.ok(lossy.absorbed > 0.01 && lossy.lossDb > clean.lossDb)
  near(lossy.transmission + lossy.reflection + lossy.absorbed, 1, 1e-12)
  // A matched half-wave wall delays by (n - 1) k0 d beyond air.
  const half = R.halfWave(f, 2.8)
  const w = R.wall({ frequencyHz: f, permittivity: 2.8, thicknessM: half })
  near(w.phaseDelayDeg, ((Math.sqrt(2.8) - 1) * 360 * half * f) / 299792458, 1e-8)
})
test('a 1.2 mm printable floor is caught at 24 GHz and passes at GNSS L1', () => {
  const radar = R.review({
    frequencyHz: [24.0e9, 24.25e9],
    permittivity: [2.6, 3.0],
    lossTangent: 0.01,
    angleDeg: [0, 30],
    limitDb: 0.5,
    thicknessM: 0.0012,
    minPrintableM: 0.0012,
  })
  assert.ok(radar.ok)
  assert.equal(radar.within, false)
  assert.ok(radar.worstLossDb > 0.5)
  // The thin window closes well below the printable floor, so only a half-wave wall remains.
  assert.equal(radar.thinWallBuildable, false)
  assert.equal(radar.windowsM[0][0], 0)
  assert.ok(radar.windowsM[0][1] < 0.0012)
  assert.ok(radar.buildableWindowsM.length >= 1)
  const [lo, hi] = radar.buildableWindowsM[0]
  assert.ok(lo > 0.003 && hi < 0.0045 && radar.halfWaveM > lo && radar.halfWaveM < hi)
  const gnss = R.review({
    frequencyHz: 1.57542e9,
    permittivity: [2.6, 3.0],
    lossTangent: 0.01,
    angleDeg: [0, 60],
    limitDb: 0.5,
    thicknessM: 0.0012,
    minPrintableM: 0.0012,
  })
  assert.equal(gnss.within, true)
  assert.equal(gnss.thinWallBuildable, true)
})
test('invalid walls are refused', () => {
  assert.match(
    R.wall({ frequencyHz: f, permittivity: 0.5, thicknessM: 0.001 }).reason,
    /permittivity/
  )
  assert.match(
    R.wall({ frequencyHz: f, permittivity: 3, thicknessM: 0.001, angleDeg: 90 }).reason,
    /angleDeg/
  )
  assert.match(R.review({ frequencyHz: [1, 2, 3], permittivity: 3 }).reason, /frequencyHz/)
})
