'use strict'
const assert = require('node:assert/strict')
const { run, presets } = require('../circuit')
const close = (x, y, eps = 1e-9) => assert(Math.abs(x - y) < eps, x + ' != ' + y)
const final = (c, dc) => run(c, dc).rows.at(-1)
close(final(presets.divider, true).v_out, 8)
close(final(presets.rc, true).v_out, 5)
close(final(presets.ringing, true).i_L1, 0)
close(final({ ...presets.rc, net: 'I1 0 out 2m\nR1 out 0 1k' }, true).v_out, 2)
const rc = run(presets.rc)
close(rc.rows[199].v_out, 5 * (1 - (1 + rc.dt / 0.1) ** -200))
close(rc.rows[199].v_out, 5 * (1 - Math.exp(-1)), 0.005)
assert(Math.max(...run(presets.ringing).rows.map((r) => r.v_out)) > 4)
const stage = run(presets.stage)
let diss = 0
for (const r of stage.rows) {
  close(r.v_motor, 8 * r.velocity)
  close(r.current, -r.i_V1)
  diss += stage.dt * (2 * r.current ** 2 + 1.8 * r.velocity ** 2)
  assert(Math.abs(r.command) <= 1)
  assert(
    r.energy_j + 1e-8 >=
      diss + 0.5 * (1.2 * r.velocity ** 2 + 10 * r.x ** 2 + 0.003 * r.current ** 2)
  )
}
close(
  final({ ...presets.stage, duration: 4, steps: 4000 }).x,
  (0.18 * 24 * 12 * 8) / (24 * 12 * 8 + 10 * 2),
  1e-6
)
assert(run({ ...presets.stage, mass: 5 }).rows[50].x < stage.rows[50].x)
assert.throws(() => run(presets.stage, true), /transient/)
for (const net of [
  'V1 a 0 2\nV2 a 0 4',
  'R1 a b 1k\nR2 c 0 2',
  'C1 x 0 1u\nC1 x 0 1u',
  'R1 in 0 -1',
])
  assert.throws(() => run({ ...presets.rc, net }))
// Closed forms. Backward Euler error must halve when the step count doubles (first order).
const exact = {
  rc: (t) => 5 * (1 - Math.exp(-t / 0.1)),
  ringing: (t) => {
    const a = 4 / (2 * 10e-3),
      wd = Math.sqrt(1 / (10e-3 * 47e-6) - a * a)
    return 3.3 * (1 - Math.exp(-a * t) * (Math.cos(wd * t) + (a / wd) * Math.sin(wd * t)))
  },
  filter: (t) => {
    const w = 200 * Math.PI,
      wt = w * 1e-3
    return (2 / (1 + wt * wt)) * (Math.sin(w * t) - wt * Math.cos(w * t) + wt * Math.exp(-t / 1e-3))
  },
}
const worst = (key, mult) =>
  Math.max(
    ...run({ ...presets[key], steps: presets[key].steps * mult }).rows.map((r) =>
      Math.abs(r.v_out - exact[key](r.t))
    )
  )
for (const [key, mv] of [
  ['rc', 4.589],
  ['ringing', 62.93],
  ['filter', 14.072],
]) {
  const coarse = worst(key, 1),
    fine = worst(key, 2)
  close(coarse * 1000, mv, 0.01)
  const order = Math.log2(coarse / fine)
  assert(order > 0.95 && order < 1.05, key + ' order ' + order)
}
// Signed power: delivering sources are positive, with either source type and polarity.
close(final(presets.divider, true).source_w, 0.048)
close(final(presets.divider, true).i_V1, -0.004)
close(final({ ...presets.rc, net: 'I1 0 out 2m\nR1 out 0 1k' }, true).source_w, 0.004)
close(final({ ...presets.rc, net: 'V1 0 a 3\nR1 a 0 1k' }, true).source_w, 0.009)
close(final({ ...presets.rc, net: 'V1 a 0 3\nI1 a 0 1m' }, true).source_w, 0)
// Energy identity. Source energy equals dissipation plus stored energy plus the backward Euler
// loss of half the storage coefficient times each squared state increment, to rounding.
for (const key of ['rc', 'ringing', 'filter', 'stage']) {
  const cfg = presets[key],
    sim = run(cfg),
    prev = {}
  let used = 0,
    stored = 0,
    px = 0,
    pv = 0
  for (const r of sim.rows) {
    for (const d of sim.parts) {
      const i = r['i_' + d.name],
        v = (r['v_' + sim.nodes[d.a]] ?? 0) - (r['v_' + sim.nodes[d.b]] ?? 0),
        s = d.type === 'C' ? v : i,
        last = prev[d.name] ?? 0
      if (d.type === 'R') used += i * i * d.v * sim.dt
      if (d.type === 'C' || d.type === 'L') {
        used += 0.5 * d.v * (s - last) ** 2
        prev[d.name] = s
      }
    }
    if (sim.motor) {
      used += cfg.friction * r.velocity ** 2 * sim.dt
      used += 0.5 * cfg.mass * (r.velocity - pv) ** 2 + 0.5 * cfg.spring * (r.x - px) ** 2
      px = r.x
      pv = r.velocity
    }
  }
  for (const d of sim.parts)
    if (d.type === 'C' || d.type === 'L') stored += 0.5 * d.v * prev[d.name] ** 2
  if (sim.motor) stored += 0.5 * cfg.mass * pv ** 2 + 0.5 * cfg.spring * px ** 2
  const total = sim.rows.at(-1).energy_j
  close((used + stored) / total, 1, 1e-9)
}
// Saturation: an oversized gain still commands within -1 to 1, and a non-finite command throws.
const hard = run({ ...presets.stage, code: 'command = 1e9 * (0.18 - x)' }).rows.map(
  (r) => r.command
)
assert(Math.min(...hard) === -1 && Math.max(...hard) === 1)
assert.throws(() => run({ ...presets.stage, code: 'command = log(0 - 1)' }), /Invalid command/)
console.log('Bench numerical checks passed')
