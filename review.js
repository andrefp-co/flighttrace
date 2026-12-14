'use strict'
// Shared by the web review, command line, and local API. All proposals are copies.
const DesignReview = (() => {
  const solver = typeof module === 'undefined' ? Circuit : require('./circuit')
  const defaults = { peakA: 5.5, travelMm: 60, atMs: 100 }
  function propose(original, text) {
    if (typeof text !== 'string' || text.length > 400) throw Error('Enter a short change request.')
    const cfg = { ...original },
      lines = cfg.net.split('\n'),
      edits = []
    const { parts } = solver.parse(cfg.net)
    const seen = new Set()
    for (const clause of text
      .trim()
      .replace(/[.?!]$/, '')
      .split(/\s*(?:[,;]|\band\b)\s*/i)) {
      const m = clause
        .trim()
        .match(
          /^(?:(?:set|change|test|try|make|increase|reduce)\s+)?(?:the\s+)?(payload|load|mass|spring|damping|[RV]\w*)\s*(?:to|=|at|of)?\s*(\d+(?:\.\d+)?)\s*(kg|g|N\/m|N\s*s\/m|ohms?|Ω|V|volts?)?$/i
        )
      if (!m) throw Error('Use “Set payload to 5 kg” or “Mass 2 kg, R1 3 ohm, V1 12 V”.')
      const name = m[1].toLowerCase(),
        unit = (m[3] || '').toLowerCase()
      let value = Number(m[2])
      const field = {
        mass: 'mass',
        payload: 'mass',
        load: 'mass',
        spring: 'spring',
        damping: 'friction',
      }[name]
      let before, key, units
      if (field) {
        key = field
        units = { mass: 'kg', spring: 'N/m', friction: 'N s/m' }[key]
        if (key === 'mass' && unit === 'g') value /= 1000
        else if (unit && unit.replace(/\s/g, '') !== units.toLowerCase().replace(/\s/g, ''))
          throw Error('Check units for ' + key)
        before = cfg[key]
        cfg[key] = value
      } else {
        const candidates = parts.filter((p) => p.name.toLowerCase() === name)
        if (candidates.length !== 1) throw Error('Expected one matching branch for ' + m[1])
        const part = candidates[0]
        key = part.name
        before = part.v
        const resistor = part.type === 'R'
        if (unit && !(resistor ? /^(ohms?|ω)$/ : /^(v|volts?)$/).test(unit))
          throw Error('Check units for ' + key)
        units = resistor ? 'Ω' : 'V'
        const line = lines[part.line],
          comment = line.indexOf('//')
        const tokens = line.split('//')[0].trim().split(/\s+/)
        tokens[part.mode === 'fixed' ? 3 : 4] = String(value)
        lines[part.line] = tokens.join(' ') + (comment < 0 ? '' : ' ' + line.slice(comment))
      }
      if (seen.has(key)) throw Error('Specify ' + key + ' once.')
      seen.add(key)
      if (value !== before) edits.push({ key, before, after: value, units })
    }
    if (!edits.length) throw Error('The proposed values already match the design.')
    cfg.net = lines.join('\n')
    return { cfg, edits }
  }
  function measure(cfg, limits) {
    const { rows, motor, dt } = solver.run(cfg)
    if (!motor) throw Error('Choose Motorized slide or add an M branch in Bench first.')
    const at = limits.atMs / (dt * 1000)
    const peak = rows.reduce((a, b) => (Math.abs(a.current) > Math.abs(b.current) ? a : b))
    const lo = Math.floor(at),
      start = rows[lo - 1]?.x ?? 0
    const travelMm = 1000 * (start + ((rows[lo]?.x ?? start) - start) * (at - lo))
    const peakA = Math.abs(peak.current)
    return {
      travelMm,
      peakA,
      peakMs: peak.t * 1000,
      energyJ: rows.at(-1).energy_j,
      currentMarginA: limits.peakA - peakA,
      travelMarginMm: travelMm - limits.travelMm,
      passed: peakA <= limits.peakA && travelMm >= limits.travelMm,
    }
  }
  function run({ base = solver.presets.stage, request = 'Set mass to 5 kg', limits = {} } = {}) {
    if (!base || typeof base.net !== 'string' || typeof base.code !== 'string')
      throw Error('Provide a Bench configuration.')
    if (
      !limits ||
      typeof limits !== 'object' ||
      Array.isArray(limits) ||
      Object.keys(limits).some((k) => !Object.hasOwn(defaults, k))
    )
      throw Error('Use peakA, travelMm and atMs.')
    const target = { ...defaults, ...limits }
    if (
      !Object.values(target).every(Number.isFinite) ||
      target.atMs <= 0 ||
      target.atMs > 1000 * base.duration ||
      target.peakA <= 0 ||
      target.travelMm < 0
    )
      throw Error('Check limits. Evaluation time must fall inside the run.')
    const { cfg, edits } = propose(base, request)
    const evaluate = (config) => {
      const nominal = measure(config, target)
      const refined =
        config.steps <= 5000 ? measure({ ...config, steps: config.steps * 2 }, target) : null
      const verdict = !refined
        ? 'Unconfirmed'
        : nominal.passed !== refined.passed
          ? 'Step sensitive'
          : nominal.passed
            ? 'Pass'
            : 'Fail'
      return { config, nominal, refined, verdict }
    }
    return {
      schema: 'flighttrace-review-1',
      request,
      limits: target,
      edits,
      baseline: evaluate(base),
      candidate: evaluate(cfg),
    }
  }
  return { run, propose }
})()
if (typeof module !== 'undefined') module.exports = DesignReview
