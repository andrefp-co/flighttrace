'use strict'
// Simulation clock only. No device transport or hardware output.
const FlightComputer = (() => {
  const aero = typeof module === 'undefined' ? Aero : require('./dynamics')
  const hz = 50,
    max = hz * 600
  const headers = [
    'time_s',
    'altitude_m',
    'target_altitude_m',
    'airspeed_mps',
    'target_airspeed_mps',
    'roll_deg',
    'target_bank_deg',
    'climb_m_s',
    'load_g',
    'throttle',
    'heading_deg',
    'pitch_deg',
    'stall',
  ]
  function create(source) {
    const model = Object.fromEntries(
      Object.keys(aero.defaults).map((k) => [k, source[k] ?? aero.defaults[k]])
    )
    if (source.geometry) model.geometry = structuredClone(source.geometry)
    let state = aero.start(model),
      ticks = 0,
      stop = ''
    const target = { altitude: state.h, speed: state.v, bank: 0 }
    const ranges = {
      altitude: [Math.max(0, state.h - 500), state.h + 500],
      speed: [25, 95],
      bank: [-45, 45],
    }
    const log = [],
      events = []
    function sample() {
      const s = state,
        a = aero.loads(model, s)
      const row = [
        ticks / hz,
        s.h,
        target.altitude,
        s.v,
        target.speed,
        s.bank,
        target.bank,
        a.climb,
        a.n,
        s.throttle,
        (((s.psi / aero.rad) % 360) + 360) % 360,
        s.alpha + s.gamma / aero.rad,
        +a.stall,
      ]
      if (!row.every(Number.isFinite)) throw Error('Invalid simulated state')
      log.push(row)
    }
    function set(name, value) {
      if (!Object.hasOwn(ranges, name)) throw Error('Choose altitude, speed or bank.')
      const [min, upper] = ranges[name]
      if (!Number.isFinite(value) || value < min || value > upper)
        throw Error(name + ' range ' + min + ' to ' + upper)
      if (events.length >= 2000) throw Error('Command history full. Reset before changing targets.')
      target[name] = value
      events.push({ tick: ticks, name, value })
      log.pop()
      sample()
    }
    function advance(count) {
      if (!Number.isInteger(count) || count < 1 || count > max)
        throw Error('Use 1 to ' + max + ' ticks.')
      for (let i = 0; i < count && !stop; i++) {
        const s = state,
          trim = aero.trim(model, s.h, s.v, s.bank)
        const desired = aero.clamp((target.altitude - s.h) * 0.08, -3, 3)
        const climb = s.v * Math.sin(s.gamma)
        const command = {
          bank: target.bank,
          alpha: aero.clamp(trim.alpha + 0.49 * (desired - climb), -6, 17),
          throttle: aero.clamp(trim.throttle + 0.08 * (target.speed - s.v) + 0.11 * desired, 0, 1),
        }
        const next = aero.step(model, s, command)
        if (!Object.values(next).every(Number.isFinite)) {
          stop = 'Non-finite state'
          break
        }
        state = next
        ticks++
        sample()
        stop = aero.stop(state, 0) || (ticks === max ? '600 s recording limit' : '')
      }
    }
    sample()
    return {
      model,
      events,
      log,
      advance,
      set,
      ranges,
      status: () => ({
        ticks,
        stop,
        target: { ...target },
        last: log.at(-1),
        mass: model.mass,
        area: aero.design(model).area,
      }),
    }
  }
  function csv(log) {
    return [headers.join(','), ...log.map((r) => r.map((x) => +x.toFixed(6)).join(','))].join('\n')
  }
  function pack(sim) {
    return { version: 'FT-SIM-1', model: sim.model, events: sim.events, ticks: sim.status().ticks }
  }
  function restore(file) {
    if (
      file?.version !== 'FT-SIM-1' ||
      !Array.isArray(file.events) ||
      file.events.length > 2000 ||
      !Number.isInteger(file.ticks) ||
      file.ticks < 0 ||
      file.ticks > max
    )
      throw Error('Invalid simulation recording')
    aero.check(file.model)
    const g = file.model.geometry
    if (g && !['area', 'span', 'k', 'cd0', 'max'].every((k) => Number.isFinite(g[k]) && g[k] > 0))
      throw Error('Invalid geometry')
    const sim = create(file.model)
    const to = (tick) => {
      const delta = tick - sim.status().ticks
      if (!Number.isInteger(tick) || delta < 0 || tick > file.ticks)
        throw Error('Invalid event time')
      if (delta) sim.advance(delta)
      if (sim.status().ticks !== tick) throw Error('Recording exceeds model limits')
    }
    for (const e of file.events) {
      to(e.tick)
      sim.set(e.name, e.value)
    }
    to(file.ticks)
    return sim
  }
  return { create, csv, headers, hz, max, pack, restore }
})()
if (typeof module !== 'undefined') module.exports = FlightComputer
