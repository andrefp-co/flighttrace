const test = require('node:test'),
  assert = require('node:assert/strict')
const R = require('../router'),
  L = require('../layout')
const settings = { width: 0.15, gap: 0.2, h: 0.12, t: 0.035, er: 4.2, nets: ['DATA_P', 'DATA_N'] }
test('microstrip estimate and inverse agree with fixed numerical values', () => {
  const z = R.impedance(settings)
  assert.ok(Math.abs(z.single - 56.29044) < 0.00001)
  assert.ok(Math.abs(z.pair - 101.67064) < 0.00001)
  for (const [target, pair] of [
    [90, true],
    [50, false],
  ]) {
    const width = R.solve(settings, target, pair)
    assert.ok(
      Math.abs(R.impedance({ ...settings, width })[pair ? 'pair' : 'single'] - target) < 1e-8
    )
  }
  assert.throws(() => R.impedance({ ...settings, t: 0 }))
  assert.throws(() => R.solve(settings, 200, true))
})
test('paired bypass clears a circular Edge.Cuts by at least 0.5 mm and leaves baseline intact', () => {
  const board = R.coupon(),
    copy = structuredClone(board)
  const r = R.plan(board, settings)
  assert.deepEqual(board, copy)
  assert.equal(r.routes.length, 2)
  assert.ok(Math.abs(r.lengths[0] - r.lengths[1]) < 0.0001)
  assert.deepEqual(L.inspect(r.board).errors, [])
  assert.deepEqual(L.inspect(r.board).air, [])
  for (const t of r.routes)
    for (let i = 1; i < t.path.length; i++)
      assert.ok(L.pointDist([20, 20], t.path[i - 1], t.path[i]) >= 2 + 0.5 + t.width / 2 - 1e-6)
  assert.throws(() => R.plan(r.board, settings), /replacement/)
  assert.equal(R.plan(r.board, { ...settings, replace: true }).removed, 2)
})
test('single walk honours foreign copper, vias and unassigned pads, respecting layers', () => {
  const b = L.blank()
  b.vias.push({ x: 20, y: 20, net: 'OTHER' })
  b.routes.push({
    net: 'OTHER',
    width: 0.2,
    layer: 'F.Cu',
    path: [
      [13, 15],
      [13, 25],
    ],
  })
  L.place(b, 'R 0603', 26, 20)
  const clear = R.obstacles(b, ['DATA'], 0.15)
  assert.equal(clear([12, 20], [14, 20]), false)
  assert.equal(R.obstacles(b, ['DATA'], 0.15, 'B.Cu')([12, 20], [14, 20]), true)
  assert.equal(clear([19, 20], [21, 20]), false)
  assert.equal(clear([24, 20], [27, 20]), false)
  const path = R.search([9, 20], [30, 20], clear, 0.2)
  assert.ok(path.length > 2 && path.every((p, i) => !i || clear(path[i - 1], p)))
  assert.throws(() => R.plan(R.coupon(), { ...settings, gap: 0.05 }))
})
test('bundled package meshes cover built-in library and respect custom models and assembly budget', () => {
  for (const kind of Object.keys(L.lib)) {
    const m = L.model({ kind })
    assert.ok(m.points.length && m.index.every((i) => i * 3 < m.points.length))
  }
  assert.equal(L.model({ kind: 'ICM-20602' }).z, 0.75)
  const b = L.example(),
    mesh = L.mesh(b)
  assert.ok(mesh.index.length / 3 < 40000)
  assert.ok(mesh.index.length > L.mesh({ ...b, catalog: false }).index.length)
})
