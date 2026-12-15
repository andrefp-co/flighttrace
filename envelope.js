'use strict'
// Illustrative game envelopes. These are not published operating limits or failure predictions.
const Envelope = (() => {
  const limits = {
    transport: [2.5, -1, 345, 0.91],
    trainer: [3.8, -1.5, 160, 0.42],
    glider: [5, -2, 140, 0.45],
    delta: [6, -3, 780, 3],
    lifting: [4, -2, 1000, 6],
  }
  function assess(s, type, dt) {
    const profile = limits[type]
    if (!profile || s.failure) return s
    const [up, down, kts, mach] = profile
    const load = s.load >= 0 ? s.load / up : s.load / down
    const speed = Math.max(s.ias / kts, s.mach / mach)
    const severity = Math.max(load, speed)
    const damage = Math.min(1, (s.damage || 0) + dt * (Math.max(0, severity - 1) ** 2 * 3))
    const warning = severity > 1 ? (speed > load ? 'OVERSPEED' : 'LOAD LIMIT') : ''
    return {
      ...s,
      damage,
      warning,
      failure:
        damage >= 1 ? (warning === 'OVERSPEED' ? 'Overspeed failure' : 'Structural overload') : '',
    }
  }
  function turn(s, demand, type, dt, density, speedTarget) {
    // Rate is the result of normal acceleration. Positive g is up in body axes.
    const rad = Math.PI / 180,
      g = 9.80665,
      v = Math.max(s.speed, 1)
    const bank = Math.cos(s.bank * rad),
      path = s.path * rad
    const required =
      (Math.cos(path) + (v * (demand - s.path) * rad * 0.45) / g) / Math.max(0.15, bank)
    const clLimit =
      (density / 1.225) *
      (v / ({ transport: 65, glider: 20, delta: 105, lifting: 165 }[type] || 32)) ** 2
    const n = Math.max(
      -Math.min(3, 0.48 * clLimit),
      Math.min(type === 'transport' ? 4.2 : 7, clLimit, required)
    )
    s.load = (s.load ?? 1) + (n - (s.load ?? 1)) * (1 - Math.exp(-dt * 3))
    s.path = Math.max(
      -90,
      Math.min(90, s.path + (dt * g * (s.load * bank - Math.cos(path))) / v / rad)
    )
    const thrust = Math.max(-3, Math.min(type === 'transport' ? 2 : 5, 0.5 * (speedTarget - v)))
    s.speed = Math.max(1, s.speed + dt * (thrust - g * Math.sin(path)))
    return s
  }
  return { assess, limits, turn }
})()
if (typeof module !== 'undefined') module.exports = Envelope
