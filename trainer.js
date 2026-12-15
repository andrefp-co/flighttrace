'use strict'
// Light trainer with speed and flight-path hold. Forces use the shared Flight model.
const Trainer = (() => {
  const aero = typeof module === 'undefined' ? Aero : require('./dynamics')
  const air = typeof module === 'undefined' ? Atmosphere : require('./atmosphere')
  const { rad, dt, clamp } = aero
  const p = { ...aero.defaults, span: 11, root: 1.85, taper: 0.6 }
  function advance(state, target, env) {
    const v = Math.max(12, state.speed)
    const model = { ...p, densityAt: (h) => air.at(h, 0, env.offset).density }
    const pitch = state.path * rad,
      bank = state.bank * rad,
      rho = model.densityAt(state.alt)
    const { area, slope, k } = aero.design(model)
    const q = 0.5 * rho * v * v,
      weight = p.mass * 9.80665
    const lift =
      (weight * (Math.cos(pitch) + clamp(0.07 * (target.path - state.path), -1, 1))) /
      Math.max(0.25, Math.cos(bank))
    const cl = lift / (q * area)
    const alpha = clamp((cl - 0.2) / slope / rad, -6, 17)
    const thrust =
      (p.cd0 + k * cl * cl) * q * area +
      weight * Math.sin(pitch) +
      p.mass * 0.45 * (target.speed - state.speed)
    // Power available falls with height, so the throttle for a given thrust rises with it.
    const throttle = clamp((thrust * v) / aero.available(model, state.alt, v), 0, 1)
    const next = aero.step(
      model,
      {
        t: state.time,
        h: state.alt,
        v: state.speed,
        gamma: pitch,
        psi: state.heading * rad,
        x: 0,
        y: 0,
        alpha: state.alpha ?? alpha,
        bank: state.bank,
        throttle: state.throttle ?? throttle,
      },
      { alpha, bank: target.bank, throttle }
    )
    const a = aero.loads(model, next)
    const velocity = air.vectors({ ...state, speed: 0 }, env)
    const [lat, lon] = air.move(
      state.lat,
      state.lon,
      next.x + velocity.east * dt,
      next.y + velocity.north * dt,
      state.alt
    )
    return {
      ...state,
      time: next.t,
      alt: next.h,
      speed: next.v,
      path: next.gamma / rad,
      heading: (next.psi / rad + 360) % 360,
      bank: next.bank,
      alpha: next.alpha,
      throttle: next.throttle,
      load: a.n,
      stall: a.stall,
      lat,
      lon,
      distance:
        state.distance + Math.hypot(next.x + velocity.east * dt, next.y + velocity.north * dt),
    }
  }
  return { advance }
})()
if (typeof module !== 'undefined') module.exports = Trainer
