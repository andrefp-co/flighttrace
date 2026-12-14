'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const Circuit = require('../circuit')
const Ecad = require('../ecad')
const ft = require('../api/flighttrace.cjs')

const rectifier =
  'V1 in 0 SIN 10 50\n' +
  'D1 in out IS=2.52e-9 N=1.752 // part=1N4148\n' +
  'C1 out 0 100u\n' +
  'R1 out 0 1k'
const solved = (net, extra = {}) => {
  const cfg = { ...Circuit.presets.rc, net, duration: 0.1, steps: 2000, ...extra }
  return Ecad.plan(cfg, Circuit.run(cfg, false))
}
const part = (plan, ref) => plan.parts.find((p) => p.ref === ref)

test('stress matches the closed form for a resistor divider', () => {
  const plan = solved('V1 in 0 12\nR1 in out 1k\nR2 out 0 2k')
  const r2 = part(plan, 'R2')
  assert.ok(Math.abs(r2.stress.peakV - 8) < 1e-6)
  assert.ok(Math.abs(r2.stress.peakA - 0.004) < 1e-9)
  assert.ok(Math.abs(r2.stress.averageW - 0.032) < 1e-6)
  assert.equal(r2.package, '0603')
  assert.equal(r2.status, 'ok')
})

test('a resistor moves to the smallest package that carries twice its dissipation', () => {
  // 10 V across 1 kOhm is 100 mW, so 50 percent derating needs a 0.25 W part.
  const plan = solved('V1 in 0 10\nR1 in 0 1k')
  assert.equal(part(plan, 'R1').package, '1206')
  assert.equal(part(plan, 'R1').status, 'ok')
})

test('a pinned package that is too small is kept and flagged with the one that fits', () => {
  const plan = solved('V1 in 0 10\nR1 in 0 1k // pkg=0603')
  const r1 = part(plan, 'R1')
  assert.equal(r1.package, '0603')
  assert.equal(r1.status, 'over')
  assert.match(r1.issues.join(' '), /Package 0603 is too small\. 1206 fits\./)
})

test('a resistor beyond every chip rating asks for a power part and has no footprint', () => {
  const plan = solved('V1 in 0 12\nR1 in 0 10')
  const r1 = part(plan, 'R1')
  assert.equal(r1.status, 'over')
  assert.equal(r1.footprint, '')
  assert.match(r1.issues.join(' '), /power resistor/)
})

test('an unknown package is reported and not used', () => {
  const plan = solved('V1 in 0 1\nR1 in 0 1k // pkg=9999')
  assert.match(part(plan, 'R1').issues.join(' '), /Unknown package 9999/)
  assert.equal(part(plan, 'R1').package, '0603')
})

test('values off the preferred series name the nearest standard value', () => {
  const plan = solved('V1 in 0 1\nR1 in out 1.05k\nC1 out 0 5u')
  assert.match(part(plan, 'R1').issues.join(' '), /E24 value\. Nearest is 1 kOhm/)
  assert.match(part(plan, 'C1').issues.join(' '), /E12 value\. Nearest is 4\.7 uF/)
  assert.deepEqual(Ecad.preferred(4700, [10, 47]), { value: 4700, offPercent: 0 })
})

test('capacitors are chosen by value and derated voltage', () => {
  const low = solved('V1 in 0 5\nR1 in out 1k\nC1 out 0 100n')
  assert.equal(part(low, 'C1').package, '0603')
  // 20 V is over half of the 25 V ceramic, so the choice moves to an electrolytic at 80 percent.
  const mid = solved('V1 in 0 20\nR1 in out 100\nC1 out 0 10u')
  assert.equal(part(mid, 'C1').package, 'Radial 5 mm')
  assert.equal(part(mid, 'C1').status, 'ok')
  const high = solved('V1 in 0 24\nR1 in out 100\nC1 out 0 10u')
  assert.equal(part(high, 'C1').status, 'over')
  assert.equal(part(high, 'C1').footprint, '')
  // An ideal capacitor dissipates nothing, so no average power is reported.
  assert.equal(part(low, 'C1').stress.averageW, null)
})

test('a reversed polarized capacitor is flagged', () => {
  const plan = solved('V1 in 0 SIN 5 50\nR1 in out 10\nC1 out 0 100u')
  assert.equal(part(plan, 'C1').symbol, 'Device:C_Polarized')
  assert.equal(part(plan, 'C1').status, 'over')
  assert.match(part(plan, 'C1').issues.join(' '), /Voltage reverses/)
})

