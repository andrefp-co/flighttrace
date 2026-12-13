'use strict'
const assert = require('node:assert/strict')
const A = require('../assembly'),
  D = require('../dynamics'),
  F = require('../airframe')
const p = D.defaults
const near = (a, b, t = 1e-6) => assert.ok(Math.abs(a - b) < t, a + ' vs ' + b)
function study(list) {
  const g = A.solve(A.measure(A.build(list, p)), p)
  const design = { ...p, mass: g.mass, geometry: g }
  const init = D.start(design)
  near(D.loads(design, init).lift, g.mass * 9.80665)
  return { ...g, ...D.trim(design) }
}
const list = A.initial(),
  base = study(list)
near(base.area, D.design(p).area)
near(base.mass, 930)
list[2].scale[0] = 1.2
const wide = study(list)
near(wide.area, base.area * 1.2)
assert.ok(wide.stall < base.stall)
list[2].pos[1] = -0.52
const aft = study(list)
assert.ok(aft.share < 0 && aft.throttle > wide.throttle)
list[2].hidden = true
near(study(list).area, wide.area)
list[0].stations = structuredClone(F.stations)
list[0].stations[7][1] = 0.72
assert.notEqual(study(list).cd0, aft.cd0)
const wing = {
  ...A.make(6),
  role: 1,
  mass: 500,
  shape: { points: [-5, -1, 0, 5, -1, 0, 5, 1, 0, -5, 1, 0], index: [0, 1, 2, 2, 3, 0] },
}
near(study([wing]).area, 20)
near(study([wing, { ...wing, mass: 0 }]).area, 20)
near(study([{ ...wing, rot: [60, 0, 0] }]).area, 10)
assert.throws(() => study([]))
assert.throws(() => A.check([{ ...wing, shape: { points: [], index: [0, 1, 2] } }]))
assert.throws(() => A.check([{ ...wing, scale: [0, 0, 1] }]))
assert.throws(() => A.check([{ ...wing, mass: -5 }]))
console.log('Assembly checks passed')
