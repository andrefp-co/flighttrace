'use strict'
// Steady, low-speed electric flight. Analytical model estimates only.
// See docs/flight-power.md for the assumptions and the interval reduction.
;(() => {
  const gravity = 9.80665
  const gas = 8314.32 / 28.9644
  const lapse = 0.0065
  const bounds = {
    massKg: [0.001, 1e6],
    areaM2: [1e-5, 1e5],
    spanM: [0.001, 1e3],
    clMax: [0.001, 10],
    cd0: [0.00001, 3],
    oswald: [0.001, 1],
    efficiency: [0.001, 1],
    auxW: [0, 1e9],
    availableW: [0.001, 1e10],
    usableWh: [0.001, 1e10],
    altitudeM: [0, 11000],
    deltaC: [-60, 60],
    headwindMps: [-200, 200],
    stallMargin: [1, 10],
    maxSpeedMps: [0.1, 400],
  }
  const weather = ['altitudeM', 'deltaC', 'headwindMps']
  const fail = (reason) => ({ ok: false, reason })
  function air(h, delta) {
    const standard = 288.15 - lapse * h
    const pressurePa = 101325 * (standard / 288.15) ** (gravity / (gas * lapse))
    const temperatureK = standard + delta
    return { pressurePa, temperatureK, densityKgM3: pressurePa / (gas * temperatureK) }
  }

  function prepare(x, ranges) {
    if (!x || typeof x !== 'object') return fail('Enter the aircraft and weather inputs.')
    for (const [k, [lo, hi]] of Object.entries(bounds)) {
      if (!Number.isFinite(x[k]) || x[k] < lo || x[k] > hi)
        return fail('Set ' + k + ' between ' + lo + ' and ' + hi + '.')
    }
    if (
      !ranges ||
      typeof ranges !== 'object' ||
      Array.isArray(ranges) ||
      Object.keys(ranges).some((k) => !weather.includes(k))
    )
      return fail('Only altitudeM, deltaC and headwindMps have weather ranges.')
    const pairs = {}
    for (const k of weather) {
      const z = Object.hasOwn(ranges, k) ? ranges[k] : [x[k], x[k]]
      if (
        !Array.isArray(z) ||
        z.length !== 2 ||
        !Number.isFinite(z[0]) ||
        !Number.isFinite(z[1]) ||
        z[0] < bounds[k][0] ||
        z[1] > bounds[k][1] ||
        z[0] > x[k] ||
        z[1] < x[k]
      )
        return fail('Use an ordered, supported ' + k + ' interval containing its nominal value.')
      pairs[k] = z
    }
    const { altitudeM: h, deltaC: t, headwindMps: wind } = pairs
    const nominal = air(x.altitudeM, x.deltaC)
    const thin = air(h[1], t[1]).densityKgM3
    const dense = air(h[0], t[0]).densityKgM3
    const machCapMps = 0.3 * Math.sqrt(1.4 * gas * air(h[1], t[0]).temperatureK)
    const weight = x.massKg * gravity
    const stallMps = Math.sqrt((2 * weight) / (thin * x.areaM2 * x.clMax))
    const minimumMps = stallMps * x.stallMargin
    const w = wind[1]
    const floor = Math.max(minimumMps, w + 0.1)
    const ceiling = Math.min(machCapMps, x.maxSpeedMps)
    const info = { ...nominal, densityRangeKgM3: [thin, dense], machCapMps, stallMps, minimumMps }
    if (minimumMps > ceiling)
      return { ...info, ...fail('The stall margin exceeds the speed or Mach limit.') }
    if (floor > ceiling)
      return { ...info, ...fail('Headwind leaves less than 0.1 m/s of forward ground speed.') }

    // For any true airspeed the maximum of a*rho*v^3+b/(rho*v) is at a density endpoint.
    const a = (x.areaM2 * x.cd0) / (2 * x.efficiency)
    const b = (2 * weight ** 2) / (Math.PI * x.oswald * x.spanM ** 2 * x.efficiency)
    const A = a * thin,
      B = b / thin,
      C = a * dense,
      D = b / dense
    const split = (b / (a * thin * dense)) ** 0.25
    const power = (v) => x.auxW + Math.max(A * v ** 3 + B / v, C * v ** 3 + D / v)
    const slope = (v) => (v < split ? 3 * A * v ** 2 - B / v ** 2 : 3 * C * v ** 2 - D / v ** 2)
    const peakTimeSpeed = Math.min((B / (3 * A)) ** 0.25, Math.max(split, (D / (3 * C)) ** 0.25))
    const slow = Math.max(floor, Math.min(ceiling, peakTimeSpeed))
    const enough = (v) => power(v) <= x.availableW
    if (!enough(slow))
      return {
        ...info,
        minimumPowerW: power(slow),
        ...fail('Available electrical power is below the minimum required for this envelope.'),
      }
    // Each branch is monotone between the minimizer and an airspeed boundary.
    function inward(edge) {
      if (enough(edge)) return edge
      let keep = slow
      for (let i = 0; i < 64; i++) {
        const mid = (keep + edge) / 2
        if (mid === keep || mid === edge) break
        if (enough(mid)) keep = mid
        else edge = mid
      }
      return keep
    }
    function point(speedMps) {
      const v = speedMps
      const powerW = power(v)
      const groundMps = v - w
      const whPerKm = powerW / (3.6 * groundMps)
      return {
        ok: true,
        speedMps,
        groundMps,
        powerW,
        whPerKm,
        rangeKm: x.usableWh / whPerKm,
        enduranceMin: (60 * x.usableWh) / powerW,
        dragN: Math.max(A * v ** 2 + B / v ** 2, C * v ** 2 + D / v ** 2) * x.efficiency,
        cl: (2 * weight) / (thin * x.areaM2 * v ** 2),
      }
    }
    return {
      ok: true,
      info,
      slow,
      low: inward(floor),
      high: inward(ceiling),
      point,
      rangeSlope: (v) => (v - w) * slope(v) - power(v),
    }
  }

  function robust(x, ranges) {
    const m = prepare(x, ranges)
    if (!m.ok) return m
    const { info, slow, low, high, point, rangeSlope } = m
    // The derivative numerator for energy per distance increases, including at the density switch.
    let left = slow,
      right = high
    if (rangeSlope(left) >= 0) right = left
    else if (rangeSlope(right) <= 0) left = right
    else
      for (let i = 0; i < 64; i++) {
        const mid = (left + right) / 2
        if (mid === left || mid === right) break
        if (rangeSlope(mid) < 0) left = mid
        else right = mid
      }
    const curve = Array.from({ length: 65 }, (_, i) =>
      point(i === 64 ? high : Math.min(high, low + (high - low) * (i / 64)))
    )
    const range = point(right)
    // Refuse numerical ambiguity at tangency to the power limit.
    if (range.powerW > x.availableW || curve.some((p) => p.powerW > x.availableW))
      return { ...info, ...fail('Power margin is too small to resolve. Check the power limit.') }
    return {
      ok: true,
      reason: '',
      ...info,
      lowMps: low,
      highMps: high,
      range,
      endurance: point(slow),
      curve,
    }
  }

  function at(x, speedMps, ranges = {}) {
    const m = prepare(x, ranges)
    if (!m.ok) return m
    if (!Number.isFinite(speedMps) || speedMps < m.low || speedMps > m.high)
      return fail('Choose true airspeed inside the feasible interval.')
    const p = m.point(speedMps)
    return p.powerW <= x.availableW ? p : fail('Power limit exceeded.')
  }
  const api = Object.freeze({ analyze: (x) => robust(x, {}), robust, at })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  if (typeof window !== 'undefined') window.FlightPower = api
})()
