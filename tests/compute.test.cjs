'use strict'
const assert = require('node:assert/strict')
const C = require('../compute'),
  A = require('../dynamics'),
  F = require('../airframe')
const work = C.compile('x = 1 + 2 * pow(v, 2)\ny = sqrt(x) - abs(-2)\nz = max(y, 1) >= 1', ['v'])
const answer = work.run({ v: 2 })
assert.deepEqual(Object.values(answer), [9, 1, 1])
for (const text of [
  'x = window.open()',
  'x = x + 1',
  'v = 1',
  'x = 1 2',
  'x = (3',
  'x = constructor',
  'x = sqrt(-4)',
  'x = 3 / 0',
])
  assert.throws(() => C.compile(text, ['v']).run({ v: 1 }))
const b = C.defaults,
  frames = [
    { t: 0, bank: 0 },
    { t: 60, bank: 55 },
  ]
const [first, last] = C.circuit(b, frames, C.firmware).data
assert.ok(last.current > first.current)
assert.ok(Math.abs((first.bus_v * first.current * b.efficiency) / 100 - first.demand_w) < 1e-9)
assert.ok(Math.abs(last.remaining_ah - (b.ah - first.current / 60)) < 1e-9)
assert.equal(C.circuit({ ...b, limit: 1 }, frames, C.firmware).data[0].values.warning, 1)
assert.equal(C.circuit({ ...b, volts: 6, resistance: 1000 }, frames, C.firmware).data[0].online, 0)
assert.throws(() => C.circuit({ ...b, efficiency: 0 }, frames, C.firmware))
const mesh = F.mesh(A.defaults)
assert.equal(new Set(mesh.map((f) => f.part)).size, 6)
assert.ok(mesh.every((f) => f.v.flat().every(Number.isFinite)))
assert.equal(Math.max(...mesh.flatMap((f) => f.v.map((v) => v[0]))), A.defaults.span / 2)
console.log('Worksheet, electrical and assembly checks passed')
