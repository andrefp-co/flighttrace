'use strict'
// Offline analysis. All voltage bounds already include model + instrument uncertainty.
// No vehicle commands, log actions, or embedded code are ever executed.
const Isolation = (() => {
  const numeric = (x, lo, hi, name) => {
    if (!Number.isFinite(x) || x < lo || x > hi)
      throw Error('Invalid ' + name + ' (expected ' + lo + ' to ' + hi + ').')
    return x
  }
  const levels = ['NORMAL', 'CAUTION', 'CRITICAL', 'EMERGENCY']
  function records(text, limit) {
    if (typeof text !== 'string' || !text.trim() || text.length > limit)
      throw Error('Empty or oversized recording.')
    const lines = text.trim().split(/\r?\n/)
    if (lines.length > 100001) throw Error('Limit recording to 100,000 samples.')
    return lines
  }
  function scores(obj, line) {
    const pairs = Object.entries(obj || {})
    if (
      !pairs.length ||
      pairs.length > 32 ||
      pairs.some(
        ([key, v]) => !/^[a-z][a-z0-9_]{0,47}$/i.test(key) || !Number.isFinite(v) || v < 0 || v > 1
      )
    )
      throw Error('Invalid CSIA scores on line ' + line + '.')
    return Object.fromEntries(pairs)
  }
  function csia(text) {
    let last = -1,
      gaps = 0,
      peak = 0,
      first = null,
      worst = 0
    const min = new Map(),
      transitions = []
    const ticks = records(text, 32 * 1024 * 1024).map((line, i) => {
      let r
      try {
        r = JSON.parse(line)
      } catch {
        throw Error('Expected CSIA state JSON on line ' + (i + 1) + '.')
      }
      const t = numeric(r?.t, 0, 1e12, 'CSIA time')
      if (t <= last)
        throw Error(
          'Time reset or duplicate on line ' +
            (i + 1) +
            '. Split separate sessions before importing.'
        )
      if (i && t - last > 0.12 + 1e-9) gaps++
      last = t
      const trust = scores(r.trust, i + 1),
        diagnosis = scores(r.diagnosis, i + 1)
      const rank = levels.indexOf(r.level)
      if (rank < 0) throw Error('Unknown CSIA level on line ' + (i + 1) + '.')
      const health = r.health
      const errors = health
        ? numeric(health.contained_errors, 0, 1e12, 'contained errors') +
          numeric(health.bad_samples, 0, 1e12, 'bad samples')
        : null
      if (!i || transitions.at(-1).level !== r.level) transitions.push({ t, level: r.level })
      if (rank && first === null) first = t
      if (rank > worst) {
        worst = rank
        peak = i
      }
      for (const [k, v] of Object.entries(trust)) min.set(k, Math.min(v, min.get(k) ?? 1))
      return { t, trust, level: r.level, diagnosis, errors }
    })
    if (ticks.length < 2 || ticks.length > 100000)
      throw Error('Use 2 to 100,000 CSIA state records.')
    const sensors = Object.fromEntries(min)
    return {
      ticks,
      peak,
      summary: {
        count: ticks.length,
        start: ticks[0].t,
        end: last,
        first,
        worst: levels[worst],
        gaps,
        min: sensors,
        transitions,
        healthUnverified: ticks.filter((x) => x.errors !== 0).length,
      },
    }
  }
  function history(csv) {
    const lines = records(csv, 6e6)
    if (lines.shift().trim() !== 't,current_a,bus_v,pack_v' || !lines.length)
      throw Error('Expected t,current_a,bus_v,pack_v and at least one row.')
    let last = -1
    return lines.map((line, i) => {
      const cells = line.split(',').map((c) => c.trim())
      if (cells.length !== 4 || cells.some((c) => !/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(c)))
        throw Error('Invalid measurement on row ' + (i + 2) + '.')
      const [t, current, bus, pack] = cells.map(Number)
      numeric(t, 0, 1e12, 'time')
      numeric(current, 0, 1e4, 'discharge current')
      numeric(bus, 0, 1e4, 'bus voltage')
      numeric(pack, 0, 1e4, 'pack voltage')
      if (t <= last) throw Error('Measurement times must increase strictly.')
      last = t
      return { t, current, drop: (pack - bus) * 1000 }
    })
  }
  function hypotheses(input = {}) {
    const total = numeric(input.total ?? 80, 0, 6000, 'total mΩ')
    const a = numeric(input.a ?? total * 0.25, 0, total, 'harness A')
    const b = numeric(input.b ?? total * 0.75, 0, total, 'harness B')
    const err = numeric(input.error ?? 20, 0, 10000, 'error in mV')
    return { total, a, b, error: err }
  }
  function interval(current, h) {
    const left = current * h.a,
      right = current * h.b
    const gap = Math.abs(left - right)
    return { left, right, gap, clearance: gap - 2 * h.error, separable: gap > 2 * h.error + 1e-9 }
  }
  // Equal priors with uniform bounded residuals. In shared support the posterior
  // remains 1/2. Outside it only one model survives. The expected entropy
  // reduction is the fraction of support that does not overlap (at most 1 bit).
  function plan(input) {
    const h = hypotheses(input)
    const current = numeric(input.current, 0, 1e4, 'current')
    const result = interval(current, h)
    const candidates = [
      ['bus', 'Bus voltage', 0, 0, 1],
      ['pack', 'Pack terminals', result.gap, h.error, 5],
      ['path', 'Harness drop', result.gap, input.pathError ?? h.error, 8],
    ]
    const tests = candidates
      .map(([id, name, gap, bound, cost]) => {
        const min = numeric(input.minutes?.[id] ?? cost, 0.01, 1440, 'setup minutes')
        numeric(bound, 0, 10000, 'error bound')
        const bits = gap === 0 ? 0 : bound === 0 ? 1 : Math.min(1, gap / (2 * bound))
        const available = input.available?.[id] !== false
        return {
          id,
          name,
          available,
          min,
          bound,
          bits,
          rate: available ? bits / min : 0,
          clear: available && gap > 2 * bound + 1e-9,
        }
      })
      .sort((a, b) => b.rate - a.rate)
    return {
      ...result,
      tests,
      choice: tests.find((r) => r.rate > 0)?.id || null,
      coverage: tests.some((r) => r.clear),
    }
  }
  // A current, voltage and synchronized source-side tap are required here.
  // Imported CSIA data are only used if explicitly linked to the same clock/run.
  function evidence(input) {
    const h = hypotheses(input)
    const rows = history(input.csv)
    const states = input.jsonl === undefined ? null : csia(input.jsonl).ticks
    let idx = -1,
      firstConflict = null
    const counts = { A: 0, B: 0, both: 0, neither: 0, held: 0 }
    let usable = 0
    const reasons = { unpaired: 0, health: 0, trust: 0 }
    const floor = numeric(input.floor ?? 0.7, 0, 1, 'battery trust gate')
    const out = rows.map((r) => {
      let reason = null
      if (states) {
        while (idx + 1 < states.length && states[idx + 1].t <= r.t) idx++
        const state = states[idx]
        if (!state || r.t - state.t > 0.060000001) reason = 'unpaired'
        else if (state.errors !== 0) reason = 'health'
        else if (!Number.isFinite(state.trust.battery) || state.trust.battery < floor)
          reason = 'trust'
      }
      const { left, right } = interval(r.current, h)
      const a = Math.abs(r.drop - left) <= h.error + 1e-9,
        b = Math.abs(r.drop - right) <= h.error + 1e-9
      const verdict = reason ? 'held' : a ? (b ? 'both' : 'A') : b ? 'B' : 'neither'
      if (reason) reasons[reason]++
      else usable++
      counts[verdict]++
      if (firstConflict === null && (counts.neither || (counts.A && counts.B))) firstConflict = r.t
      return { ...r, verdict, reason }
    })
    const verdict = !usable
      ? 'insufficient'
      : firstConflict !== null
        ? 'inconsistent'
        : counts.A
          ? 'A'
          : counts.B
            ? 'B'
            : 'ambiguous'
    const summary = {
      verdict,
      counts,
      reasons,
      usable,
      firstConflict,
      total: rows.length,
      trustLinked: !!states,
    }
    return input.rowsOut ? { ...summary, rows: out } : summary
  }
  // Keep an accepted baseline and a trailing estimate separate. Only explicitly
  // selected references are compared. No learning from rejected samples.
  function track(csv, reference, threshold, validRows) {
    numeric(reference, 0, 6000, 'reference mΩ')
    numeric(threshold, 0.001, 6000, 'drift tolerance')
    const accepted = []
    let frozen = 0,
      drift = 0,
      low = 0,
      first = null,
      last = null
    for (const r of validRows ?? history(csv)) {
      if (r.verdict === 'held') continue
      if (r.current < 0.01) {
        low++
        continue
      }
      const value = r.drop / r.current
      const sorted = accepted.slice().sort((a, b) => a - b)
      const mid = sorted.length >> 1
      const prior = sorted.length
        ? sorted.length % 2
          ? sorted[mid]
          : (sorted[mid - 1] + sorted[mid]) / 2
        : reference
      const flagged = Math.abs(value - reference) > threshold + 1e-9
      if (flagged) {
        drift++
        first ??= r.t
      }
      if (flagged || Math.abs(value - prior) > threshold + 1e-9) frozen++
      else {
        accepted.push(value)
        if (accepted.length > 5) accepted.shift()
      }
      last = { t: r.t, value, prior, change: value - reference }
    }
    return { last, frozen, drift, low, first }
  }
  function compare(base, next) {
    if (base.schema !== 'SWORT-isolation-1' || next.schema !== base.schema)
      throw Error('Choose a FlightTrace fault isolation report.')
    const a = plan(base.settings),
      b = plan(next.settings)
    const comparable = ['total', 'a', 'b'].every((k) => base.settings[k] === next.settings[k])
    return {
      comparable,
      previous: a.coverage,
      current: b.coverage,
      lost: comparable && a.coverage && !b.coverage,
      removed: a.tests
        .filter((t) => t.available && !b.tests.find((e) => e.id === t.id).available)
        .map((t) => t.name),
    }
  }
  return { csia, history, hypotheses, interval, plan, evidence, track, compare }
})()
if (typeof module !== 'undefined') module.exports = Isolation
