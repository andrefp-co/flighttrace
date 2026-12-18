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
    const a = args(k, 'test', 'sha256:' + 'd'.repeat(64))
    assert.match(a.at(-4), /sha256:[a-f0-9]{64}$/)
    for (const item of ['--network=none', '--read-only', '--pull=never', '--cap-drop=ALL'])
      assert.ok(a.includes(item))
    assert.ok(!a.includes('-v'))
  }
  assert.throws(() => args('unexpected'))
  assert.throws(() => args('surface', 'test', 'mutable:tag'), /FT_NATIVE_IMAGE/)
})
test('independent script rebuilds the same nets from copper and drill files', (t) => {
  const cp = require('node:child_process'),
    fs = require('node:fs'),
    os = require('node:os'),
    path = require('node:path')
  if (cp.spawnSync('python3', ['--version']).error) return t.skip('python3 is not installed')
  const check = (files) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-board-'))
    for (const [name, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true })
      fs.writeFileSync(path.join(dir, name), text)
    }
    const out = cp.spawnSync('python3', ['-I', 'tools/gerber-nets.py', dir], { encoding: 'utf8' })
    fs.rmSync(dir, { recursive: true })
    return JSON.parse(out.stdout)
  }
  for (const p of [H.initial, { ...H.initial, returnLayer: 'B.Cu' }]) {
    const r = check(H.files(p))
    assert.deepEqual(r.problems, [])
    assert.equal(r.pads, 8)
    assert.equal(r.nets, 3)
    assert.equal(r.copper_islands, 3)
    assert.deepEqual(r.board_mm, [50.8, 38.1])
    assert.ok(r.min_clearance_mm >= 0.3)
  }
  // A diode puts its cathode on pad 1, so the copper must still match the netlist with the pads swapped.
  const clamp = check(
    H.files({ ...H.initial, net: 'V1 in 0 5\nR1 in out 1k\nD1 out 0 // part=1N4148', layout: {} })
  )
  assert.deepEqual(clamp.problems, [])
  assert.equal(clamp.pads, 6)
  // The checker must notice a cut trace and a bridge, or a clean result would mean nothing.
  const files = H.files(H.initial),
    lines = files['board-F_Cu.gbr'].split('\n'),
    draws = lines.flatMap((l, i) => (l.endsWith('D01*') ? [i] : []))
  lines[draws[5]] = lines[draws[5]].replace('D01*', 'D02*')
  assert.match(check({ ...files, 'board-F_Cu.gbr': lines.join('\n') }).problems.join(), /OPEN/)
  const bridge = files['board-F_Cu.gbr'].replace(
    'M02*',
    'X5715000Y19050000D02*\nX5715000Y16510000D01*\nM02*'
  )
  assert.match(check({ ...files, 'board-F_Cu.gbr': bridge }).problems.join(), /SHORT/)
})
test('preview follows the exact RC charge within 2 mV and refuses an overloaded input', () => {
  // V1 5 V through R1 1k into C1 1u with R2 10k to ground: Thevenin 5 x 10/11 V, tau (1k || 10k) x 1u.
  const b = H.compile(H.initial),
    tau = ((1000 * 10000) / 11000) * 1e-6
  let worst = 0
  for (const r of b.rows.filter((r) => r.command))
    worst = Math.max(worst, Math.abs(r.v_out - ((5 * 10) / 11) * (1 - Math.exp(-r.t / tau))))
  assert.ok(worst < 0.002, 'worst error ' + worst)
  const short = H.compile({ ...H.initial, net: 'V1 in 0 5\nR1 in 0 1' })
  assert.match(short.errors.join(), /J1 would carry 5 A peak, above the 3 A header rating/)
  assert.throws(() => H.files({ ...H.initial, net: 'V1 in 0 5\nR1 in 0 1' }), /header rating/)
  const warm = H.compile({ ...H.initial, net: 'V1 in 0 5\nR1 in 0 2.5' })
  assert.deepEqual(warm.errors, [])
  assert.match(warm.warnings.join(' '), /R1: 2 A peak is above about 1\.05 A for a 0\.32 mm trace/)
})
test('exported flow case keeps the viscous number at or below one on every mesh', () => {
  const foam = require('../foam')
  for (const n of [16, 32, 64]) {
    const dt = +foam({ n })['system/controlDict'].match(/deltaT ([\d.e-]+)/)[1],
      dy = 0.004 / n
    assert.ok((1e-6 * dt) / (dy * dy) <= 1 + 1e-12, 'n ' + n)
  }
  // The 16 cell case is unchanged, so its recorded OpenFOAM result still applies.
  assert.match(foam({ n: 16 })['system/controlDict'], /deltaT 0\.02;/)
})
