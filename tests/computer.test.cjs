const test = require('node:test'),
  assert = require('node:assert/strict')
const Computer = require('../console-core'),
  Components = require('../components')
test('Flight computer deterministic simulation clock, tracking and aligned CSV', () => {
  const a = Computer.create({}),
    b = Computer.create({})
  for (const fc of [a, b]) {
    fc.set('altitude', 3180)
    fc.set('bank', 20)
  }
  a.advance(3000)
  for (let i = 0; i < 300; i++) b.advance(10)
  assert.deepEqual(a.log, b.log)
  assert.equal(a.status().ticks, 3000)
  assert.equal(a.log.length, 3001)
  assert.ok(Math.abs(a.status().last[1] - 3180) < 0.5)
  assert.equal(a.status().last[5], 20)
  assert.equal(Computer.csv(a.log).split('\n').length, 3002)
  assert.throws(() => a.set('bank', 46))
  assert.throws(() => a.set('altitude', NaN))
  assert.throws(() => a.advance(-1))
})
test('Assembly mate preserves face clearance through resized geometry and linked translations', () => {
  const part = (uid, x) => ({ uid, mass: 1, pos: [x, 0, 0] })
  const parent = part('A', 1),
    child = part('B', 4),
    nested = part('C', 8)
  Object.assign(child, {
    datum: 'A',
    delta: [3, 0, 0],
    mateBounds: { axis: 0, reference: 'hi', own: 'lo', gap: 0.01 },
  })
  Object.assign(nested, { datum: 'B', delta: [4, 0, 0] })
  let width = 2
  const solve = () =>
    Components.resolve([nested, child, parent], (p) => ({
      lo: [p.pos[0] - 0.5],
      hi: [p.pos[0] + width],
    }))
  solve()
  assert.equal(child.pos[0], 3.51)
  width = 3
  parent.pos[0] = 2
  solve()
  assert.equal(child.pos[0], 5.51)
  assert.equal(nested.pos[0], 9.51)
  parent.datum = 'C'
  parent.delta = [0, 0, 0]
  assert.throws(solve, /Circular/)
})
test('input recording replays exactly and rejects invalid event timing', () => {
  const a = Computer.create({})
  a.advance(10)
  a.set('bank', 15)
  a.advance(500)
  a.set('speed', 52)
  a.advance(120)
  const file = JSON.parse(JSON.stringify(Computer.pack(a)))
  assert.deepEqual(Computer.restore(file).log, a.log)
  file.events[1].tick = 2
  assert.throws(() => Computer.restore(file))
})
