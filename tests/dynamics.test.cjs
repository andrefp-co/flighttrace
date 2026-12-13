const assert = require('node:assert/strict')
const A = require('../dynamics'),
  p = A.defaults
const near = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, x + ' != ' + y)
const v = A.start(p)
near(A.density(0), 1.225)
near(A.loads(p, v).n, 1)
near(A.loads(p, v).lift, p.mass * 9.80665)
near(A.loads(p, v).thrust, A.loads(p, v).drag)
let s = v
for (let i = 0; i < 3000; i++) s = A.step(p, s, v)
near(s.h, p.height)
near(s.v, p.speed)
near(Math.hypot(s.x - v.x, s.y - v.y), p.speed * 60)
const bank = 30,
  start = { ...v, bank, ...A.trim(p, v.h, v.v, bank) }
s = start
for (let i = 0; i < 1000; i++) s = A.step(p, s, start)
const omega = (9.80665 * Math.tan(bank * A.rad)) / v.v
near(s.psi - start.psi, 20 * omega)
near(Math.hypot(s.x - v.x, s.y - v.y), ((2 * v.v) / omega) * Math.sin(10 * omega), 0.001)
near(s.h, v.h)
const wind = A.step({ ...p, east: 5 }, v, v)
near(wind.x - A.step(p, v, v).x, 5 * A.dt)
assert.throws(() => A.start({ ...p, mass: 99999 }))
assert.throws(() => A.start({ ...p, speed: 25 }))
assert.equal(A.stop(v, NaN), 'Terrain boundary')
assert.equal(A.stop(v, 4000), 'Ground contact')
assert.ok(A.loads(p, { ...v, alpha: 22 }).stall)
assert.ok(A.polar(p).every((r) => r.ld <= A.design(p).ld + 1e-8))
assert.ok(require('../airframe').obj(require('../airframe').mesh(p)).includes('f 1 2 3 4'))
console.log('Dynamics checks passed')
