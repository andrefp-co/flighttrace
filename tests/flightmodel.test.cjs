'use strict'
// Independent checks of the point-mass flight model against textbook results and a
// separately written fourth-order reference integrator. These hold the numerical accuracy
// the handbook describes. They test the model equations, not any real aircraft.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const A = require('../dynamics')
const p = A.defaults,
  g = 9.80665,
  level = A.start(p)

test('phugoid period matches the Lanchester estimate within 1 percent', () => {
  let s = { ...level, gamma: 2 * A.rad },
    previous = s
  const crossings = []
  for (let i = 0; i < 6000; i++) {
    s = A.step(p, s, level)
    if (previous.gamma < 0 && s.gamma >= 0)
      crossings.push(s.t - (A.dt * s.gamma) / (s.gamma - previous.gamma))
    previous = s
  }
  const period = crossings[1] - crossings[0],
    lanchester = (Math.PI * Math.SQRT2 * p.speed) / g
  assert.ok(Math.abs(period / lanchester - 1) < 0.01, period + ' s against ' + lanchester + ' s')
})

test('change in mechanical energy equals the work of thrust minus drag', () => {
  const energy = (s) => 0.5 * p.mass * s.v ** 2 + p.mass * g * s.h,
    power = (s) => {
      const a = A.loads(p, s)
      return (a.thrust - a.drag) * s.v
    }
  let s = { ...level, gamma: 2 * A.rad },
    work = 0
  const before = energy(s)
  for (let i = 0; i < 3000; i++) {
    const a = power(s)
    s = A.step(p, s, { alpha: level.alpha, bank: 25, throttle: 0.6 })
    work += ((a + power(s)) / 2) * A.dt
  }
  assert.ok(Math.abs((energy(s) - before - work) / work) < 1e-3)
})

test('a 30 s climbing turn agrees with a fine-step fourth-order reference', () => {
  // The reference derivative is written out here from the handbook equations, without wind.
  const rate = (s) => {
    const a = A.loads(p, s),
      c = Math.cos(s.gamma),
      b = s.bank * A.rad
    return {
      x: s.v * c * Math.sin(s.psi),
      y: s.v * c * Math.cos(s.psi),
      h: s.v * Math.sin(s.gamma),
      v: (a.thrust - a.drag) / p.mass - g * Math.sin(s.gamma),
      psi: (a.lift * Math.sin(b)) / (p.mass * s.v * c),
      gamma: ((a.lift * Math.cos(b)) / p.mass - g * c) / s.v,
    }
  }
  const add = (s, k, f) => {
    const out = { ...s }
    for (const key in k) out[key] += k[key] * f
    return out
  }
  const rk4 = (s, h) => {
    const k1 = rate(s),
      k2 = rate(add(s, k1, h / 2)),
      k3 = rate(add(s, k2, h / 2)),
      k4 = rate(add(s, k3, h))
    let out = add(s, k1, h / 6)
    out = add(out, k2, h / 3)
    out = add(out, k3, h / 3)
    return add(out, k4, h / 6)
  }
  const start = { ...level, bank: 30, alpha: level.alpha + 1.5, throttle: 1, gamma: A.rad }
  let model = start,
    reference = start
  for (let i = 0; i < 1500; i++) {
    model = A.step(p, model, start)
    for (let j = 0; j < 20; j++) reference = rk4(reference, A.dt / 20)
  }
  // Measured differences are about 0.3 mm in position and height over 971 m of travel.
  assert.ok(Math.hypot(model.x - reference.x, model.y - reference.y) < 0.005)
  assert.ok(Math.abs(model.h - reference.h) < 0.005)
  assert.ok(Math.abs(model.v - reference.v) < 0.001)
  assert.ok(reference.h - start.h > 50, 'the manoeuvre must actually climb')
})

test('accessory bus current matches the closed-form solution', () => {
  // Constant-power load P behind source resistance R: R I^2 - V I + P = 0, lower root.
  const Compute = require('../compute')
  const b = Compute.defaults,
    { data } = Compute.circuit(
      b,
      [
        { t: 0, bank: 0 },
        { t: 10, bank: 21.5543 },
      ],
      Compute.firmware
    )
  const expected = (bank) => {
    const watts =
        (b.computer + b.sensors + b.radio + b.servos * (0.15 + (0.85 * Math.abs(bank)) / 65)) /
        (b.efficiency / 100),
      ohms = b.resistance / 1000
    return (b.volts - Math.sqrt(b.volts ** 2 - 4 * ohms * watts)) / (2 * ohms)
  }
  assert.ok(Math.abs(data[0].current - expected(0)) < 1e-9)
  assert.ok(Math.abs(data[1].current - expected(21.5543)) < 1e-9)
  assert.ok(Math.abs(data[0].bus_v - (b.volts - (expected(0) * b.resistance) / 1000)) < 1e-9)
  assert.ok(Math.abs(data[1].remaining_ah - (b.ah - (expected(0) * 10) / 3600)) < 1e-9)
})

test('engine power falls with altitude by the Gagg and Farrar relation', () => {
  // Density here comes from the separate 1976 standard atmosphere module, not the flight model.
  const Air = require('../atmosphere')
  assert.equal(A.available(p, 0), 800 * p.power)
  // The flight model uses a single troposphere formula, so allow 1 percent at height.
  for (const h of [1000, 3130, 6000, 9000]) {
    const sigma = Air.at(h).density / Air.at(0).density,
      expected = (800 * p.power * (sigma - 0.117)) / 0.883
    assert.ok(Math.abs(A.available(p, h) / expected - 1) < 1e-2, 'available power at ' + h + ' m')
  }
  // Full-throttle thrust follows the same factor, so climb margin shrinks with height.
  const thrust = (h) => A.loads(p, { ...level, h, throttle: 1 }).thrust
  assert.ok(Math.abs(thrust(3130) / thrust(0) - A.available(p, 3130) / A.available(p, 0)) < 1e-12)
  const best = (h) => Math.max(...A.polar({ ...p, height: h }).map((r) => r.roc))
  assert.ok(best(0) > best(3000) && best(3000) > best(6000))
  // Somewhere below 11 km the aircraft can no longer hold level flight at any speed.
  assert.ok(best(10500) < 0 || A.polar({ ...p, height: 10500 }).length === 0)
})
