'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const B = require('../bay-thermal')
const near = (a, b, rel) => assert.ok(Math.abs(a - b) <= rel * Math.abs(b), a + ' vs ' + b)

test('vent-only rise matches the 1.76 W per CFM rule at sea level', () => {
  const cfm = 4.719474e-4
  const r = B.estimate({ powerW: 100, ambientC: 20, flowM3s: cfm })
  assert.ok(r.ok)
  // rho cp Q at 20 C and 101325 Pa is 0.571 W/K, so 100 W gives 175 K, or 1.75 K per W/CFM.
  near(r.riseK, 175.1, 0.005)
  near(r.riseK / 100, 1.76, 0.01)
  assert.equal(r.wallWK, 0)
})
test('wall-only rise is the series resistance of two films and the wall', () => {
  const r = B.estimate({
    powerW: 10,
    ambientC: 25,
    wallAreaM2: 0.05,
    wallThicknessM: 0.002,
    wallConductivityWmK: 0.2,
    insideH: 5,
    outsideH: 25,
  })
  // 1/5 + 0.002/0.2 + 1/25 = 0.25 m2K/W, so U = 4 W/m2K and UA = 0.2 W/K.
  near(r.wallWK, 0.2, 1e-12)
  near(r.riseK, 50, 1e-12)
  near(r.airC, 75, 1e-12)
})
test('vent and wall conductances add, and thinner air removes less heat', () => {
  const base = { powerW: 20, ambientC: 15, flowM3s: 0.002, wallAreaM2: 0.1 }
  const wall = { wallThicknessM: 0.0012, wallConductivityWmK: 0.18, outsideH: 30 }
  const both = B.estimate({ ...base, ...wall })
  near(both.riseK, 20 / (both.ventWK + both.wallWK), 1e-12)
  const sea = B.estimate({ powerW: 20, ambientC: 15, flowM3s: 0.002 })
  const high = B.estimate({ powerW: 20, ambientC: 15, flowM3s: 0.002, pressurePa: 70000 })
  near(high.riseK / sea.riseK, 101325 / 70000, 1e-12)
})
test('flat plate film coefficient agrees with a textbook laminar case', () => {
  // Air at 300 K and 1 atm over 0.5 m at 10 m/s: Re 3.2e5, laminar, h about 17.5 W/m2K.
  const film = B.plate(10, 0.5, 300, 101325)
  assert.ok(film.reynolds > 3e5 && film.reynolds < 3.3e5)
  near(film.h, 17.5, 0.03)
  // Past transition the mixed correlation takes over and the film coefficient rises.
  assert.ok(B.plate(40, 1, 300, 101325).h > B.plate(10, 1, 300, 101325).h * 2)
})
test('sunlit skin adds the sol-air term and a part adds its own rise', () => {
  const x = {
    powerW: 5,
    ambientC: 30,
    wallAreaM2: 0.08,
    wallThicknessM: 0.002,
    wallConductivityWmK: 0.2,
    outsideH: 20,
    limitC: 70,
  }
  const shade = B.estimate(x)
  const sun = B.estimate({ ...x, solarWm2: 1000, absorptivity: 0.8, sunlitAreaM2: 0.04 })
  const u = 1 / (1 / 5 + 0.01 + 1 / 20)
  near(sun.solarW, (u * 0.04 * 0.8 * 1000) / 20, 1e-12)
  near(sun.riseK - shade.riseK, sun.solarW / (u * 0.08), 1e-12)
  const part = B.estimate({ ...x, parts: [{ name: 'radio', powerW: 3, thetaCA: 12 }] })
  near(part.parts[0].caseC, part.airC + 36, 1e-12)
  near(part.marginK, 70 - part.parts[0].caseC, 1e-12)
  assert.equal(part.within, part.marginK >= 0)
})
test('missing heat paths and out-of-range inputs are refused', () => {
  assert.match(B.estimate({ powerW: 5, ambientC: 20 }).reason, /No heat path/)
  assert.match(B.estimate({ powerW: 5, ambientC: 20, wallAreaM2: 0.1 }).reason, /wallThicknessM/)
  assert.match(
    B.estimate({
      powerW: 5,
      ambientC: 20,
      wallAreaM2: 0.1,
      wallThicknessM: 0.002,
      wallConductivityWmK: 0.2,
    }).reason,
    /outsideH/
  )
  assert.match(B.estimate({ powerW: -1, ambientC: 20, flowM3s: 0.01 }).reason, /powerW/)
  assert.match(B.estimate({ powerW: 1, flowM3s: 0.01 }).reason, /required/)
})
