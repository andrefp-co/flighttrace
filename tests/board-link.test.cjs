'use strict'
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs')
const Link = require('../board-link'),
  A = require('../assembly')
const sample = fs.readFileSync(require.resolve('../docs/native/rlc-kicad.zip'))
const pcb =
  '(kicad_pcb (general (thickness 1.2))(gr_rect (start 10 20)(end 70 50)(layer "Edge.Cuts"))(footprint "test" (layer "B.Cu")(at 28 35 90)(property "Reference" "U1")(pad "A1" smd rect (at 3 0 90)(size 2 4)(net "SCL"))))'
test('KiCad ZIP maps pins, placements and tracks to bounded CAD geometry', async () => {
  const b = await Link.read(new File([sample], 'flight.zip'))
  assert.equal(b.tracks.length, 8)
  assert.equal(b.components[0].ref, 'J1')
  assert.deepEqual(
    b.components[0].pads.map((p) => p.net),
    ['in', '0']
  )
  assert.equal(b.components[0].pads[1].y, 21.59)
  A.check([{ ...A.make(7), shape: Link.mesh(b) }])
})
test('board datum, rotation, back placement and mm to metre conversion', () => {
  const b = Link.parse(pcb),
    p = b.components[0].pads[0]
  assert.deepEqual([p.x, p.y, p.net], [18, 12, 'SCL'])
  const shape = Link.mesh(b)
  assert.deepEqual(shape.points.slice(0, 3), [-0.03, -0.015, 0])
  assert.deepEqual(shape.points.slice(24, 27), [-0.014, 0.002, -0.001])
})
test('reject partial saves, unsupported curves and invalid dimensions', () => {
  for (const input of [
    pcb.slice(0, -1),
    pcb.replace('gr_rect', 'gr_arc'),
    pcb.replace('1.2', 'NaN'),
    pcb.replace('1.2', '0'),
    pcb + pcb,
  ])
    assert.throws(() => Link.parse(input))
})
test('damaged stored PCB inside project fails integrity check', async () => {
  const bytes = Buffer.from(sample)
  const pos = bytes.indexOf('(kicad_pcb')
  assert.ok(pos > 0)
  bytes[pos + 1] ^= 1
  await assert.rejects(Link.read(new File([bytes], 'broken.zip')), /Damaged/)
})
