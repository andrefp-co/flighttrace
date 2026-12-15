const assert = require('node:assert/strict')
const test = require('node:test')
const Compute = require('../compute')
const Hardware = require('../hardware')
const sample = (settings, bank = 0) =>
  Compute.circuit({ ...Compute.defaults, ...settings }, [{ t: 0, bank }], Compute.firmware).data[0]
test('power balances across source, harness and converter at every bank', () => {
  for (const bank of [0, -35, 65, 90]) {
    const r = sample({ boards_w: 6, harness: 120 }, bank)
    assert.equal(r.online, 1)
    assert.ok(
      Math.abs(
        r.ocv_v * r.current - r.pack_loss_w - r.harness_loss_w - r.converter_loss_w - r.delivered_w
      ) < 1e-10
    )
    assert.ok(Math.abs(r.pack_v - r.bus_v - r.harness_drop_v) < 1e-12)
    assert.ok(r.servo_w <= 35)
    assert.equal(r.demand_w, 35 + 6 + r.servo_w)
  }
  assert.equal(sample({ boards_w: 6 }).demand_w, 46.25)
  assert.ok(sample({ harness: 120 }).current > sample({}).current)
})
test('lost supply reports unmet demand without imaginary delivered power', () => {
  for (const r of [sample({ initialPct: 0 }), sample({ harness: 5000, volts: 6 })]) {
    assert.equal(r.unserved_w, r.demand_w)
    assert.equal(r.delivered_w + r.current + r.converter_loss_w + r.harness_loss_w, 0)
    assert.equal(r.online, 0)
  }
  for (const settings of [
    { boards_w: -1 },
    { boards_w: Infinity },
    { harness: -1 },
    { harness: 5001 },
  ])
    assert.throws(() => sample(settings))
})
test('single pulse source energy agrees with a resistive duty cycle', () => {
  const b = Hardware.compile({ ...Hardware.initial, net: 'V1 in 0 5\nR1 in 0 1k', on: 3, off: 7 })
  const end = b.rows.at(-1)
  assert.ok(Math.abs(end.energy_j / end.t - 0.0075) < 1e-10)
})
