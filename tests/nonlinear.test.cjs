'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const Circuit = require('../circuit')
const { run, presets, spice, parse } = Circuit
const bench = { code: 'command = 1', mass: 1, friction: 0, spring: 0, duration: 0.05, steps: 1000 }
const hash = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex')
const VT = (1.380649e-23 * 300.15) / 1.602176634e-19
const shockley = (v, is = 1e-14, n = 1) => is * Math.expm1(v / (n * VT)) + 1e-12 * v

test('linear presets are bit for bit unchanged without a diode', () => {
  // SHA-256 of JSON rows recorded from the linear-only solver at commit 344660c with Node 22.
  // JSON prints the shortest text that restores each double, so equal hashes mean equal bits.
  const recorded = {
    stage: 'b4d1ce03f0f78e1882f9bd0737080ce76cbcf6c010012587b3f239d6fc8eee89',
    rc: 'cb52ab2f6d5cae4b4d0fd7f51e7a44eaeeb3c24f2c693b8696d72094f4ffa686',
    rc_dc: '1abe5c5057f5c3f236769ecb2f5ab645565cccbb1a0d64b2c808b2e4cc5e3d57',
    ringing: 'b508c5c901d59721be7c55958e7a2b7db8c0ab758bdd0c6844a43ddb8da287ca',
    ringing_dc: 'bbe5ca49b9c2e0baa5d4e032849eb228b3ee80c675ba44073aac981b67debaeb',
    divider: '44333ab8c77ae744af4d11b480e332840bfef2bee6c7e5e57c55853c708ef2f6',
    divider_dc: '3394e0754847ddf8583981e1f8a62103136768bb2c4cba02379cfa1d5d7f68f8',
    filter: '71ac565ce1bfb95392e22bed160b41472b192c09243f7f1559feaef823db51fb',
    filter_dc: 'd946a8a1c7b644873fc7eb90a9ae0dd034d542220cd4c802f844385fcfed51c1',
  }
  // The rectifier preset holds a diode, so it has no linear-only record.
  for (const key of Object.keys(presets).filter((k) => k !== 'rectifier')) {
    assert.equal(hash(run(presets[key]).rows), recorded[key], key)
    if (key !== 'stage')
      assert.equal(hash(run(presets[key], true).rows), recorded[key + '_dc'], key)
  }
  assert.equal(
    hash(['rc', 'ringing', 'divider', 'filter'].map((key) => spice(presets[key]))),
    'bc70681f82c01cc1af5bbedb390e51cc2d30cb034d254d59c852f3493735237c'
  )
})

test('diode and resistor DC points match ngspice and the Shockley equation', () => {
  // Measured with ngspice 42, .op with reltol=1e-6 abstol=1e-14 vntol=1e-9 and numdgt=15.
  // Columns: source volts, diode volts, diode amps. Simulated reference, no hardware.
  const reference = [
    [-5, -4.99999999499, -5.009999993129183e-12],
    [-1, -0.9999999989900001, -1.009999766387924e-12],
    [0, 7.323378444748195e-29, 7.323378444748195e-41],
    [0.3, 0.2999989101705352, 1.089829464851706e-9],
    [0.5, 0.497723772368556, 0.000002276227631443898],
    [0.7, 0.5964612061014538, 0.000103538793898546],
    [1, 0.6294407107719352, 0.0003705592892294874],
    [2, 0.6626368243255513, 0.001337363175674486],
    [5, 0.6928875985993175, 0.004307112401400686],
    [12, 0.7177944545370851, 0.01128220554621234],
  ]
  for (const [source, volts, amps] of reference) {
    const net = 'V1 in 0 ' + Math.abs(source) + '\nR1 in a 1k\nD1 a 0 IS=1e-14 N=1'
    const row = run({ ...bench, net: source < 0 ? net.replace('V1 in 0', 'V1 0 in') : net }, true)
      .rows[0]
    // Largest measured differences were 2.5e-7 V and 6.0e-6 of the current.
    assert.ok(Math.abs(row.v_a - volts) < 1e-6, 'volts at ' + source)
    assert.ok(Math.abs(row.i_D1 - amps) <= 2e-5 * Math.abs(amps) + 1e-18, 'amps at ' + source)
    // Independent of any simulator: the loop equation and the device equation both hold.
    assert.ok(Math.abs(row.i_R1 - row.i_D1) <= 1e-9 * Math.abs(row.i_D1) + 1e-15)
    assert.ok(Math.abs(row.i_D1 - shockley(row.v_a)) <= 1e-12 * Math.abs(row.i_D1))
    assert.ok(Math.abs(source - row.v_a - 1000 * row.i_R1) < 1e-9)
  }
})

test('half-wave rectifier with RC load follows ngspice and converges at first order', () => {
  const cfg = {
    ...bench,
    net: 'V1 in 0 SIN 5 100\nD1 in out IS=1e-14 N=1\nR1 out 0 1k\nC1 out 0 10u',
  }
  // v(out) from ngspice 42 at row index, same deck and tolerances as tools/spice.cjs.
  // Measured over all 1000 rows: RMS 2.435 mV, max 18.844 mV at diode turn-on.
  const reference = [
    [49, 4.30189255],
    [99, 3.42354475],
    [149, 2.66625795],
    [199, 2.07648269],
    [249, 4.30200453],
    [499, 3.4235442],
    [749, 2.66625198],
    [999, 2.07647638],
  ]
  const rows = run(cfg).rows
  for (const [index, volts] of reference)
    assert.ok(Math.abs(rows[index].v_out - volts) < 0.005, 'row ' + index)
  for (const r of rows) {
    assert.ok((r.v_in - r.v_out) * r.i_D1 >= 0)
    assert.ok(Math.abs(r.i_D1 - r.i_R1 - r.i_C1) <= 1e-9 * Math.abs(r.i_D1) + 1e-12)
  }
  // Self-convergence needs no simulator: successive doublings must shrink the change by 2.
  const at = (mult) => {
    const fine = run({ ...cfg, steps: cfg.steps * mult }).rows
    return rows.map((_, i) => fine[(i + 1) * mult - 1].v_out)
  }
  const [a, b, c] = [1, 2, 4].map(at)
  const rms = (x, y) => Math.sqrt(x.reduce((s, v, i) => s + (v - y[i]) ** 2, 0) / x.length)
  const order = Math.log2(rms(a, b) / rms(b, c))
  assert.ok(order > 0.9 && order < 1.1, 'order ' + order)
})

