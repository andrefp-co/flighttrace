const test = require('node:test'),
  assert = require('node:assert/strict')
const P = require('../packaging'),
  Board = require('../board-link'),
  H = require('../hardware'),
  A = require('../assembly')
const board = () => Board.parse(H.files(H.initial)['board.kicad_pcb'])
test('Adafruit meshes fit CAD limits and transform to board millimetres', () => {
  for (const model of Object.keys(P.models)) {
    const b = board()
    b.components[0].fit = { model }
    const shape = Board.mesh(b)
    A.check([{ ...A.make(7), shape }])
    assert.ok(shape.index.length > P.models[model].ix.length)
  }
  const b = board()
  b.components[0].fit = { model: '610' }
  assert.equal(P.analyze(b)[0].clearance, -9)
  b.components[0].back = true
  assert.equal(P.analyze(b)[0].clearance, -16)
})
test('offsets align connector and overlapping footprints on opposite faces stay separate', () => {
  const b = board(),
    [a, d] = b.components
  a.fit = { align: true, targetX: a.x + 3, targetY: a.y + 4, tolerance: 0.1, model: '610' }
  assert.equal(P.analyze(b)[0].delta, 5)
  Object.assign(a.fit, { dx: 3, dy: 4 })
  assert.equal(P.analyze(b)[0].delta, 0)
  d.pads = structuredClone(a.pads)
  a.fit = {}
  assert.ok(P.analyze(b)[0].issues.some((v) => v.includes('overlap R1')))
  d.back = true
  assert.ok(!P.analyze(b)[0].issues.some((v) => v.includes('overlap R1')))
})
test('single-pole step matches analytical initial, one time constant and steady points', () => {
  const q = { power: 2, theta: 25, capacity: 4, limit: 65 }
  const run = (seconds) => P.thermal(q, { ambient: 20, seconds })
  assert.equal(run(0).temperature, 20)
  assert.ok(Math.abs(run(100).temperature - 51.60602794142788) < 1e-9)
  assert.equal(run(100000).margin, -5)
})
test('unrelated parts cannot inherit supplier assignments after rebuild', () => {
  const b = board(),
    next = board()
  b.components[0].fit = { model: '610' }
  b.components[1].fit = { model: '805' }
  next.components[1].footprint = 'other'
  P.retain(b, next)
  assert.equal(next.components[0].fit.model, '610')
  assert.equal(next.components[1].fit, undefined)
})