test('library diodes are recognised by annotation or by model values and rated', () => {
  const plan = solved(rectifier)
  const d1 = part(plan, 'D1')
  assert.equal(d1.text2, '1N4148')
  assert.equal(d1.status, 'ok')
  // The blocked half cycle puts about source peak plus held output across the diode.
  assert.ok(d1.stress.peakV > 17 && d1.stress.peakV < 20, String(d1.stress.peakV))
  const byModel = solved(rectifier.replace(' // part=1N4148', ''))
  assert.equal(part(byModel, 'D1').text2, '1N4148')
  const schottky = solved(
    'V1 in 0 SIN 40 50\nD1 in out ' + Ecad.library.lines['1N5819'] + '\nR1 out 0 1k\nC1 out 0 1u'
  )
  assert.equal(part(schottky, 'D1').status, 'over')
  assert.match(part(schottky, 'D1').issues.join(' '), /80 percent of the 40 V rating/)
  const heavy = solved('V1 in 0 5\nD1 in out ' + Ecad.library.lines['1N4148'] + '\nR1 out 0 10')
  assert.match(part(heavy, 'D1').issues.join(' '), /Average forward current/)
  const unknown = solved('V1 in 0 5\nD1 in out IS=1e-14 N=1\nR1 out 0 1k')
  assert.equal(part(unknown, 'D1').status, 'select')
})

test('without a solved run every part is marked unchecked, never ok', () => {
  const plan = Ecad.plan({ net: rectifier })
  assert.equal(plan.checked, false)
  for (const ref of ['D1', 'C1', 'R1']) assert.equal(part(plan, ref).status, 'unchecked')
})

// A small reader for the s-expression netlist, independent of the writer.
function sexp(text) {
  const tokens = text.match(/\(|\)|"(?:\\.|[^"\\])*"|[^\s()]+/g)
  let i = 0
  const read = () => {
    const t = tokens[i++]
    if (t !== '(') return t.startsWith('"') ? t.slice(1, -1).replace(/\\(.)/g, '$1') : t
    const list = []
    while (tokens[i] !== ')') {
      assert.ok(i < tokens.length, 'unbalanced netlist')
      list.push(read())
    }
    i++
    return list
  }
  const tree = read()
  assert.equal(i, tokens.length, 'text after the netlist')
  return tree
}
const find = (list, name) => list.filter((x) => Array.isArray(x) && x[0] === name)

test('the KiCad netlist is balanced, ASCII, and connects every pin once', () => {
  const plan = solved(rectifier)
  const text = Ecad.kicad(plan, { date: '2026-01-01' })
  assert.ok(/^[\x20-\x7e\n]*$/.test(text), 'netlist must be plain ASCII')
  const tree = sexp(text)
  assert.equal(tree[0], 'export')
  const comps = find(find(tree, 'components')[0], 'comp')
  assert.deepEqual(
    comps.map((c) => [find(c, 'ref')[0][1], find(c, 'value')[0][1]]),
    [
      ['V1', 'sine 10 V at 50 Hz'],
      ['D1', '1N4148'],
      ['C1', '100u'],
      ['R1', '1k'],
    ]
  )
  assert.equal(find(comps[1], 'footprint')[0][1], 'Diode_THT:D_DO-35_SOD27_P7.62mm_Horizontal')
  const nets = Object.fromEntries(
    find(find(tree, 'nets')[0], 'net').map((n) => [
      find(n, 'name')[0][1],
      find(n, 'node').map((x) => find(x, 'ref')[0][1] + '.' + find(x, 'pin')[0][1]),
    ])
  )
  // KiCad Device:D has the cathode on pin 1. The netlist line is D1 anode cathode.
  assert.deepEqual(nets, {
    GND: ['V1.2', 'C1.2', 'R1.2'],
    in: ['V1.1', 'D1.2'],
    out: ['D1.1', 'C1.1', 'R1.1'],
  })
  const pins = Object.values(nets).flat()
  assert.equal(new Set(pins).size, pins.length)
  assert.equal(pins.length, plan.parts.length * 2)
})

