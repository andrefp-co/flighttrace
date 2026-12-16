'use strict'
// Synthetic, time-indexed demonstrations. No trajectory prediction or actuators.
const MissionReplay = (() => {
  const air = typeof module === 'undefined' ? Atmosphere : require('./atmosphere')
  const profiles = {
    drone: [
      [0, 'Lift', 2, 0, 0],
      [8, 'Hover', 18, 0, 0],
      [13, 'Inspection', 18, 0, 0],
      [20, 'Traverse', 21, 6, 0],
      [32, 'Hold', 21, 0, 0],
      [37, 'Descent', 21, 0, 0],
      [48, 'Complete', 2, 0, 0],
    ],
    survey: [
      [0, 'Outbound', 120, 18, 0],
      [16, 'Survey turn', 120, 18, 0],
      [28, 'Return', 120, 18, 180],
      [44, 'Descent', 120, 18, 180],
      [58, 'Complete', 80, 16, 180],
    ],
    rocket: [
      [0, 'Ascent', 0, 0, 0],
      [5, 'Coast', 162, 0, 0],
      [10, 'Apogee', 218, 0, 0],
      [11, 'Recovery', 215, 0, 0],
      [43, 'Complete', 0, 0, 0],
    ],
  }
  function sample(key, time, initial) {
    const seq = profiles[key],
      end = seq.at(-1)[0],
      t = Math.max(0, Math.min(time, end))
    const idx = seq.findLastIndex((a) => a[0] <= t),
      i = Math.min(idx, seq.length - 2),
      a = seq[i],
      b = seq[i + 1],
      dt = b[0] - a[0],
      u = (t - a[0]) / dt
    const f = u * u * (3 - 2 * u),
      slope = (6 * u * (1 - u)) / dt
    const mix = (j) => a[j] + (b[j] - a[j]) * f
    const vz = (b[2] - a[2]) * slope,
      horizontal = mix(3),
      bank =
        (Math.atan((horizontal * (b[4] - a[4]) * slope * Math.PI) / 180 / 9.80665) * 180) / Math.PI
    const path = (Math.atan2(vz, horizontal) * 180) / Math.PI
    return {
      time: t,
      phase: seq[idx][1],
      phaseIndex: idx,
      done: t >= end,
      alt: initial.alt + mix(2) - seq[0][2],
      heading: (initial.heading + mix(4)) % 360,
      bank,
      speed: Math.hypot(vz, horizontal),
      path,
      pitch: key === 'rocket' ? 90 : key === 'drone' ? -horizontal : path,
    }
  }
  function advance(key, current, initial, env, dt) {
    const next = sample(key, current.time + dt, initial)
    const mid = sample(key, (current.time + next.time) / 2, initial)
    const moved = air.advance({ ...current, ...mid }, env, next.time - current.time)
    return { ...moved, ...next }
  }
  return { profiles, sample, advance }
})()
if (typeof module !== 'undefined') module.exports = MissionReplay