test('bridge rectifier with a floating source converges at every tested resolution', () => {
  // Regression: with partial pivoting the nodes that float behind four blocked junctions
  // carried rounding noise and Newton stalled at 10000 steps with a 1000 uF capacitor.
  const net = 'V1 p n SIN 10 50\nD1 p out\nD2 n out\nD3 0 p\nD4 0 n\nR1 out 0 1k\nC1 out 0 1000u'
  // ngspice 42 gives 8.42606151 V at 0.06 s. Measured difference 2.4 mV at 1200 steps.
  assert.ok(
    Math.abs(run({ ...bench, net, duration: 0.06, steps: 1200 }).rows.at(-1).v_out - 8.42606151) <
      0.005
  )
  for (const steps of [100, 10000]) {
    const last = run({ ...bench, net, duration: 0.06, steps }).rows.at(-1)
    assert.ok(Math.abs(last.v_out - 8.426) < 0.05, steps + ' steps')
  }
})

test('other diode networks solve and conserve current', () => {
  const dc = (net) => run({ ...bench, net }, true).rows[0]
  const hot = dc('V1 in 0 1000\nR1 in a 1m\nD1 a 0')
  assert.ok(Math.abs(hot.i_D1 - shockley(hot.v_a)) <= 1e-9 * hot.i_D1)
  assert.ok(Math.abs(hot.v_a - 1.19109) < 1e-5)
  const wide = dc('V1 in 0 12\nR1 in a 10\nD1 a 0 IS=1e-3 N=10')
  assert.ok(Math.abs(wide.i_D1 - shockley(wide.v_a, 1e-3, 10)) <= 1e-9 * wide.i_D1)
  const fed = dc('I1 0 a 1\nD1 a 0')
  assert.ok(Math.abs(fed.i_D1 - 1) < 1e-9 && Math.abs(fed.v_a - VT * Math.log(1e14 + 1)) < 1e-9)
  const blocked = dc('V1 in 0 5\nD1 0 in')
  assert.ok(Math.abs(blocked.i_D1 + 1e-14 + 5e-12) < 1e-20)
  // Antiparallel clipper stays within one junction drop for the whole run.
  const clip = run({ ...bench, net: 'V1 in 0 SIN 5 100\nR1 in out 1k\nD1 out 0\nD2 0 out' }).rows
  assert.ok(Math.max(...clip.map((r) => Math.abs(r.v_out))) < 0.7)
  // A diode beside the motor leaves the slide solvable.
  const stage = run({ ...presets.stage, net: presets.stage.net + '\nD1 0 arm IS=1e-12 N=1.5' })
  assert.ok(Math.abs(stage.rows.at(-1).x - 0.1784436) < 1e-6)
})

test('unsolvable diode circuits throw instead of returning numbers', () => {
  // A junction straight across 5 V has no finite answer in this model.
  assert.throws(
    () => run({ ...bench, net: 'V1 in 0 5\nD1 in 0' }, true),
    /Singular|Divergent|converge/
  )
  assert.throws(() => run({ ...bench, net: 'V1 in 0 5\nD1 in 0' }), /Singular|Divergent|converge/)
  // A dangling 1 milliohm branch behind a blocked junction is lost to rounding.
  assert.throws(
    () =>
      run({
        ...bench,
        net: 'V1 n0 0 -5\nR1 n1 n3 1m\nR2 n0 n4 1\nD3 n0 n1 IS=1e-14 N=2\nR4 0 n0 1\nD7 n0 0 IS=1e-14 N=0.7',
      }),
    /Diode solution did not converge at [\d.e-]+ s/
  )
})

test('diode netlist fields are validated and exported as a model card', () => {
  const d = parse('V1 a 0 1\nD1 a 0').parts[1]
  assert.deepEqual([d.type, d.v, d.n], ['D', 1e-14, 1])
  const e = parse('V1 a 0 1\nD1 a 0 N=1.8 IS=2n').parts[1]
  assert.deepEqual([e.v, e.n], [2e-9, 1.8])
  for (const line of [
    'D1 a 0 1k',
    'D1 a 0 IS=1e-14 IS=1e-13',
    'D1 a 0 IS=0',
    'D1 a 0 N=0.1',
    'D1 a 0 RS=-1',
    'D1 a 0 DRIVE 1',
    'D1 a a',
  ])
    assert.throws(() => parse('V1 a 0 1\n' + line), /Line 2/)
  const deck = spice({ ...bench, net: 'V1 in 0 SIN 5 100\nD1 in out IS=2n N=1.8\nR1 out 0 1k' })
  assert.match(deck, /\nD1 in out FT_D1\n/)
  assert.match(deck, /\n\.model FT_D1 D\(IS=2e-9 N=1\.8\)\n/)
})
