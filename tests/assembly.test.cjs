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
// Linked CAD mass: a closed solid keeps a positive mass and volume through a mirror,
// a duplicate, a translation constraint, deletion of the datum and a cyclic link.
const C = require('../components')
const cube = () => {
  const points = [],
    index = []
  for (const z of [-0.05, 0.05])
    for (const r of [Math.SQRT2 * 0.1, 0])
      for (let j = 0; j < 4; j++) {
        const a = (Math.PI * (2 * j + 1)) / 4
        points.push(r * Math.cos(a), r * Math.sin(a), z)
      }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4,
      k = i + 8,
      l = j + 8
    index.push(i, j, l, i, l, k, i + 4, j, i, k, l, k + 4)
  }
  return { points, index }
}
const block = (extra) => ({ ...A.make(7), shape: cube(), material: 'Aluminum', ...extra })
const total = (parts) => {
  C.resolve(parts)
  const m = A.measure(A.build(parts, p))
  assert.ok(Number.isFinite(m.mass) && Number.isFinite(m.cg), 'finite mass and CG')
  return m
}
near(C.volume(cube()), 0.004, 1e-12)
const solid = block({ pos: [0.3, 0.4, 0] })
near(total([solid]).mass, 10.8, 1e-9)
near(total([solid]).cg, 0.4, 1e-9)
const mirrored = block({ pos: [-0.3, 0.4, 0], scale: [-1, 1, 1] })
near(total([mirrored]).mass, 10.8, 1e-9)
assert.ok(mirrored.mass > 0, 'mirror keeps a positive mass')
near(total([mirrored]).cg, 0.4, 1e-9)
near(total([block({ scale: [-2, 1, -0.5] })]).mass, 10.8, 1e-9)
const copy = block({ pos: [1.3, 0.4, 0] })
near(total([solid, copy]).mass, 21.6, 1e-9)
const follower = block({ datum: null, delta: null })
const pair = [solid, follower]
C.resolve(pair)
follower.datum = solid.uid
follower.delta = [0, 2, 0]
const linked = total(pair)
assert.deepEqual(follower.pos, [0.3, 2.4, 0])
near(linked.mass, 21.6, 1e-9)
near(linked.cg, 1.4, 1e-9)
solid.datum = follower.uid
solid.delta = [0, 0, 0]
assert.throws(() => C.resolve(pair), /Circular/)
delete solid.datum
delete solid.delta
assert.throws(() => C.resolve([follower]), /Invalid datum/, 'a dangling datum is refused')
delete follower.datum
delete follower.delta
const alone = total([follower])
near(alone.mass, 10.8, 1e-9)
near(alone.cg, 2.4, 1e-9)
near(total([]).mass, 0)
near(total([]).cg, 0)
// The CG offset is a property of the part: it turns and mirrors with it.
const body = () => [{ ...A.make(0), offset: 1.55 }]
const cgOf = (change) => {
  const parts = body()
  Object.assign(parts[0], change)
  const m = A.measure(A.build(parts, p))
  return m.cg - A.build(parts, p).components[0].center[1]
}
near(cgOf({}), 1.55)
near(cgOf({ scale: [-1, 1, 1] }), 1.55)
near(cgOf({ rot: [0, 0, 180] }), -1.55)
near(cgOf({ scale: [1, -1, 1] }), -1.55)
near(cgOf({ rot: [0, 0, 180], scale: [1, -1, 1] }), 1.55)
near(cgOf({ rot: [0, 0, 90] }), 0)
near(cgOf({ scale: [1, 2, 1] }), 1.55)
console.log('Assembly checks passed')
