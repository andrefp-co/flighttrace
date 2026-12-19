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
    const g = s.load ?? 1,
      ias = s.ias ?? 0,
      m = s.mach ?? 0
    if (![g, ias, m, dt].every(Number.isFinite)) return s
    const load = g >= 0 ? g / up : g / down
    const speed = Math.max(ias / kts, m / mach)
    const severity = Math.max(load, speed)
    const add = dt * (Math.max(0, severity - 1) ** 2 * 3)
    const damage = Math.min(1, (s.damage || 0) + add)
    // The label names whichever cause did more of the damage, not the last step.
    const fast = (s.fast || 0) + (speed > load ? add : 0)
    const warning = severity > 1 ? (speed > load ? 'OVERSPEED' : 'LOAD LIMIT') : ''
    return {
      ...s,
      damage,
      fast,
      warning,
      failure:
        damage >= 1 ? (fast * 2 >= damage ? 'Overspeed failure' : 'Structural overload') : '',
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
    if (type === 'glider') {
      // Illustrative parabolic drag polar. At n=1, best L/D is 35 at 30 m/s EAS.
      // World integrates altitude with the end-of-step velocity. Solve its energy
      // balance so a pitch or speed command cannot create mechanical energy.
      const qRatio = Math.max(0.01, (density / 1.225) * (v / 30) ** 2)
      const drag = (g * (qRatio + (s.load * s.load) / qRatio)) / 70
      const rise = dt * g * Math.sin(s.path * rad)
      const retained = Math.max(0, s.speed ** 2 - 2 * drag * dt * s.speed)
      s.speed = Math.sqrt(rise ** 2 + retained) - rise
    } else {
      const thrust = Math.max(-3, Math.min(type === 'transport' ? 2 : 5, 0.5 * (speedTarget - v)))
      s.speed = Math.max(1, s.speed + dt * (thrust - g * Math.sin(path)))
    }
    return s
  }
  return { assess, limits, turn }
})()
if (typeof module !== 'undefined') module.exports = Envelope
