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
console.log('Bench tests passed')
