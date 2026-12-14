const test = require('node:test'),
  assert = require('node:assert/strict')
const H = require('../hardware'),
  S = require('../studies'),
  A = require('../assembly'),
  C = require('../components'),
  ft = require('../api/flighttrace.cjs')
test('pulse, firmware, ngspice and placement use one timing model', () => {
  const p = { ...H.initial, on: 7, off: 3, pin: 6 }
  const b = H.compile(p)
  assert.deepEqual(b.errors, [])
  assert.equal(b.rows.filter((r) => r.command).length, 560)
  assert.match(b.sketch, /drivePin = 6;/)
  assert.match(b.deck, /7m 10m/)
  assert.ok(b.rows[559].v_out > 4.5)
  assert.equal(b.tracks.length, 5)
  assert.equal(A.check(H.models(b)).length, 13)
  assert.equal(ft.run('board', p).deck, b.deck)
  const f = H.files(p)
  assert.equal(f['board-PTH.drl'].match(/^X/gm).length, 8)
  assert.equal(f['board-F_Cu.gbr'].match(/D03/g).length, 8)
  assert.equal(f['bom.csv'].split('\n').length, 5)
  assert.equal(H.zip(f)[0], 80)
})
test('invalid placements and disconnected nodes prevent artwork export', () => {
  for (const layout of [{ R1: [9, 30, 0] }, { V1: [0, 0, 0] }])
    assert.throws(() => H.files({ ...H.initial, layout }))
  assert.throws(() => H.files({ ...H.initial, net: 'V1 a 0 5\nR1 a x 1k' }), /Unconnected/)
  assert.throws(() => H.compile({ ...H.initial, on: 0 }))
  assert.throws(() => H.compile({ ...H.initial, net: 'V1 a 0 12\nR1 a 0 1k' }))
})
test('closed solids conserve volume and bore subtraction', () => {
  const part = (k, x, y, h, r) => C.volume(H.solid(k, x, y, h, r))
  assert.ok(Math.abs(part('Block', 10, 20, 30) - 6e-6) < 1e-12)
  const tube = part('Cylinder', 40, 40, 80, 20)
  assert.ok(Math.abs(tube / (Math.PI * 0.0003 * 0.08) - 1) < 0.002)
  assert.ok(part('Taper', 40, 30, 80, 20) < tube)
  assert.throws(() => part('Cylinder', 10, 10, 2, 10))
})
test('beam equilibrium and channel mesh convergence', () => {
  const a = S.solve()
  assert.ok(a.relativeError < 1e-8)
  assert.ok(Math.abs(a.rootStressPa - 24e6) < 1e-6)
  assert.ok(Math.abs(S.solve({ depth: 0.01 }).value / a.value - 0.125) < 1e-8)
  const v = (n) => ft.run('study', { kind: 'channel', n })
  assert.ok(Math.abs(v(16).value - 0.06640625) < 1e-10)
  assert.ok(Math.abs(v(16).relativeError / v(32).relativeError - 4) < 1e-8)
  assert.throws(() => S.solve({ n: 65536 }))
})
test('local tools do not bind hosts or automatically pull images', () => {
  const { args } = require('../tools/native.cjs')
  for (const k of ['python', 'cpp', 'spice', 'surface']) {
    const a = args(k, 'test')
    for (const item of ['--network=none', '--read-only', '--pull=never', '--cap-drop=ALL'])
      assert.ok(a.includes(item))
    assert.ok(!a.includes('-v'))
  }
  assert.throws(() => args('unexpected'))
})
