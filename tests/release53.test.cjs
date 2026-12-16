const test = require('node:test'),
  assert = require('node:assert/strict')
const R = require('../router'),
  L = require('../layout'),
  F = require('../field'),
  M = require('../replay')
const opts = {
  nets: ['DATA_P', 'DATA_N'],
  width: 0.1873,
  h: 0.12,
  gap: 0.2,
  t: 0.035,
  er: 4.2,
  pair: true,
}
test('pairs connect on each copper layer without mutating the coupon', () => {
  for (const layers of [2, 4, 6, 8]) {
    const board = { ...R.coupon(), layers }
    for (const layer of L.layers(board)) {
      const result = R.plan(board, { ...opts, layer })
      assert.ok(result.routes.every((t) => t.layer === layer))
      assert.equal(result.board.vias.length, layer === 'F.Cu' ? 0 : 4)
      const report = L.inspect(result.board)
      assert.deepEqual(report.errors, [])
      assert.deepEqual(report.air, [])
      assert.equal(board.vias.length, 0)
    }
  }
  const b = R.coupon()
  b.zones.push({ layer: 'In1.Cu', net: 'GND' })
  assert.throws(() => R.plan(b, { ...opts, layer: 'In1.Cu' }), /pour/)
})
test('finite volume impedance and inverse, including homogeneous dielectric invariant', () => {
  const z = F.run(opts)
  assert.ok(Math.abs(z.ohms - 94.47) < 0.05 && z.change < 1)
  assert.ok(Math.abs(F.run({ ...opts, inner: true }).effective - opts.er) < 0.001)
  assert.ok(F.run({ ...opts, pair: false }).ohms > z.ohms / 2)
  const fit = F.target({ ...opts, target: 90 })
  assert.ok(Math.abs(fit.ohms - 90) < 0.02)
  assert.throws(() => F.run({ ...opts, h: 0 }))
})
test('replay phases and endpoints agree with the recorder clock', () => {
  const init = { alt: 200, time: 0, distance: 0, lat: 47, lon: -122, heading: 15 }
  for (const [key, profile] of Object.entries(M.profiles)) {
    let state = init
    for (const [t, label] of profile) assert.equal(M.sample(key, t, init).phase, label)
    for (let n = 0; n < 3000 && !state.done; n++)
      state = M.advance(key, state, init, { wind: 0, from: 0, gust: 0 }, 0.02)
    assert.equal(state.time, profile.at(-1)[0])
    assert.equal(state.phase, 'Complete')
    assert.ok(Number.isFinite(state.lat + state.lon + state.alt))
  }
})
