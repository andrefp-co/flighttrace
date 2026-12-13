'use strict'
// Shared by the browser, the capture scope and the command-line adapter.
const Inspector = (() => {
  function median(values) {
    const a = [...values].sort((a, b) => a - b)
    const i = a.length >> 1
    return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2
  }

  function profile(values, floor) {
    const center = median(values)
    const mad = median(values.map((x) => Math.abs(x - center)))
    return { center, scale: Math.max(1.4826 * mad, floor, Math.abs(center) * 1e-8, 1e-9) }
  }

  // Keep a bounded time series, sampling at most 31 values per bin.
  // A break always resets the moving baseline, even inside a bin.
  function bins(s, start, end, width) {
    const out = []
    let segment = 0
    for (let i = 0; i < s.t.length && s.t[i] <= end; ) {
      if (s.t[i] < start) {
        i++
        continue
      }
      if (i && s.t[i] - s.t[i - 1] > s.gap) segment++
      const bucket = Math.floor((s.t[i] - start) / width)
      let j = i + 1
      while (
        j < s.t.length &&
        s.t[j] <= end &&
        s.t[j] - s.t[j - 1] <= s.gap &&
        Math.floor((s.t[j] - start) / width) === bucket
      )
        j++
      const n = Math.min(31, j - i),
        points = []
      for (let k = 0; k < n; k++) points.push(i + Math.floor((k * (j - i)) / n))
      points.sort((a, b) => s.v[a] - s.v[b])
      const mid = points[n >> 1]
      out.push({ t: s.t[mid], v: s.v[mid], a: s.t[i], b: s.t[j - 1], segment })
      if (out.length > 25000) throw Error('Too many breaks. Select a shorter interval.')
      i = j
    }
    return out
  }

  function scan(
    s,
    { start = s.t[0], end = s.t.at(-1), threshold = 5, floor = 0, baseline = null } = {}
  ) {
    if (
      !(end >= start && threshold > 0 && floor >= 0) ||
      ![start, end, threshold, floor].every(Number.isFinite)
    )
      throw Error('Invalid scan settings.')
    const width = Math.max(0.25, (end - start) / 12000)
    const series = bins(s, start, end, width)
    const history = [],
      episodes = []
    let active,
      previous,
      evaluated = 0
    for (const point of series) {
      if (previous !== point.segment) {
        history.length = 0
        active = null
        previous = point.segment
      }
      if (baseline || history.length >= 12) {
        const { center, scale } = baseline || profile(history, floor)
        const score = (point.v - center) / scale
        evaluated++
        if (Math.abs(score) >= threshold) {
          const direction = score < 0 ? 'low' : 'high'
          if (!active || active.direction !== direction) {
            active = { start: point.a, end: point.b, direction, count: 0, score: 0 }
            episodes.push(active)
          }
          active.count++
          active.end = point.b
          if (Math.abs(score) > active.score) {
            Object.assign(active, {
              score: Math.abs(score),
              time: point.t,
              value: point.v,
              center,
              scale,
            })
          }
        } else active = null
      }
      history.push(point.v)
      if (history.length > 40) history.shift()
    }
    const sustained = episodes.filter((e) => e.count >= 2).sort((a, b) => b.score - a.score)
    return {
      start,
      end,
      width,
      threshold,
      floor,
      baseline,
      evaluated,
      total: sustained.length,
      episodes: sustained.slice(0, 50),
    }
  }

  function learn(s, start, end, floor = 0) {
    const values = bins(s, start, end, Math.max(0.25, (end - start) / 12000)).map((p) => p.v)
    if (values.length < 12)
      throw Error('Select at least 12 populated time bins (usually 3 seconds or more).')
    return { ...profile(values, floor), start, end, bins: values.length }
  }
  return { scan, learn }
})()
if (typeof module !== 'undefined') module.exports = Inspector
