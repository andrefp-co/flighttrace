'use strict'
// Causal online change detector for four slow flight channels. Research screening aid only.
//
// At sample i the detector has seen samples 0..i and nothing else. It takes time and signal
// arrays only: no labels, no file names, no clip duration, no clip end. It raises at most one
// alarm per recording, at the first threshold crossing after a warm-up, and then stops.
//
// Streams, each standardised against a trailing window that excludes the current sample
// (median and 1.4826 times the median absolute deviation, with a fixed physical floor):
//   throttle  throttle rate, 1/s
//   energy    specific energy rate, climb + (V / g) dV/dt in m/s, minus a least-squares fit on
//             throttle over the same trailing window. V is airspeed when it reads above 1 m/s
//             on both samples, otherwise groundspeed.
//   climb     climb rate, m/s
// A two-sided CUSUM with allowance k runs on each standardised stream. The alarm time is the
// first sample at which any enabled stream reaches h.
//
// Tuned on the development part of the ALFA split only. See tools/onset-eval.cjs and
// docs/BENCHMARKS.md for what was measured. No detection capability is implied elsewhere.
const Onset = (() => {
  const G = 9.80665
  const FLOOR = { throttle: 0.02, energy: 0.3, climb: 0.3 }
  const STREAMS = ['throttle', 'energy', 'climb']
  const defaults = {
    streams: ['throttle'],
    window: 40, // trailing baseline, seconds
    warmup: 10, // baseline seconds required before the detector is armed
    k: 1.5, // CUSUM allowance, robust standard deviations
    h: 12, // CUSUM threshold
    gap: 1.5, // a longer sampling gap resets all state, seconds
  }
  const grid = []
  for (const streams of [['throttle'], ['throttle', 'energy'], ['throttle', 'energy', 'climb']])
    for (const window of [20, 40])
      for (const k of [1.5, 3])
        for (const h of [6, 9, 12, 16, 24]) grid.push({ ...defaults, streams, window, k, h })

  function median(values) {
    const a = values.slice().sort((x, y) => x - y),
      m = a.length >> 1
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2
  }

  // Streaming state. push() must be called in time order, one sample at a time.
  function create(options = {}) {
    const p = { ...defaults, ...options }
    if (!(p.window > 0 && p.warmup > 0 && p.warmup <= p.window && p.k >= 0 && p.h > 0 && p.gap > 0))
      throw Error('Invalid detector settings.')
    if (!p.streams.length || !p.streams.every((s) => STREAMS.includes(s)))
      throw Error('Unknown stream.')
    let history, previous, sums, alarm
    function reset() {
      history = [] // { t, throttle, energy, climb, level }
      previous = null
      sums = Object.fromEntries(p.streams.map((s) => [s, [0, 0]]))
    }
    reset()
    alarm = null
    function push(t, airspeed, groundspeed, throttle, climb) {
      if (alarm) return { armed: false, alarm }
      if (![t, airspeed, groundspeed, throttle, climb].every(Number.isFinite))
        return { armed: false, alarm: null }
      const dt = previous ? t - previous.t : null
      if (previous && !(dt > 0 && dt <= p.gap)) reset()
      const now = { t, airspeed, groundspeed, level: throttle }
      if (!previous) {
        previous = now
        return { armed: false, alarm: null }
      }
      const live = airspeed > 1 && previous.airspeed > 1
      const v = live ? airspeed : groundspeed,
        v0 = live ? previous.airspeed : previous.groundspeed
      const sample = {
        t,
        level: throttle,
        throttle: (throttle - previous.level) / dt,
        power: climb + ((v / G) * (v - v0)) / dt,
        climb,
      }
      previous = now
      while (history.length && history[0].t < t - p.window) history.shift()
      const armed = history.length >= 12 && t - history[0].t >= p.warmup
      let fired = null
      // Fit specific energy rate on throttle over the trailing window only.
      let a = 0,
        b = 0
      if (history.length) {
        let mx = 0,
          my = 0,
          sxx = 0,
          sxy = 0
        for (const q of history) {
          mx += q.level / history.length
          my += q.power / history.length
        }
        for (const q of history) {
          sxx += (q.level - mx) ** 2
          sxy += (q.level - mx) * (q.power - my)
        }
        b = sxx > 1e-6 ? sxy / sxx : 0
        a = my - b * mx
      }
      sample.energy = sample.power - (a + b * sample.level)
      if (armed) {
        for (const s of p.streams) {
          const base = history.map((q) => (s === 'energy' ? q.power - (a + b * q.level) : q[s]))
          const center = median(base)
          const scale = Math.max(1.4826 * median(base.map((x) => Math.abs(x - center))), FLOOR[s])
          const z = (sample[s] - center) / scale
          const c = sums[s]
          c[0] = Math.max(0, c[0] + z - p.k)
          c[1] = Math.max(0, c[1] - z - p.k)
          const score = Math.max(c[0], c[1])
          if (score >= p.h && (!fired || score > fired.score))
            fired = { t, stream: s, direction: c[0] >= c[1] ? 'high' : 'low', score }
        }
      }
      history.push(sample)
      if (fired) alarm = fired
      return { armed, alarm }
    }
    return { push }
  }

  // detect(t, { airspeed, groundspeed, throttle, climb }, options)
  // Returns the single alarm time or null, and the sample times at which it was armed.
  function detect(t, channels, options) {
    const { airspeed, groundspeed, throttle, climb } = channels
    for (const v of [airspeed, groundspeed, throttle, climb])
      if (!v || v.length !== t.length) throw Error('Channels must match the time array.')
    const state = create(options)
    const evaluated = []
    let found = null
    for (let i = 0; i < t.length && !found; i++) {
      const r = state.push(t[i], airspeed[i], groundspeed[i], throttle[i], climb[i])
      if (r.armed) evaluated.push(t[i])
      found = r.alarm
    }
    return {
      alarm: found ? found.t : null,
      stream: found ? found.stream : null,
      direction: found ? found.direction : null,
      score: found ? found.score : null,
      evaluated,
    }
  }
  return { detect, create, defaults, grid, STREAMS }
})()
if (typeof module !== 'undefined') module.exports = Onset
