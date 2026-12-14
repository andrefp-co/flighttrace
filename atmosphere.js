'use strict'
// US Standard Atmosphere 1976, lower seven geopotential layers.
const Atmosphere = (() => {
  const rad = Math.PI / 180,
    earth = 6371008.8,
    R = 287.05287,
    g = 9.80665
  const base = [0, 11000, 20000, 32000, 47000, 51000, 71000, 84852]
  const gradient = [-0.0065, 0, 0.001, 0.0028, 0, -0.0028, -0.002]
  function at(altitude, speed = 0, offset = 0) {
    if (
      ![altitude, speed, offset].every(Number.isFinite) ||
      altitude < -500 ||
      altitude > 85999 ||
      speed < 0 ||
      speed > 3500 ||
      Math.abs(offset) > 60
    )
      throw Error('Use -500 to 85999 m, 0 to 3500 m/s and a temperature offset within 60 K.')
    const h = (6356766 * altitude) / (6356766 + altitude)
    let T = 288.15,
      P = 101325
    for (let i = 0; i < gradient.length; i++) {
      const l = gradient[i],
        dz = Math.min(h, base[i + 1]) - base[i]
      P *= l ? Math.pow(T / (T + l * dz), g / (R * l)) : Math.exp((-g * dz) / (R * T))
      T += l * dz
      if (h <= base[i + 1]) break
    }
    // Local perturbation at fixed standard pressure. No weather profile is inferred.
    T += offset
    const rho = P / (R * T),
      sound = Math.sqrt(1.4 * R * T),
      mach = speed / sound
    return {
      temperatureK: T,
      pressurePa: P,
      density: rho,
      sound,
      mach,
      qPa: 0.5 * rho * speed ** 2,
      regime:
        mach < 0.8 ? 'Subsonic' : mach < 1.2 ? 'Transonic' : mach < 5 ? 'Supersonic' : 'Hypersonic',
    }
  }
  const wrap = (x) => ((((x + 180) % 360) + 360) % 360) - 180
  function move(lat, lon, east, north, height) {
    const angle = Math.hypot(east, north) / (earth + height)
    if (!angle) return [lat, lon]
    const heading = Math.atan2(east, north),
      a = lat * rad
    const b = Math.asin(
      Math.max(
        -1,
        Math.min(
          1,
          Math.sin(a) * Math.cos(angle) + Math.cos(a) * Math.sin(angle) * Math.cos(heading)
        )
      )
    )
    const delta = Math.atan2(
      Math.sin(heading) * Math.sin(angle) * Math.cos(a),
      Math.cos(angle) - Math.sin(a) * Math.sin(b)
    )
    return [b / rad, wrap(lon + delta / rad)]
  }
  function observation(p) {
    const wind = p.windSpeed,
      angle = p.windDirection,
      temp = p.temperature,
      elev = p.elevation
    const factor = { 'wmoUnit:km_h-1': 1 / 3.6, 'wmoUnit:m_s-1': 1 }[wind?.unitCode]
    if (
      !factor ||
      temp?.unitCode !== 'wmoUnit:degC' ||
      elev?.unitCode !== 'wmoUnit:m' ||
      ![wind.value, temp.value, elev.value, Date.parse(p.timestamp)].every(Number.isFinite) ||
      wind.value < 0 ||
      wind.value * factor > 100 ||
      (wind.value > 0 &&
        (!Number.isFinite(angle?.value) ||
          angle.value < 0 ||
          angle.value > 360 ||
          angle.unitCode !== 'wmoUnit:degree_(angle)'))
    )
      throw Error('Incomplete weather observation. Manual conditions retained.')
    const offset = temp.value + 273.15 - at(elev.value).temperatureK
    if (Math.abs(offset) > 60) throw Error('Temperature outside model range.')
    return {
      wind: wind.value * factor,
      from: wind.value ? angle.value : 0,
      offset,
      time: p.timestamp,
    }
  }
  function vectors(state, env) {
    const heading = rad * state.heading,
      angle = rad * state.path
    const air = state.speed * Math.cos(angle),
      wind = env.wind + env.gust * Math.sin(state.time * 1.83) * Math.cos(state.time * 0.51)
    const east = air * Math.sin(heading) - wind * Math.sin(env.from * rad),
      north = air * Math.cos(heading) - wind * Math.cos(env.from * rad)
    return {
      east,
      north,
      vertical: state.speed * Math.sin(angle),
      groundSpeed: Math.hypot(east, north),
    }
  }
  function advance(state, env, dt) {
    const { east, north, vertical, groundSpeed } = vectors(state, env)
    const [lat, lon] = move(state.lat, state.lon, east * dt, north * dt, state.alt)
    const alt = state.alt + vertical * dt
    return {
      ...state,
      lat,
      lon,
      alt: Math.min(85999, alt),
      path: alt >= 85999 ? Math.min(0, state.path) : state.path,
      time: state.time + dt,
      distance: state.distance + groundSpeed * dt,
    }
  }
  return { at, move, observation, vectors, advance }
})()
if (typeof module !== 'undefined') module.exports = Atmosphere
