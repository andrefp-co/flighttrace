'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const D = require('../drag-area')
const near = (a, b, tol = 1e-10) => assert.ok(Math.abs(a - b) <= tol, a + ' vs ' + b)
const aircraft = {
  areaM2: 0.6,
  cd0: 0.03,
  massKg: 3,
  spanM: 2,
  speedMps: 18,
  oswald: 0.8,
  efficiency: 0.6,
}

test('a fairing that covers a blunt part lowers drag, power and the drag coefficient', () => {
  const r = D.change({
    ...aircraft,
    items: [
      {
        name: 'sensor fairing',
        frontalAreaM2: 0.003,
        cd: 0.1,
        covers: { frontalAreaM2: 0.002, cd: 1.0 },
      },
    ],
  })
  assert.ok(r.ok)
  near(r.deltaDragAreaM2, 0.0003 - 0.002)
  const q = 0.5 * 1.225 * 18 * 18
  near(r.deltaDragN, q * -0.0017)
  near(r.deltaPowerW, (q * -0.0017 * 18) / 0.6)
  near(r.after.cd0, 0.03 - 0.0017 / 0.6)
  assert.ok(r.after.bestLiftToDrag > r.before.bestLiftToDrag)
  assert.ok(r.after.minDragSpeedMps > r.before.minDragSpeedMps)
})
test('an exposed part adds exactly q times its drag area', () => {
  const r = D.change({
    ...aircraft,
    items: [
      { name: 'pod', dragAreaM2: 0.004 },
      { name: 'mast', dragAreaM2: 0.001 },
    ],
  })
  near(r.deltaDragAreaM2, 0.005)
  near(r.deltaDragN, 0.5 * 1.225 * 324 * 0.005)
  assert.ok(r.deltaPct > 0)
  assert.equal(r.items.length, 2)
})
test('totals agree with the drag polar and the best lift to drag formula', () => {
  const r = D.change({ ...aircraft, items: [{ dragAreaM2: 0 }] })
  const w = 3 * 9.80665,
    q = 0.5 * 1.225 * 324,
    k = 1 / (Math.PI * 0.8 * (4 / 0.6))
  near(r.before.dragN, q * 0.6 * 0.03 + (k * w * w) / (q * 0.6))
  near(r.before.bestLiftToDrag, 0.5 * Math.sqrt((Math.PI * 0.8 * (4 / 0.6)) / 0.03))
  near(r.deltaDragN, 0)
  // At the minimum drag speed, parasite and induced drag are equal.
  const v = r.before.minDragSpeedMps
  const at = D.change({ ...aircraft, speedMps: v, items: [{ dragAreaM2: 0 }] })
  near(0.5 * 1.225 * v * v * 0.6 * 0.03, at.before.dragN / 2, 1e-9)
})
test('impossible or incomplete changes are refused', () => {
  assert.match(
    D.change({ ...aircraft, items: [{ dragAreaM2: -0.05 }] }).reason,
    /removes more drag area/
  )
  assert.match(D.change({ ...aircraft, items: [{ name: 'x' }] }).reason, /dragAreaM2/)
  assert.match(D.change({ ...aircraft, items: [] }).reason, /at least one/)
  assert.match(D.change({ ...aircraft, cd0: 0, items: [{ dragAreaM2: 0.001 }] }).reason, /positive/)
  assert.match(
    D.change({ ...aircraft, items: [{ dragAreaM2: 0.001, covers: { dragAreaM2: -1 } }] }).reason,
    /covers/
  )
})
