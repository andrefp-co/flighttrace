'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const B = require('../board-link')
const P = require('../packaging')
const L = require('../layout')
const A = require('../assembly')
const C = require('../components')

const rect = '(gr_rect(start 0 0)(end 60 40)(layer "Edge.Cuts"))'
const notch =
  '(gr_poly(pts(xy 0 0)(xy 60 0)(xy 60 20)(xy 30 20)(xy 30 40)(xy 0 40))(layer "Edge.Cuts"))'
const board = (edges) =>
  B.parse(
    '(kicad_pcb(general(thickness 1.6))' +
      edges +
      '(footprint "R" (layer "F.Cu")(at 50 30)(property "Reference" "R1")(pad "1" smd rect (at 0 0)(size 1 1)(net "A"))))'
  )
const volume = (b) => C.volume(B.mesh({ ...b, components: [] })) * 1e9
test('matching bounding boxes do not hide a changed shape or a package outside the board', () => {
  const a = board(rect),
    b = board(notch)
  const delta = B.changes(a, b).join('\n')
  assert.match(delta, /Board outline changed/)
  assert.match(delta, /\+ R1 .*Extends past board outline/)
  assert.ok(Math.abs(volume(b) - 2880) < 1e-6)
  assert.ok(Math.abs(volume(a) - 3840) < 1e-6)
})
test('shuffled and reversed segments close a canonical loop but invalid paths fail', () => {
  const line = (a, z) => '(gr_line(start ' + a + ')(end ' + z + ')(layer "Edge.Cuts"))'
  const open = line('60 40', '60 0') + line('0 0', '0 40') + line('0 40', '60 40')
  assert.deepEqual(board(open + line('0 0', '60 0')).outline, board(rect).outline)
  assert.throws(() => board(open))
  assert.throws(() => board(rect + '(gr_rect(start 80 20)(end 85 30)(layer "Edge.Cuts"))'))
  assert.throws(() =>
    board('(gr_poly(pts(xy 0 0)(xy 60 40)(xy 60 0)(xy 0 40))(layer "Edge.Cuts"))')
  )
})
test('internal cuts remove substrate and trigger package fit checks, even beneath the part', () => {
  const slot = board(rect + '(gr_rect(start 49.9 29.9)(end 50.1 30.1)(layer "Edge.Cuts"))')
  const circle = board(rect + '(gr_circle(center 50 30)(end 51 30)(layer "Edge.Cuts"))')
  assert.match(P.analyze(slot)[0].issues.join(' '), /cutout/)
  assert.match(P.analyze(circle)[0].issues.join(' '), /mounting hole/)
  assert.ok(Math.abs(volume(slot) - (2400 - 0.04) * 1.6) < 1e-6)
  assert.ok(Math.abs(volume(circle) - (2400 - 24 * Math.sin((2 * Math.PI) / 48)) * 1.6) < 1e-6)
  assert.match(B.changes(slot, circle).join(' '), /cutouts changed/)
})
test('KiCad refresh carries substrate, thickness and round holes into the editable PCB', () => {
  const b = L.blank()
  L.place(b, 'R 0603', 10, 10, { 1: 'VCC', 2: 'GND' })
  b.holes = [
    { x: 11, y: 15, diameter: 3.2 },
    { x: 5, y: 8, diameter: 2.5 },
  ]
  const unchanged = B.refresh(b, L.file(b), L)
  assert.deepEqual(unchanged.outline, b.outline)
  assert.deepEqual(unchanged.holes, b.holes)
  const revision = {
    ...b,
    outline: board(notch).outline,
    holes: [{ x: 5, y: 6, diameter: 2 }],
    thickness: 2,
  }
  const next = B.refresh(b, L.file(revision), L)
  assert.deepEqual(next.outline, revision.outline)
  assert.deepEqual(next.holes, revision.holes)
  assert.equal(next.thickness, 2)
})
function populated(count) {
  const b = L.blank()
  b.outline = [
    [0, 0],
    [390, 0],
    [390, 300],
    [0, 300],
  ]
  b.parts = Array.from({ length: count }, (_, i) => ({
    kind: 'R 0603',
    ref: 'R' + (i + 1),
    uid: 'resistor_' + (i + 1),
    x: 4 + 5 * (i % 75),
    y: 4 + 3.5 * Math.floor(i / 75),
    nets: { 1: 'VCC', 2: 'GND' },
    r: 0,
    value: '10k',
  }))
  L.validate(b)
  return b
}
test('the 12,000 pad limit still permits a linked CAD preview and full electrical data', () => {
  const b = populated(6000),
    saved = JSON.stringify(b),
    m = L.mesh(b)
  A.check([{ ...A.make(7), shape: m }])
  assert.equal(m.componentCount, 6000)
  assert.match(m.previewNote, /top faces/)
  assert.equal(m.componentEnds.at(-1), m.index.length / 3)
  assert.equal(saved, JSON.stringify(b))
  assert.equal(L.pads(b).length, 12000)
})
test('preview respects the remaining assembly budget and never silently drops a substrate', () => {
  const maximum = L.capacity([{ type: 6, shape: { index: { length: 119940 } } }])
  assert.equal(maximum, 20)
  const b = populated(5)
  assert.match(L.mesh(b, maximum).previewNote, /substrate only/)
  assert.throws(() => L.mesh(b, 11), /substrate exceeds/)
})
