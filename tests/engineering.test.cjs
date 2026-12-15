const test = require('node:test'),
  assert = require('node:assert/strict')
const H = require('../hardware'),
  E = require('../ecad'),
  C = require('../circuit'),
  B = require('../compute'),
  A = require('../dynamics')
// For the exporter's orthogonal, grid-spaced copper only. Rebuild connectivity from
// Gerber move/draw/flash and plated drill commands, independently of the router.
function recover(files) {
  const parent = new Map()
  function root(x) {
    if (!parent.has(x)) parent.set(x, x)
    while (parent.get(x) !== x) x = parent.get(x)
    return x
  }
  function join(a, b) {
    parent.set(root(a), root(b))
  }
  const pads = new Set()
  for (const side of ['F', 'B']) {
    let last
    for (const [, x, y, d] of files['board-' + side + '_Cu.gbr'].matchAll(
      /^X(\d+)Y(\d+)D0([123])\*/gm
    )) {
      const pt = side + x + ',' + y
      if (d === '1') {
        assert.ok(last)
        join(last, pt)
      }
      if (d === '3') pads.add(pt)
      last = pt
    }
  }
  const holes = []
  for (const [, x, y] of files['board-PTH.drl'].matchAll(/^X([\d.]+)Y([\d.]+)/gm)) {
    const pt = Math.round(x * 1e6) + ',' + Math.round(y * 1e6)
    for (const side of ['F', 'B']) assert.ok(pads.delete(side + pt))
    join('F' + pt, 'B' + pt)
    holes.push('F' + pt)
  }
  assert.equal(pads.size, 0)
  return holes.map(root)
}
for (const [part, line] of Object.entries(E.library.lines)) {
  const net = 'V1 in 0 5\nR1 in out 100\nD1 out 0 ' + line
  test(part + ' pin map, physical artwork and nonlinear model', () => {
    const plan = E.plan({ net })
    assert.deepEqual(plan.parts.find((d) => d.ref === 'D1').pins, ['GND', 'out'])
    for (const returnLayer of ['F.Cu', 'B.Cu']) {
      const p = { ...H.initial, net, returnLayer },
        files = H.files(p)
      const [v, g, r, s, a, k] = recover(files)
      assert.equal(g, k)
      assert.equal(r, v)
      assert.equal(s, a)
      assert.equal(new Set([v, g, s]).size, 3)
      assert.match(files['bom.csv'], /D1,[^\n]*,0,out,/)
      assert.match(
        files['board.kicad_pcb'],
        /reference "D1"[\s\S]*?\(pad "2".*?"out"\)\)\n\(pad "1".*?"0"/
      )
      assert.ok(files['board-F_SilkS.gbr'].includes('D01*'))
    }
    const cfg = { ...C.presets.rc, net }
    const row = C.run(cfg, true).rows[0]
    const v = { '1N4148': 0.77776667038, '1N4007': 0.7318858994, '1N5819': 0.262023717 }[part]
    assert.ok(Math.abs(row.v_out - v) < 1e-6)
    assert.ok(Math.abs(row.i_D1 - row.i_R1) < 1e-9)
    assert.match(C.spice(cfg), / RS=/)
  })
}
test('OCV follows charge while the fixed supply remains reproducible', () => {
  const b = { ...B.defaults, profile: 'li-ion', initialPct: 50, ah: 1 }
  const { data } = B.circuit(
    b,
    [0, 200, 400, 3600].map((t) => ({ t, bank: 0 })),
    B.firmware
  )
  assert.equal(data[0].soc_pct, 50)
  assert.ok(data[1].ocv_v < data[0].ocv_v && data[1].current > data[0].current)
  assert.equal(data.at(-1).online, 0)
  assert.equal(data.at(-1).soc_pct, 0)
  assert.throws(() => B.circuit({ ...b, initialPct: 110 }, [], B.firmware))
})
test('propulsive power is speed dependent and static thrust is bounded', () => {
  assert.equal(A.propEfficiency(0), 0)
  assert.ok(A.propEfficiency(20) < A.propEfficiency(40))
  assert.ok(A.propEfficiency(95) < A.propEfficiency(56))
  const s = { ...A.start(A.defaults), v: 0, throttle: 1 }
  assert.ok(Number.isFinite(A.loads(A.defaults, s).thrust))
})
