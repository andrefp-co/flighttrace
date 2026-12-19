'use strict'
// Post-test evidence only. Times are relative to the first recorded signal.
const Diagnostics = (() => {
  const median = (x) => {
    const a = Array.from(x).sort((a, b) => a - b),
      m = a.length >> 1
    return a.length ? (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) : null
  }
  function cadence(s) {
    const dt = []
    for (let i = 1; i < s.t.length && dt.length < 4096; i++)
      if (s.t[i] > s.t[i - 1]) dt.push(s.t[i] - s.t[i - 1])
    return median(dt)
  }
  function summary(s) {
    const dt = cadence(s)
    let low = 0,
      high = 0,
      sum = 0,
      gaps = 0,
      missing = 0
    for (let i = 0; i < s.v.length; i++) {
      if (s.v[i] < s.v[low]) low = i
      if (s.v[i] > s.v[high]) high = i
      if (i && dt && s.t[i] - s.t[i - 1] > 5 * dt) {
        gaps++
        missing += s.t[i] - s.t[i - 1]
      }
      sum += s.v[i]
    }
    return {
      samples: s.t.length,
      min: s.v[low],
      min_s: s.t[low],
      max: s.v[high],
      max_s: s.t[high],
      mean: sum / s.t.length,
      hz: dt ? 1 / dt : null,
      gaps,
      excluded_s: missing,
    }
  }
  // One-to-one nearest pairing, never reuse the slower sensor.
  function pairs(a, b, fn) {
    if (!a || !b) return
    const tol = Math.min(0.125, 0.5 * Math.max(cadence(a) || 0, cadence(b) || 0))
    const reverse = b.t.length < a.t.length
    if (reverse) [a, b] = [b, a]
    let j = 0
    for (let i = 0; i < a.t.length && j < b.t.length; i++) {
      const t = a.t[i]
      // Skip surplus equal timestamps strictly before the target. Stop on an
      // exact match to preserve one-to-one pairing when both clocks repeat.
      while (
        j + 1 < b.t.length &&
        (b.t[j + 1] < t || Math.abs(b.t[j + 1] - t) < Math.abs(b.t[j] - t))
      )
        j++
      const skew = Math.abs(b.t[j] - t)
      if (skew > tol + 1e-9) continue
      fn(t, reverse ? b.v[j] : a.v[i], reverse ? a.v[i] : b.v[j], skew)
      j++
    }
  }
  function correlation(a, b) {
    let n = 0,
      u = 0,
      v = 0,
      xx = 0,
      xy = 0,
      yy = 0,
      maxSkew = 0
    pairs(a, b, (t, x, y, s) => {
      n++
      const dx = x - u,
        dy = y - v
      u += dx / n
      v += dy / n
      xx += dx * (x - u)
      yy += dy * (y - v)
      xy += dx * (y - v)
      maxSkew = Math.max(s, maxSkew)
    })
    if (n < 12 || xx <= 0 || yy <= 0) return null
    return { n, r: Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy))), max_skew_s: maxSkew }
  }
  function power(v, a) {
    if (!a || !v) return null
    const gap = 5 * Math.max(cadence(v) || 0, cadence(a) || 0)
    let prev,
      covered = 0,
      joules = 0,
      charge = 0,
      n = 0,
      peak = 0,
      peakTime = a.t[0],
      last = -Infinity
    const steps = []
    // Peak current is a property of the current channel. A slower voltage
    // sensor must not erase a transient or move it to another timestamp.
    for (let i = 0; i < a.v.length; i++) {
      if (Math.abs(a.v[i]) > peak) {
        peak = Math.abs(a.v[i])
        peakTime = a.t[i]
      }
    }
    pairs(v, a, (t, V, I, skew) => {
      n++
      if (prev) {
        const dt = t - prev.t
        if (dt > 0 && dt <= gap) {
          joules += (dt * (I * V + prev.i * prev.v)) / 2
          charge += (dt * (I + prev.i)) / 2
          covered += dt
          const di = I - prev.i
          if (
            Math.abs(di) >= 1 &&
            dt <= 0.5 &&
            t - last >= 0.5 &&
            Math.max(skew, prev.skew) <= 0.2 * dt
          ) {
            steps.push({ t, mohm: (1000 * (prev.v - V)) / di })
            last = t
          }
        }
      }
      prev = { t, i: I, v: V, skew }
    })
    if (!n) return null
    const r = steps.map((d) => d.mohm),
      mid = median(r),
      mad = median(r.map((x) => Math.abs(x - mid)))
    const supported =
      r.length >= 4 &&
      mid > 0 &&
      mad <= 0.5 * mid &&
      r.filter((x) => x > 0).length >= 0.75 * r.length
    return {
      pairs: n,
      covered_s: covered,
      net_Wh: covered ? joules / 3600 : null,
      net_Ah: covered ? charge / 3600 : null,
      mean_W: covered ? joules / covered : null,
      peak_abs_A: peak,
      peak_s: peakTime,
      steps: r.length,
      apparent_mohm: supported ? mid : null,
      mad_mohm: supported ? mad : null,
      step_examples: steps.slice(0, 4),
    }
  }
  // Average Hann-windowed DFTs. Skip irregular or gapped windows.
  function spectrum(s) {
    if (!s || s.v.length < 128) return null
    const dt = cadence(s)
    if (!dt) return null
    const size = s.v.length >= 512 ? 512 : s.v.length >= 256 ? 256 : 128
    const p = new Float64Array(size / 2),
      x = new Float64Array(size)
    const count = Math.min(12, Math.floor((s.v.length - size) / (size / 2)) + 1)
    let used = 0,
      span = 0
    for (let j = 0; j < count; j++) {
      const start = Math.round((j * (s.v.length - size)) / Math.max(1, count - 1))
      let mean = 0,
        ok = true
      for (let i = 0; i < size; i++) {
        if (i && Math.abs(s.t[start + i] - s.t[start + i - 1] - dt) > 0.4 * dt) ok = false
      }
      if (!ok) continue
      const duration = s.t[start + size - 1] - s.t[start]
      if (Math.abs(duration / (size - 1) - dt) > 0.05 * dt) continue
      let j0 = start
      for (let i = 0; i < size; i++) {
        const t = s.t[start] + (duration * i) / (size - 1)
        while (j0 < start + size - 2 && s.t[j0 + 1] < t) j0++
        const f = (t - s.t[j0]) / (s.t[j0 + 1] - s.t[j0])
        x[i] = s.v[j0] + f * (s.v[j0 + 1] - s.v[j0])
        mean += x[i] / size
      }
      used++
      span += duration / (size - 1)
      for (let i = 0; i < size; i++)
        x[i] = (x[i] - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)))
      for (let k = 1; k < p.length; k++) {
        let re = 0,
          im = 0
        const c = Math.cos((2 * Math.PI * k) / size),
          b = Math.sin((2 * Math.PI * k) / size)
        let u = 1,
          v = 0
        for (let i = 0; i < size; i++) {
          re += x[i] * u
          im += x[i] * v
          const next = u * c - v * b
          v = v * c + u * b
          u = next
        }
        p[k] += re * re + im * im
      }
    }
    const max = Math.max(...p)
    if (!used || max < 1e-16) return null
    // Windows are resampled over their measured duration, so scale bins by that interval.
    const step = span / used,
      bin = 1 / (step * size)
    return {
      peak_hz: p.indexOf(max) * bin,
      resolution_hz: bin,
      nyquist_hz: 0.5 / step,
      windows: used,
      relative_power: Array.from(p, (v) => v / max),
    }
  }
  // Robust departures from the preceding 24 populated time bins.
  function departures(key, s) {
    const dt = cadence(s)
    if (!dt || s.v.length < 25) return []
    const step = Math.max(0.25, dt, (s.t.at(-1) - s.t[0]) / 8000)
    const history = [],
      picks = []
    let bin = -1,
      n = 0,
      sum = 0,
      first
    function flush() {
      if (!n) return
      const v = sum / n
      if (history.length === 24) {
        const base = median(history),
          scale = 1.4826 * median(history.map((x) => Math.abs(x - base)))
        const floor = Math.max(1e-6, 0.005 * Math.abs(base), 0.01)
        const score = Math.abs(v - base) / Math.max(floor, scale)
        if (score >= 6)
          picks.push({ channel: key, t: first, bin_s: step, value: v, baseline: base, score })
        history.shift()
      }
      history.push(v)
      n = sum = 0
    }
    for (let i = 0; i < s.v.length; i++) {
      const k = Math.floor((s.t[i] - s.t[0]) / step + 1e-8)
      if (k !== bin) {
        flush()
        if (k > bin + 1) history.length = 0
        bin = k
        first = s.t[i]
      }
      sum += s.v[i]
      n++
    }
    flush()
    return picks.sort((a, b) => b.score - a.score).slice(0, 3)
  }
  function run(log, { minV, maxA } = {}) {
    for (const n of [minV, maxA])
      if (n != null && (!Number.isFinite(n) || n <= 0))
        throw Error('Enter positive limits or leave them blank.')
    const S = log.signals,
      keys = Object.keys(S).filter((k) => S[k].t.length)
    const stats = Object.fromEntries(keys.map((k) => [k, summary(S[k])]))
    const voltage = ['Battery · V', 'Bus · V'].find((k) => S[k]),
      current = 'Current · A'
    const v = S[voltage],
      a = S[current],
      powerResult = power(v, a)
    const focus = [
      ...new Set(
        [
          voltage,
          current,
          'Acceleration · m/s²',
          'Ground speed · m/s',
          'Climb · m/s',
          'Roll · °',
          'Pitch · °',
          ...keys,
        ].filter((k) => S[k])
      ),
    ].slice(0, 10)
    const correlations = []
    for (let i = 0; i < focus.length; i++)
      for (const right of focus.slice(i + 1)) {
        const left = focus[i],
          fit = correlation(S[left], S[right])
        if (fit) correlations.push({ left, right, ...fit })
      }
    correlations.sort((a, b) => Math.abs(b.r) - Math.abs(a.r))
    const peaks = []
    for (const key of keys.filter((k) => /^(IMU |ACC |Acceleration ·)/.test(k))) {
      const spec = spectrum(S[key])
      if (spec) peaks.push({ channel: key, ...spec })
    }
    const anomalies = focus
      .flatMap((k) => departures(k, S[k]))
      .sort((a, b) => b.score - a.score)
      .slice(0, 12)
    const findings = []
    if ((minV != null && !v) || (maxA != null && !a))
      findings.push({
        title: 'Limit unavailable',
        evidence: 'A requested power channel is missing.',
        next: 'Check the source and column names.',
      })
    function check(key, limit, low) {
      if (limit == null || !S[key]) return null
      const s = S[key]
      let first = null,
        count = 0,
        episodes = 0,
        last = -2,
        worst = null,
        worst_s = null
      const gap = 5 * (cadence(s) || 0)
      for (let i = 0; i < s.t.length; i++)
        if (low ? s.v[i] < limit : Math.abs(s.v[i]) > limit) {
          first ??= s.t[i]
          count++
          if (i !== last + 1 || s.t[i] - s.t[last] > gap) episodes++
          last = i
          if (worst == null || (low ? s.v[i] < worst : Math.abs(s.v[i]) > Math.abs(worst))) {
            worst = s.v[i]
            worst_s = s.t[i]
          }
        }
      if (count)
        findings.push({
          t: first,
          title: low ? 'Voltage below selected floor' : 'Current above selected magnitude',
          evidence: count + ' sampled readings crossed ' + limit + (low ? ' V' : ' A'),
          next: 'Check units and compare with an independent power measurement.',
        })
      return { limit, first, count, episodes, worst, worst_s }
    }
    const low = check(voltage, minV, true),
      high = check(current, maxA, false)
    if (powerResult) {
      const p = powerResult
      p.coverage_pct = Math.min(100, (100 * p.covered_s) / log.duration)
      p.unpaired_current = a.t.length - p.pairs
      p.unpaired_voltage = v.t.length - p.pairs
      p.uncovered_s = Math.max(0, log.duration - p.covered_s)
      if (p.uncovered_s > 1e-6 || p.unpaired_current || p.unpaired_voltage) {
        findings.push({
          title: 'Power sampling coverage',
          evidence:
            p.coverage_pct.toFixed(2) +
            '% time coverage. Unpaired readings include ' +
            p.unpaired_current +
            ' current and ' +
            p.unpaired_voltage +
            ' voltage samples.',
          next: 'Energy uses aligned pairs only. Inspect the raw current peak separately.',
        })
      }
    } else if (v && a) {
      findings.push({
        title: 'No aligned power readings',
        evidence: 'The channel timestamps do not overlap within the pairing tolerance.',
        next: 'Check timestamps before comparing energy.',
      })
    }
    const link = correlations.find((c) => c.left === voltage && c.right === current)
    if (link?.r < -0.65)
      findings.push({
        t: stats[voltage].min_s,
        title: 'Possible load-related voltage sag',
        evidence: 'Voltage and current r = ' + link.r.toFixed(3) + ' over ' + link.n + ' pairs.',
        next: 'Compare the power source and load-side voltages. Wiring loss and sensor timing can mimic pack resistance.',
      })
    for (const key of focus.filter((k) => stats[k].gaps).slice(0, 2))
      findings.push({
        title: 'Possible logging interruption',
        evidence: key + ' has ' + stats[key].gaps + ' long intervals.',
        next: 'Inspect timestamp continuity before attributing a physical fault.',
      })
    if (anomalies.length) {
      const q = anomalies[0]
      findings.push({
        t: q.t,
        title: 'Abrupt change in ' + q.channel,
        evidence:
          'Bin mean ' + q.value.toPrecision(4) + ' vs prior median ' + q.baseline.toPrecision(4),
        next: 'Check this interval against operator inputs and changes in operating mode.',
      })
    }
    return {
      source: log.source,
      duration_s: log.duration,
      notes: log.notes || [],
      stats,
      voltage,
      low,
      high,
      power: powerResult,
      correlations: correlations.slice(0, 10),
      spectra: peaks,
      anomalies,
      findings,
    }
  }
  function compare(first, second) {
    const result = []
    for (const [channel, a] of Object.entries(first.signals)) {
      const b = second.signals[channel]
      if (!b) continue
      let n = 0,
        bias = 0,
        sq = 0,
        max = 0
      pairs(a, b, (t, x, y) => {
        n++
        bias += y - x
        sq += (y - x) ** 2
        max = Math.max(max, Math.abs(y - x))
      })
      if (n >= 2) result.push({ channel, n, bias: bias / n, rmse: Math.sqrt(sq / n), max })
    }
    return result
  }
  return { run, power, spectrum, correlation, compare }
})()
if (typeof module !== 'undefined') module.exports = Diagnostics
