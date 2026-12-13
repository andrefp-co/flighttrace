'use strict'
// Pure interval operations. Both bounds are inclusive, even for duplicate times.
const Review = (() => {
  function lower(times, t, right = false) {
    let lo = 0,
      hi = times.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (times[mid] < t || (right && times[mid] === t)) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  function nearest(times, t) {
    const i = lower(times, t)
    if (!i) return 0
    return i === times.length || t - times[i - 1] < times[i] - t ? i - 1 : i
  }

  function reading(s, t, start = -Infinity, end = Infinity) {
    const lo = lower(s.t, start),
      hi = lower(s.t, end, true)
    if (hi <= lo) return null
    const i = Math.max(lo, Math.min(hi - 1, nearest(s.t, t)))
    if (Math.abs(s.t[i] - t) > s.gap) return null
    // Never present an interpolated value inside a break in the trace.
    const j = lower(s.t, t)
    if (j && j < s.t.length && s.t[j] !== t && s.t[j] - s.t[j - 1] > s.gap) return null
    return { v: s.v[i], t: s.t[i] }
  }

  function measure(s, start, end) {
    const lo = lower(s.t, start),
      hi = lower(s.t, end, true)
    let min = Infinity,
      max = -Infinity,
      sum = 0,
      peak,
      trough
    let gaps = 0,
      longestGap = 0,
      gapStart
    let mean = 0,
      m2 = 0,
      squares = 0,
      duplicates = 0,
      covered = 0
    for (let i = lo; i < hi; i++) {
      const v = s.v[i]
      if (v > max) {
        max = v
        peak = s.t[i]
      }
      if (v < min) {
        min = v
        trough = s.t[i]
      }
      sum += v
      const d = v - mean
      mean += d / (i - lo + 1)
      m2 += d * (v - mean)
      squares += v * v
      if (i === lo) continue
      const dt = s.t[i] - s.t[i - 1]
      if (dt === 0) duplicates++
      if (dt <= s.gap) covered += dt
      if (dt > s.gap) {
        gaps++
        if (dt > longestGap) {
          longestGap = dt
          gapStart = s.t[i - 1]
        }
      }
    }
    const count = hi - lo
    return {
      lo,
      hi,
      count,
      min: count ? min : null,
      max: count ? max : null,
      mean: count ? sum / count : null,
      peak,
      trough,
      gaps,
      longestGap,
      gapStart,
      rms: count ? Math.sqrt(squares / count) : null,
      sigma: count ? Math.sqrt(Math.max(0, m2 / count)) : null,
      rateHz:
        count > 1 && s.t[hi - 1] > s.t[lo]
          ? (count - 1 - duplicates) / (s.t[hi - 1] - s.t[lo])
          : null,
      duplicates,
      coveredSeconds: covered,
    }
  }

  // Integrate only complete, contiguous pairs of current readings.
  function charge(s, stats) {
    let ampSeconds = 0,
      seconds = 0
    for (let i = stats.lo + 1; i < stats.hi; i++) {
      const dt = s.t[i] - s.t[i - 1]
      if (dt > s.gap) continue
      ampSeconds += (dt * (s.v[i - 1] + s.v[i])) / 2
      seconds += dt
    }
    return seconds ? { mAh: ampSeconds / 3.6, seconds } : null
  }

  function track(path, start, end, gap) {
    let meters = 0,
      segments = 0
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      if (b.t > end) break
      if (a.t < start || b.t <= a.t || b.t - a.t > gap) continue
      meters += Math.hypot(b.e - a.e, b.n - a.n)
      segments++
    }
    return segments ? meters : null
  }

  return { lower, nearest, reading, measure, charge, track }
})()
if (typeof module !== 'undefined') module.exports = Review
