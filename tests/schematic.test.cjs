const test = require('node:test')
const assert = require('node:assert/strict')
const S = require('../schematic-core')
const H = require('../hardware')
const C = require('../circuit')
const net =
  '* FT-DC\nV1 v5 0 5\nR1 v5 0 1k\nV2 v12 0 12\nR2 v12 x 1k\nD1 x 0 IS=10.4n N=2.07 RS=51.5m // vendor=1N4148W'
const cfg = { ...H.initial, net, returnLayer: 'B.Cu' }
test('DC rails map to distinct connectors with common return and preserve vendor SPICE data', () => {
  const b = H.compile(cfg)
  assert.equal(S.netlist(S.fromNet(net)), net)
  assert.deepEqual(b.errors, [])
  assert.deepEqual(
    b.devices.filter((d) => d.type === 'V').map((d) => [d.ref, ...d.pins]),
    [
      ['J1', 'v5', '0'],
      ['J2', 'v12', '0'],
    ]
  )
  assert.ok(b.rows.every((r) => r.v_v5 === 5 && r.v_v12 === 12))
  assert.match(b.deck, /CJO=2p M=0.333 TT=5.76n/)
  assert.doesNotMatch(b.deck, /PULSE/)
  const files = H.files(cfg)
  assert.equal(files['rails.cir'], b.deck)
  assert.ok(!files['drive/drive.ino'])
  assert.match(files['board.kicad_pcb'], /J2/)
  for (const model of Object.keys(C.vendorCards)) {
    const s = S.fromNet(net)
    s.parts.at(-1).model = model
    assert.ok(H.compile({ ...cfg, net: S.netlist(s) }).deck.includes(C.vendorCards[model].extra))
  }
})
test('coupled thermal network starts at ambient and converges to analytical equilibrium', () => {
  const s = S.fromNet('* FT-DC\nV1 v 0 5\nR1 v 0 1k')
  const b = H.compile({ ...cfg, net: S.netlist(s) })
  s.seconds = 0
  assert.equal(S.thermal(s, b).items[0].temp, 25)
  s.seconds = 60
  const transient = S.thermal(s, b)
  assert.ok(transient.items[0].temp > transient.board && transient.board > 25)
  s.seconds = 86400
  const r = S.thermal(s, b)
  assert.ok(Math.abs(r.board - 25.375) < 1e-8)
  assert.ok(Math.abs(r.items[0].temp - 27.375) < 1e-8)
})
test('sheet validation rejects open pins, invalid rails, unsafe labels and invalid thermal properties', () => {
  const s = S.fromNet(net)
  s.parts[0].a = ''
  assert.throws(() => S.netlist(s), /open pin/)
  s.parts[0].a = '<bad>'
  assert.throws(() => S.validate(s))
  assert.throws(() => S.validate({ ...S.blank(), boardC: 0 }))
  assert.throws(() => H.compile({ ...cfg, net: net.replace('V2 v12 0 12', 'V2 v12 0 60') }))
})

test('Windows line endings preserve DC rail mode, dissipation and exported drive type', () => {
  const lf = '* FT-DC\nV1 vin 0 5\nR1 vin 0 1k'
  const crlf = lf.replaceAll('\n', '\r\n')
  assert.equal(S.netlist(S.fromNet(crlf)), lf)
  const b = H.compile({ ...cfg, net: crlf })
  assert.equal(b.fixed, true)
  assert.ok(b.rows.every((r) => r.v_vin === 5))
  assert.ok(Math.abs(b.devices[1].part.stress.averageW - 0.025) < 1e-10)
  assert.doesNotMatch(b.deck, /PULSE/)
  assert.equal(b.sketch, null)
  assert.equal(S.fromNet('V1 vin 0 5\r\nR1 vin 0 1k').dc, false)
})
