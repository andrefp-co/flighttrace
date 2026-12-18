const test = require('node:test')
const assert = require('node:assert/strict')
const native = require('../native')
const H = require('../hardware')
const q = {
  plane: 'XY',
  offset: 3,
  depth: 20,
  loops: [
    [
      [-50, -30],
      [50, -30],
      [50, 30],
      [-50, 30],
    ],
    Array.from({ length: 64 }, (_, i) => [
      10 * Math.cos((i * Math.PI) / 32),
      10 * Math.sin((i * Math.PI) / 32),
    ]),
  ],
}
test('FreeCAD and KiCad keep circles and preserve edited vertices', () => {
  assert.match(native.macro(q), /\[0,0,10\]/)
  assert.match(native.outline(q), /gr_circle/)
  const edited = structuredClone(q)
  edited.loops[1][4][1] += 0.1
  assert.equal(native.outline(edited).match(/gr_line/g).length, 68)
  assert.throws(() => native.macro({ ...q, offset: '1' }))
  assert.throws(() =>
    native.outline({
      ...q,
      loops: [
        [
          [0, 0],
          [1, 1],
          [2, 2],
        ],
      ],
    })
  )
})
test('KiCad archive links diode pins to the shared board and keeps the source', () => {
  const p = { ...H.initial, net: 'V1 in 0 5\nR1 in out 1k\nD1 out 0 // part=1N4148', layout: {} }
  const f = native.project(p)
  assert.deepEqual(JSON.parse(f['board.json']), p)
  assert.match(f['board.kicad_pcb'], /\(pad "1"[^\n]+\(net \d+ "0"\)/)
  assert.match(f['SWORT.kicad_sym'], /\(name "K" .*?\(number "1"/)
  assert.match(f['SWORT.pretty/SWORT_THT_12_D.kicad_mod'], /fp_line/)
  assert.throws(() => native.project({ ...p, net: 'V1 in 0 5\nR1 in 0 1' }))
})
