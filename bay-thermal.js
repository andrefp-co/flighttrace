'use strict'
// Steady temperature of the air inside an equipment bay. Lumped estimate only.
// The bay air is one well-mixed node. Heat leaves with vent air and through the walls.
// See docs/REVIEW-CHECKS.md for the equations, the limits and the worked checks.
;(() => {
  const gasConstant = 287.05
  const cp = 1005
  const bounds = {
    powerW: [0, 1e5],
    ambientC: [-90, 85],
    pressurePa: [1000, 110000],
    flowM3s: [0, 100],
    wallAreaM2: [0, 1000],
    wallThicknessM: [1e-5, 1],
    wallConductivityWmK: [1e-3, 500],
    insideH: [0.1, 1000],
    outsideH: [0.1, 10000],
    airspeedMps: [0.1, 150],
    lengthM: [1e-3, 100],
    solarWm2: [0, 1500],
    absorptivity: [0, 1],
    sunlitAreaM2: [0, 1000],
  }
  const fail = (reason) => ({ ok: false, reason })
  // Dry air by Sutherland's law. Valid for roughly 170 K to 1900 K.
  function air(temperatureK, pressurePa) {
    const viscosity = (1.716e-5 * (temperatureK / 273.15) ** 1.5 * 383.55) / (temperatureK + 110.4)
    const conductivity = (0.0241 * (temperatureK / 273.15) ** 1.5 * 467.15) / (temperatureK + 194)
    return {
      density: pressurePa / (gasConstant * temperatureK),
      viscosity,
      conductivity,
      prandtl: (cp * viscosity) / conductivity,
    }
  }
  // Average film coefficient of a flat plate in parallel flow. Laminar below Re 5e5,
  // mixed laminar and turbulent above it.
  function plate(airspeedMps, lengthM, temperatureK, pressurePa) {
    const a = air(temperatureK, pressurePa)
    const reynolds = (a.density * airspeedMps * lengthM) / a.viscosity
    if (reynolds > 1e8) return null
    const nusselt =
      reynolds <= 5e5
        ? 0.664 * Math.sqrt(reynolds) * Math.cbrt(a.prandtl)
        : (0.037 * reynolds ** 0.8 - 871) * Math.cbrt(a.prandtl)
    return { h: (nusselt * a.conductivity) / lengthM, reynolds }
  }
  function estimate(x) {
    if (!x || typeof x !== 'object') return fail('Expected an object of inputs.')
    const v = {
      pressurePa: 101325,
      flowM3s: 0,
      wallAreaM2: 0,
      insideH: 5,
      solarWm2: 0,
      absorptivity: 0.9,
      sunlitAreaM2: 0,
      ...x,
    }
    for (const [key, [lo, hi]] of Object.entries(bounds)) {
      if (v[key] === undefined) continue
      if (!Number.isFinite(v[key]) || v[key] < lo || v[key] > hi)
        return fail(key + ' must be between ' + lo + ' and ' + hi + '.')
    }
    if (v.powerW === undefined || v.ambientC === undefined)
      return fail('powerW and ambientC are required.')
    const ambientK = v.ambientC + 273.15
    const notes = []
    const outside = air(ambientK, v.pressurePa)
    const vent = outside.density * cp * v.flowM3s
    let wall = 0,
      outsideH = null,
      reynolds = null,
      solarW = 0
    if (v.wallAreaM2 > 0) {
      if (v.wallThicknessM === undefined || v.wallConductivityWmK === undefined)
        return fail('A wall path needs wallThicknessM and wallConductivityWmK.')
      if (v.outsideH !== undefined) outsideH = v.outsideH
      else if (v.airspeedMps !== undefined && v.lengthM !== undefined) {
        const film = plate(v.airspeedMps, v.lengthM, ambientK, v.pressurePa)
        if (!film) return fail('Reynolds number is outside the flat plate correlation.')
        outsideH = film.h
        reynolds = film.reynolds
        notes.push(
          'Outside film from a flat plate in parallel flow. Curved or separated skin differs.'
        )
      } else return fail('A wall path needs outsideH, or airspeedMps with lengthM.')
      const resistance = 1 / v.insideH + v.wallThicknessM / v.wallConductivityWmK + 1 / outsideH
      const u = 1 / resistance
      wall = u * v.wallAreaM2
      if (v.solarWm2 > 0 && v.sunlitAreaM2 > 0) {
        if (v.sunlitAreaM2 > v.wallAreaM2) return fail('sunlitAreaM2 cannot exceed wallAreaM2.')
        // Sol-air temperature on the sunlit skin raises the heat that flows inward.
        solarW = (u * v.sunlitAreaM2 * v.absorptivity * v.solarWm2) / outsideH
      }
    }
    const conductance = vent + wall
    if (!(conductance > 0)) return fail('No heat path. Give a vent flow or a wall area.')
    const riseK = (v.powerW + solarW) / conductance
    const airC = v.ambientC + riseK
    if (riseK > 150) notes.push('Rise above 150 K. Properties at ambient no longer apply.')
    notes.push('Thermal radiation and stored heat are ignored. Local hot spots are not predicted.')
    if (v.flowM3s > 0) notes.push('Vent air is assumed to mix fully before it leaves.')
    const parts = []
    for (const part of v.parts || []) {
      if (
        !part ||
        !Number.isFinite(part.powerW) ||
        part.powerW < 0 ||
        !Number.isFinite(part.thetaCA) ||
        part.thetaCA < 0
      )
        return fail('Each part needs powerW and thetaCA in K/W, both zero or more.')
      parts.push({
        name: String(part.name ?? parts.length + 1),
        caseC: airC + part.powerW * part.thetaCA,
      })
    }
    const out = {
      ok: true,
      airC,
      riseK,
      ventWK: vent,
      wallWK: wall,
      solarW,
      densityKgM3: outside.density,
      outsideH,
      reynolds,
      parts,
      notes,
    }
    if (Number.isFinite(v.limitC)) {
      const hottest = Math.max(airC, ...parts.map((p) => p.caseC))
      out.marginK = v.limitC - hottest
      out.within = out.marginK >= 0
    }
    return out
  }
  const api = Object.freeze({ estimate, air, plate })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  if (typeof window !== 'undefined') window.BayThermal = api
})()