test('an inductor carries no footprint so the layout tool cannot place a guess', () => {
  const plan = solved('V1 in 0 5\nR1 in a 10\nL1 a 0 1m')
  assert.equal(part(plan, 'L1').status, 'select')
  assert.match(part(plan, 'L1').issues.join(' '), /saturation current above/)
  assert.ok(!/\(comp \(ref "L1"\)\n\s+\(value "1m"\)\n\s+\(footprint/.test(Ecad.kicad(plan)))
})

test('the bill of materials quotes cells that hold commas and has one row per part', () => {
  const plan = solved(rectifier)
  const lines = Ecad.bom(plan).trim().split('\n')
  assert.equal(lines.length, plan.parts.length + 1)
  assert.ok(lines[0].startsWith('Reference,Value,Description,Package'))
  assert.ok(lines[1].includes('"Voltage source, off board. Two pin header"'))
  assert.ok(/^[\x20-\x7e\n]*$/.test(lines.join('\n')))
})

test('the ecad command returns the plan, netlist, bill of materials and SPICE deck', () => {
  assert.ok(ft.commands.includes('ecad'))
  const r = ft.run('ecad', { net: rectifier, duration: 0.1, steps: 2000 })
  assert.equal(r.checked, true)
  assert.match(r.kicad_netlist, /^\(export \(version "E"\)/)
  assert.match(r.bom_csv, /^Reference,/)
  assert.match(r.spice, /D1 in out/)
  assert.match(r.note, /not qualified components/)
  // The motor preset has no SPICE form. The export still succeeds and says why.
  const stage = ft.run('ecad', {})
  assert.equal(stage.spice, null)
  assert.match(stage.spice_note, /SPICE export accepts/)
  assert.equal(stage.parts.find((p) => p.ref === 'V1').status, 'over')
  assert.equal(ft.run('ecad', { net: rectifier, check: false }).checked, false)
  assert.throws(() => ft.run('ecad', { preset: 'warp' }), /preset must be/)
})

test('tolerance corners match the closed form for a divider and report the method', () => {
  const cfg = { ...Circuit.presets.divider, net: 'V1 in 0 12\nR1 in out 1k\nR2 out 0 2k' }
  const t = Ecad.tolerance(cfg, 'v_out', true)
  assert.equal(t.method, 'all corners')
  assert.equal(t.runs, 5)
  // Worst cases are the two mixed corners: 12 x 1980 / 2990 and 12 x 2020 / 3010.
  assert.ok(Math.abs(t.span.final[0] - (12 * 1980) / 2990) < 1e-9)
  assert.ok(Math.abs(t.span.final[1] - (12 * 2020) / 3010) < 1e-9)
  assert.equal(t.nominal.final, 8)
  // Comments that pick parts survive the value substitution.
  const noted = Ecad.tolerance({ ...cfg, net: cfg.net + ' // pkg=1206' }, 'v_out', true)
  assert.deepEqual(noted.span, t.span)
  assert.throws(() => Ecad.tolerance(cfg, 'v_nowhere', true), /Unknown signal/)
  assert.throws(
    () => Ecad.tolerance({ ...cfg, net: 'V1 a 0 5\nI1 a 0 1m' }, 'v_a', true),
    /No resistor/
  )
})

test('more than six toleranced parts fall back to one at a time and say so', () => {
  const net =
    'V1 n0 0 10\n' +
    Array.from(
      { length: 7 },
      (_, i) => 'R' + (i + 1) + ' n' + i + ' ' + (i === 6 ? '0' : 'n' + (i + 1)) + ' 1k'
    ).join('\n')
  const t = Ecad.tolerance({ ...Circuit.presets.divider, net }, 'v_n3', true)
  assert.equal(t.method, 'one part at a time')
  assert.equal(t.runs, 15)
  assert.ok(t.span.final[0] < t.nominal.final && t.nominal.final < t.span.final[1])
  const api = ft.run('ecad', { net, tolerance: 'v_n3', check: false })
  assert.equal(api.tolerance.runs, 15)
})

test('the hardware editor takes its parts from the same library, through-hole', () => {
  const H = require('../hardware')
  const net = 'V1 in 0 5\nR1 in out 1k\nD1 out 0 ' + Ecad.library.lines['1N4148'] + '\nR2 in 0 47'
  const board = H.compile({ ...H.initial, net })
  assert.deepEqual(board.errors, [])
  const by = Object.fromEntries(board.devices.map((d) => [d.ref, d]))
  assert.equal(by.R1.part.package, 'Axial 0.25 W')
  assert.match(by.R1.part.footprint, /P7\.62mm/)
  assert.equal(by.D1.part.text2, '1N4148')
  assert.equal(by.D1.part.footprint, Ecad.library.diodes['1N4148'].footprint)
  // 5 V across 47 ohm for half of each cycle is about 266 mW: over a 0.25 W part at 50 percent.
  assert.equal(by.R2.part.status, 'over')
  assert.ok(Math.abs(by.R2.part.stress.averageW - (25 / 47) * 0.5) < 0.01)
  assert.equal(board.warnings.length, 1)
  assert.match(board.warnings[0], /^R2: Dissipates/)
  // A rating warning is reported everywhere and does not block the export.
  const files = H.files({ ...H.initial, net })
  assert.match(files['README.txt'], /Rating warnings: R2/)
  const rows = files['bom.csv'].split('\n')
  assert.ok(rows[0].endsWith('Status,Notes'))
  assert.match(rows[3], /^D1,1N4148,,7\.62,0,out,/)
  assert.match(H.files(H.initial)['README.txt'], /No rating warnings/)
})

test('both exports put the diode cathode on pin 1', () => {
  const H = require('../hardware')
  const net = 'V1 in 0 5\nR1 in out 1k\nD1 out 0 ' + Ecad.library.lines['1N4148']
  // Bench netlist: D1 anode is out, cathode is ground.
  const plan = Ecad.plan({ net })
  assert.deepEqual(part(plan, 'D1').pins, ['GND', 'out'])
  // Board file: the pad at the footprint origin is the anode and is numbered 2.
  const board = H.files({ ...H.initial, net })['board.kicad_pcb']
  const d1 = board.slice(board.indexOf('reference "D1"'))
  const pads = [...d1.matchAll(/\(pad "(\d)" [^\n]*\(net \d+ "(\w+)"\)\)/g)].slice(0, 2)
  assert.deepEqual(
    pads.map((m) => [m[1], m[2]]),
    [
      ['2', 'out'],
      ['1', '0'],
    ]
  )
  // Every other part keeps the first node on pin 1.
  const r1 = board.slice(board.indexOf('reference "R1"'))
  assert.match(r1, /\(pad "1" [^\n]*"in"\)\)\n\(pad "2" [^\n]*"out"\)\)/)
})
