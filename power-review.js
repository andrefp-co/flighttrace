'use strict'
// Standalone decision model. Neither feedback nor generated prose enters the numerical record.
;(() => {
  const P =
    typeof module === 'object' && module.exports
      ? require('./flight-power.js')
      : globalThis.FlightPower
  const sample = Object.freeze({
    massKg: 2,
    areaM2: 0.45,
    spanM: 1.8,
    clMax: 1.3,
    cd0: 0.04,
    oswald: 0.8,
    efficiency: 0.7,
    auxW: 8,
    availableW: 300,
    usableWh: 90,
    altitudeM: 0,
    deltaC: 0,
    headwindMps: 2,
    stallMargin: 1.3,
    maxSpeedMps: 30,
  })
  const keys = Object.keys(sample)
  const weather = (x, stress) =>
    stress
      ? {
          altitudeM: [Math.max(0, x.altitudeM - 300), Math.min(11000, x.altitudeM + 300)],
          deltaC: [Math.max(-60, x.deltaC - 10), Math.min(60, x.deltaC + 10)],
          headwindMps: [Math.max(-200, x.headwindMps - 3), Math.min(200, x.headwindMps + 3)],
        }
      : {}
  function create() {
    let last = null
    const cache = new Map()
    const counters = { solves: 0, hits: 0, scaled: 0 }
    function solve(x, stress = false) {
      if (typeof stress !== 'boolean' || !x || !keys.every((k) => Number.isFinite(x[k])))
        return { ok: false, reason: 'Complete each numeric field.' }
      const input = Object.fromEntries(keys.map((k) => [k, x[k]]))
      const energy = input.usableWh
      if (energy < 0.001 || energy > 1e10)
        return { ok: false, reason: 'Enter a positive, supported energy budget.' }
      // Only duration and distance depend on usable Wh at constant aircraft mass.
      const key = JSON.stringify([
        stress,
        keys.filter((k) => k !== 'usableWh').map((k) => input[k]),
      ])
      let base = cache.get(key)
      if (!base) {
        counters.solves++
        const result = P.robust(input, weather(input, stress))
        if (!result.ok) return result
        base = Object.freeze({
          ...result,
          curve: Object.freeze(
            result.curve.map((p) => Object.freeze({ speedMps: p.speedMps, whPerKm: p.whPerKm }))
          ),
          densityRangeKgM3: Object.freeze([...result.densityRangeKgM3]),
          range: Object.freeze(result.range),
          endurance: Object.freeze(result.endurance),
        })
        if (cache.size >= 8) cache.delete(cache.keys().next().value)
        cache.set(key, base)
      } else counters.hits++
      if (last && last.key === key && last.energy === energy) return last.output
      function update(p) {
        return Object.freeze({
          ...p,
          rangeKm: energy / p.whPerKm,
          enduranceMin: (60 * energy) / p.powerW,
        })
      }
      if (last && last.key === key && last.energy !== energy) counters.scaled++
      const output = Object.freeze({
        ...base,
        range: update(base.range),
        endurance: update(base.endurance),
      })
      last = { key, energy, output }
      return output
    }
    return { solve, stats: () => ({ ...counters }) }
  }
  function record(x, stress) {
    const r = create().solve(x, stress)
    if (!r.ok) throw Error(r.reason)
    const result = {}
    for (const k of ['lowMps', 'highMps', 'stallMps', 'range', 'endurance']) result[k] = r[k]
    return {
      schema: 'flighttrace.power/1',
      inputs: Object.fromEntries(keys.map((k) => [k, x[k]])),
      stress,
      weather: weather(x, stress),
      result,
    }
  }
  function match(a, b) {
    if (typeof a === 'number')
      return Number.isFinite(b) && Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a))
    if (!a || typeof a !== 'object') return a === b
    return (
      b &&
      typeof b === 'object' &&
      !Array.isArray(b) &&
      Object.keys(a).length === Object.keys(b).length &&
      Object.keys(a).every((k) => Object.hasOwn(b, k) && match(a[k], b[k]))
    )
  }
  function review(x, stress, raw) {
    if (typeof raw !== 'string' || raw.length > 8192)
      throw Error('Use the original small JSON file.')
    const actual = JSON.parse(raw),
      expected = record(x, stress)
    if (
      JSON.stringify(actual) !== raw ||
      !actual ||
      actual.schema !== expected.schema ||
      Object.keys(actual).length !== 5 ||
      actual.stress !== stress ||
      JSON.stringify(actual.inputs) !== JSON.stringify(expected.inputs) ||
      JSON.stringify(actual.weather) !== JSON.stringify(expected.weather)
    )
      throw Error('Inputs, scenario or format differ. Match the local design first.')
    if (!match(expected.result, actual.result))
      throw Error('The output differs from a fresh calculation.')
    return true
  }
  const api = Object.freeze({ create, record, review, sample, weather })
  if (typeof module === 'object' && module.exports) module.exports = api
  else globalThis.PowerReview = api
})()
