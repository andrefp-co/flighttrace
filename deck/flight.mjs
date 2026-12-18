const ft = 0.3048,
  rad = Math.PI / 180
export const dt = 1 / 120
export function runway([a, b, width], reverse = false) {
  if (reverse) [a, b] = [b, a]
  const north = (b[1] - a[1]) * 111195,
    east = (b[2] - a[2]) * 111195 * Math.cos(a[1] * rad)
  const heading = (Math.atan2(east, north) / rad + 360) % 360
  return { heading, length: Math.hypot(north, east), width, start: a, end: b }
}
export function approach(strip, elevation, jet) {
  const { heading, start } = strip,
    d = jet ? 12000 : 5500
  return {
    lat: start[1] - (d * Math.cos(heading * rad)) / 111195,
    lon: start[2] - (d * Math.sin(heading * rad)) / (111195 * Math.cos(start[1] * rad)),
    heading,
    alt: elevation + (jet ? 1200 : 500),
    elevation,
  }
}
export function configure(f, model, files, origin, air = { wind: 0, from: 0, offset: 0 }) {
  if (
    ![air.wind, air.from, air.offset].every(Number.isFinite) ||
    air.wind < 0 ||
    air.wind > 15 ||
    air.from < 0 ||
    air.from > 360 ||
    Math.abs(air.offset) > 30
  )
    throw Error('Invalid atmosphere inputs')
  const jet = model === '787-8'
  for (const [name, data] of Object.entries(files)) f.writeDataFile(name, data)
  f.setDt(dt)
  if (!f.loadModel(model)) throw Error('Aircraft model failed to load')
  const set = (k, v) => f.setPropertyValue(k, v),
    get = (k) => f.getPropertyValue(k)
  for (const [k, v] of Object.entries({
    'atmosphere/delta-T': air.offset * 1.8,
    'ic/lat-geod-deg': origin.lat,
    'ic/long-gc-deg': origin.lon,
    'ic/terrain-elevation-ft': origin.elevation / ft,
    'ic/h-sl-ft': origin.alt / ft,
    'ic/psi-true-deg': origin.heading,
    'ic/vc-kts': jet ? 205 : 100,
    'ic/gamma-deg': 0,
    'propulsion/set-running': -1,
    'gear/gear-cmd-norm': jet ? 0 : 1,
    'gear/gear-pos-norm': jet ? 0 : 1,
  }))
    set(k, v)
  if (!f.runIc()) throw Error('Initial conditions rejected')
  set('propulsion/set-running', -1)
  // At high fields the bundled piston model can fail to find a steady
  // state at full rich. Set a simulation-only initial mixture before trim.
  if (!jet && origin.alt >= 2150) set('fcs/mixture-cmd-norm', 0.75)
  try {
    f.doTrim(1)
  } catch {
    throw Error('Unable to trim this airframe. Try cooler air or a lower field.')
  }
  const base = {
    aileron: get('fcs/aileron-cmd-norm'),
    rudder: get('fcs/rudder-cmd-norm'),
    power: get('fcs/throttle-cmd-norm'),
  }
  let time = 0
  const sample = () => {
    const s = {
      time,
      windN: get('atmosphere/wind-north-fps') * ft,
      windE: get('atmosphere/wind-east-fps') * ft,
      oat: get('atmosphere/T-R') / 1.8 - 273.15,
      lat: get('position/lat-geod-deg'),
      lon: get('position/long-gc-deg'),
      alt: get('position/h-sl-ft') * ft,
      heading: get('attitude/psi-deg'),
      pitch: get('attitude/theta-deg'),
      bank: get('attitude/phi-deg'),
      speed: get('velocities/vtrue-fps') * ft,
      ias: get('velocities/vc-kts'),
      ground: get('velocities/vg-fps') * ft,
      climb: -get('velocities/v-down-fps') * ft,
      mach: get('velocities/mach'),
      alpha: get('aero/alpha-deg'),
      load: get('accelerations/Nz'),
      power: get('fcs/throttle-cmd-norm'),
      gear: get('gear/gear-pos-norm'),
      flaps: get('fcs/flap-pos-norm'),
    }
    if (!Object.values(s).every(Number.isFinite))
      throw Error('Integration stopped. Nonfinite JSBSim output.')
    return s
  }
  return {
    base,
    sample,
    step(c) {
      // A smooth five-second transition from calm trim to prevailing wind.
      if (air.wind > 0 && time < 5) {
        const u = Math.min(1, (time + dt) / 5)
        const v = -(air.wind / ft) * u * u * (3 - 2 * u)
        set('atmosphere/wind-north-fps', v * Math.cos(air.from * rad))
        set('atmosphere/wind-east-fps', v * Math.sin(air.from * rad))
      }
      const clamp = (v) => Math.max(-1, Math.min(1, v))
      set('fcs/elevator-cmd-norm', -c.pitch)
      set('fcs/aileron-cmd-norm', clamp(c.roll + base.aileron))
      set('fcs/rudder-cmd-norm', clamp(c.yaw + base.rudder))
      set('fcs/throttle-cmd-norm', c.power)
      if (jet) {
        set('fcs/throttle-cmd-norm[1]', c.power)
        set('gear/gear-cmd-norm', c.gear)
      }
      set('fcs/flap-cmd-norm', c.flaps)
      if (!f.run()) throw Error('JSBSim stopped')
      time += dt
      return sample()
    },
  }
}
