'use strict'
const Aero = (() => {
  const g = 9.80665,
    rad = Math.PI / 180,
    dt = 0.02
  const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
  const defaults = {
    dihedral: 4,
    thickness: 12,
    tailSpan: 3.7,
    mass: 930,
    span: 11.2,
    root: 1.88,
    taper: 0.56,
    sweep: 7,
    cd0: 0.029,
    e: 0.82,
    clmax: 1.55,
    power: 135,
    height: 3130,
    speed: 56,
    heading: 319,
    east: 0,
    north: 0,
  }
  const limits = {
    dihedral: [0, 12],
    thickness: [6, 20],
    tailSpan: [2, 5],
    mass: [300, 2400],
    span: [7, 19],
    root: [1, 3],
    taper: [0.3, 1],
    sweep: [0, 16],
    cd0: [0.015, 0.08],
    e: [0.55, 0.97],
    clmax: [0.9, 2.2],
    power: [30, 350],
    height: [2300, 5500],
    speed: [25, 95],
    heading: [0, 360],
    east: [-30, 30],
    north: [-30, 30],
  }
  function check(p) {
    for (const [k, [a, b]] of Object.entries(limits))
      if (!Number.isFinite(p[k]) || p[k] < a || p[k] > b)
        throw Error(k + ' must be between ' + a + ' and ' + b)
    return p
  }
  function design(p) {
    if (p.geometry) {
      const { area, span, k, cd0 } = p.geometry,
        ar = span ** 2 / area
      return {
        area,
        ar,
        k,
        slope: (2 * Math.PI) / (1 + 2 / (p.e * ar)),
        loading: (p.mass * g) / area,
        ld: 1 / (2 * Math.sqrt(k * cd0)),
      }
    }
    const area = (p.span * p.root * (1 + p.taper)) / 2,
      ar = p.span ** 2 / area,
      k = 1 / (Math.PI * p.e * ar)
    return {
      area,
      ar,
      k,
      slope: (2 * Math.PI) / (1 + 2 / (p.e * ar)),
      loading: (p.mass * g) / area,
      ld: 1 / (2 * Math.sqrt(k * p.cd0)),
    }
  }
  const density = (h) => 1.225 * (1 - 2.25577e-5 * h) ** 4.25588
  // Propulsive power in watts at full throttle: rated shaft power in kW, speed-dependent propeller
  // efficiency, and the Gagg and Farrar lapse for a normally aspirated piston engine,
  // (sigma - 0.117) / 0.883 with sigma the density ratio. Rated power applies at sea level.
  // Generic advance-speed envelope. Linear low-speed segment gives finite static thrust.
  function propEfficiency(v) {
    const curve = [
      [0, 0],
      [20, 0.48],
      [35, 0.69],
      [48, 0.79],
      [56, 0.8],
      [65, 0.79],
      [95, 0.62],
      [140, 0.3],
    ]
    for (let i = 1; i < curve.length; i++) {
      const [x, y] = curve[i - 1],
        [x1, y1] = curve[i]
      if (v <= x1) return y + ((y1 - y) * (Math.max(v, 0) - x)) / (x1 - x)
    }
    return 0.3
  }
  const available = (p, h, v = 56) =>
    1000 *
    propEfficiency(v) *
    p.power *
    Math.max(0, ((p.densityAt ?? density)(h) / 1.225 - 0.117) / 0.883)
  function trim(p, h = p.height, v = p.speed, bank = 0) {
    const { area, k, slope } = design(p),
      rho = (p.densityAt ?? density)(h),
      q = 0.5 * rho * v * v
    if (
      !(rho > 0) ||
      !Number.isFinite(rho) ||
      !(v > 0) ||
      !Number.isFinite(v) ||
      !Number.isFinite(bank) ||
      Math.abs(bank) >= 90
    )
      throw Error('Invalid atmosphere, airspeed or bank for level trim')
    const cl = (p.mass * g) / (q * area * Math.cos(bank * rad))
    const alpha = (cl - 0.2) / slope / rad
    const throttle =
      (q * area * ((p.geometry?.cd0 ?? p.cd0) + k * cl * cl) * v) / available(p, h, v)
    const stall = Math.sqrt(
      (2 * p.mass * g) / (rho * area * (p.geometry?.max ?? p.clmax) * Math.cos(bank * rad))
    )
    return {
      alpha,
      throttle,
      stall,
      ok: cl <= (p.geometry?.max ?? p.clmax) && throttle <= 1 && alpha <= 23 && alpha >= -7,
    }
  }
  function start(p) {
    check(p)
    const t = trim(p)
    if (!t.ok) throw Error('No level trim. Raise speed or wing area, reduce mass, or adjust power.')
    return {
      x: 3000,
      y: -5100,
      h: p.height,
      v: p.speed,
      psi: p.heading * rad,
      gamma: 0,
      t: 0,
      alpha: t.alpha,
      bank: 0,
      throttle: t.throttle,
    }
  }
  function loads(p, s) {
    const { area, k, slope } = design(p),
      rho = (p.densityAt ?? density)(s.h),
      q = 0.5 * rho * s.v * s.v
    const linear = 0.2 + slope * s.alpha * rad,
      excess = Math.max(0, linear - (p.geometry?.max ?? p.clmax))
    const cl = Math.min(linear, p.geometry?.max ?? p.clmax) * Math.exp(-excess * 0.75)
    const cd = (p.geometry?.cd0 ?? p.cd0) + k * cl * cl + 0.4 * excess
    const lift = q * area * cl,
      drag = q * area * cd,
      thrust = (available(p, s.h, Math.max(1, s.v)) * s.throttle) / Math.max(1, s.v)
    return {
      rho,
      q,
      cl,
      cd,
      lift,
      drag,
      thrust,
      n: lift / (p.mass * g),
      climb: s.v * Math.sin(s.gamma),
      stall: excess > 0,
    }
  }
  function rate(p, s) {
    const a = loads(p, s),
      cos = Math.cos(s.gamma),
      u = s.v * cos
    return {
      x: u * Math.sin(s.psi) + p.east,
      y: u * Math.cos(s.psi) + p.north,
      h: a.climb,
      v: (a.thrust - a.drag) / p.mass - g * Math.sin(s.gamma),
      // Fade the heading rate near vertical where heading is undefined.
      psi: ((a.lift * Math.sin(s.bank * rad)) / p.mass) * (Math.abs(u) > 2 ? 1 / u : u / 4),
      gamma: ((a.lift * Math.cos(s.bank * rad)) / p.mass - g * cos) / Math.max(1, s.v),
    }
  }
  // A scheduled control change, contact or final sample may split a 20 ms tick.
  function step(p, s, input, seconds = dt) {
    const next = { ...s, t: s.t + seconds }
    for (const [key, limit] of [
      ['alpha', 8],
      ['bank', 38],
      ['throttle', 0.7],
    ])
      next[key] += clamp(input[key] - s[key], -limit * seconds, limit * seconds)
    // Resolve the vertical plane in Cartesian components near a speed
    // reversal. This avoids dividing by vanishing airspeed during recovery.
    if (s.v < 12) {
      const force = loads(p, next),
        c = Math.cos(s.gamma),
        sn = Math.sin(s.gamma)
      const along = (force.thrust - force.drag) / p.mass
      const normal = (force.lift * Math.cos(next.bank * rad)) / p.mass
      const u = s.v * c + (along * c - normal * sn) * seconds
      const w = s.v * sn + (along * sn + normal * c - g) * seconds
      const meanU = (s.v * c + u) / 2
      next.psi += rate(p, next).psi * seconds
      next.x += seconds * (meanU * Math.sin(s.psi) + p.east)
      next.y += seconds * (meanU * Math.cos(s.psi) + p.north)
      next.h += (seconds * (s.v * sn + w)) / 2
      next.gamma = Math.atan2(w, u)
      next.v = Math.hypot(u, w)
    } else {
      // Evaluate forces at the middle of the actuator ramp, not its final deflection.
      const half = { ...next },
        r = rate(p, s)
      for (const key of ['alpha', 'bank', 'throttle']) half[key] = (s[key] + next[key]) / 2
      for (const key in r) half[key] += (r[key] * seconds) / 2
      const mid = rate(p, half)
      for (const key in mid) next[key] += mid[key] * seconds
    }
    if (Math.abs(next.gamma) > Math.PI)
      next.gamma = Math.atan2(Math.sin(next.gamma), Math.cos(next.gamma))
    return next
  }
  function stop(s, ground) {
    if (!Number.isFinite(ground)) return 'Terrain boundary'
    if (s.h <= ground) return 'Ground contact'
    if (s.h > 11000 || s.v > 180 || ![s.h, s.v, s.gamma].every(Number.isFinite))
      return 'Light-aircraft model limit. Use World for higher speeds and altitudes.'
    return ''
  }
  function polar(p) {
    const d = design(p),
      rho = density(p.height),
      rows = []
    for (let v = 15; v <= 110; v++) {
      const t = trim(p, p.height, v)
      if (v < t.stall) continue
      const drag = (t.throttle * available(p, p.height, v)) / v
      rows.push({
        v,
        drag,
        ld: (p.mass * g) / drag,
        kw: (drag * v) / 1000,
        roc: (available(p, p.height, v) - drag * v) / (p.mass * g),
        alpha: t.alpha,
        area: d.area,
      })
    }
    return rows
  }
  return {
    defaults,
    limits,
    check,
    design,
    density,
    available,
    propEfficiency,
    trim,
    start,
    loads,
    step,
    stop,
    polar,
    rad,
    dt,
    clamp,
  }
})()
if (typeof module !== 'undefined') module.exports = Aero
