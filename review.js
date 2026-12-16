'use strict'
// Shared by the web review, command line, and local API. All proposals are copies.
const DesignReview = (() => {
  const solver = typeof module === 'undefined' ? Circuit : require('./circuit')
  const defaults = {
    peakA: 5.5,
    travelMm: 60,
    atMs: 100,
    minSpeed: 0,
    radiusMm: 10,
    usableWh: 50,
    heatCapacity: 20,
    maxRise: 50,
  }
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
      const gains = clause.match(/^gains\s+(\d+(?:\.\d+)?)\s+([0-9]+(?:\.\d+)?)$/i)
      if (gains) {
        if (
          seen.has('controller') ||
          original.code !== solver.presets.stage.code ||
          +gains[1] > 100 ||
          +gains[2] > 20
        )
          throw Error('Use the default slide controller with bounded gains.')
        seen.add('controller')
        cfg.code = original.code.replace(
          '24 * error - 3 * velocity',
          Number(gains[1]) + ' * error - ' + Number(gains[2]) + ' * velocity'
        )
        if (cfg.code !== original.code)
          edits.push({
            key: 'Kp / Kd',
            before: '24 / 3',
            after: gains[1] + ' / ' + gains[2],
            units: 'command per m and m/s',
          })
        continue
      }
      const relative = clause
        .trim()
        .match(
          /^(increase|reduce|decrease)\s+(?:the\s+)?(?:mass|payload|load)\s+by\s+(\d+(?:\.\d+)?)\s*%$/i
        )
      const m = relative
        ? [
            null,
            'mass',
            original.mass *
              (1 + ((/^increase$/i.test(relative[1]) ? 1 : -1) * Number(relative[2])) / 100),
            'kg',
          ]
        : clause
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
        if (field === 'mass' && original.linkedMass)
          throw Error('Mass is linked. Edit CAD or unlink the Bench load first.')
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
  const meets = (m, limits) =>
    m.speed >= limits.minSpeed &&
    m.riseK <= limits.maxRise &&
    m.peakA <= limits.peakA &&
    m.travelMm >= limits.travelMm
  function measure(cfg, limits) {
    const { rows, motor, dt, parts } = solver.run(cfg)
    if (!motor) throw Error('Choose Motorized slide or add an M branch in Bench first.')
    const at = limits.atMs / (dt * 1000)
    const peak = rows.reduce((a, b) => (Math.abs(a.current) > Math.abs(b.current) ? a : b))
    const lo = Math.floor(at),
      start = rows[lo - 1]?.x ?? 0
    const travelMm = 1000 * (start + ((rows[lo]?.x ?? start) - start) * (at - lo))
    const peakA = Math.abs(peak.current)
    const startV = rows[lo - 1]?.velocity ?? 0
    const speed = startV + ((rows[lo]?.velocity ?? startV) - startV) * (at - lo)
    const radius = limits.radiusMm / 1000
    const resistors = parts.filter((d) => d.type === 'R')
    let heatJ = 0,
      drawJ = 0
    for (const row of rows) {
      for (const d of resistors) heatJ += row['i_' + d.name] ** 2 * d.v * dt
      drawJ += Math.max(0, row.source_w) * dt
    }
    const riseK = heatJ / limits.heatCapacity
    return {
      speed,
      heatJ,
      riseK,
      drawJ,
      torqueNm: motor.v * peakA * radius,
      inertiaKgM2: cfg.mass * radius ** 2,
      equivalentHours: drawJ > 0 ? (limits.usableWh * cfg.duration) / drawJ : null,
      travelMm,
      peakA,
      peakMs: peak.t * 1000,
      energyJ: rows.at(-1).energy_j,
      currentMarginA: limits.peakA - peakA,
      travelMarginMm: travelMm - limits.travelMm,
      passed: meets({ speed, riseK, peakA, travelMm }, limits),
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
      throw Error('Unknown review limit.')
    const target = { ...defaults, ...limits }
    if (
      !Object.values(target).every(Number.isFinite) ||
      target.atMs <= 0 ||
      target.atMs > 1000 * base.duration ||
      target.peakA <= 0 ||
      target.travelMm < 0 ||
      target.minSpeed < 0 ||
      [target.radiusMm, target.usableWh, target.heatCapacity, target.maxRise].some(
        (v) => v <= 0 || v > 1e8
      )
    )
      throw Error('Check limits. Evaluation time must fall inside the run.')
    const { cfg, edits } = propose(base, request)
    // Backward Euler error is first order in the step, so 2 * refined - nominal estimates the
    // zero-step value. A verdict holds only if that estimate agrees with both sampled runs.
    const evaluate = (config) => {
      const nominal = measure(config, target)
      const refined =
        config.steps <= 5000 ? measure({ ...config, steps: config.steps * 2 }, target) : null
      const extrapolated = refined && {}
      if (refined) {
        for (const k of ['peakA', 'travelMm', 'speed', 'riseK'])
          extrapolated[k] = 2 * refined[k] - nominal[k]
        extrapolated.passed = meets(extrapolated, target)
      }
      const verdict = !refined
        ? 'Unconfirmed'
        : nominal.passed !== refined.passed || extrapolated.passed !== refined.passed
          ? 'Step sensitive'
          : nominal.passed
            ? 'Pass'
            : 'Fail'
      return { config: { ...config }, nominal, refined, extrapolated, verdict }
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
  function tune(result) {
    const { config } = result.candidate
    if (
      config.code !== solver.presets.stage.code ||
      config.steps > 5000 ||
      config.net !== solver.presets.stage.net
    )
      throw Error('Use the original slide netlist and controller with at most 5000 steps.')
    const choices = []
    for (const kp of [16, 24, 32])
      for (const kd of [2, 3, 4]) {
        const input = {
          ...config,
          code: config.code.replace(
            '24 * error - 3 * velocity',
            kp + ' * error - ' + kd + ' * velocity'
          ),
        }
        const a = measure(input, result.limits),
          b = measure({ ...input, steps: 2 * input.steps }, result.limits)
        const trend = Object.fromEntries(
          ['peakA', 'travelMm', 'speed', 'riseK'].map((k) => [k, 2 * b[k] - a[k]])
        )
        if (a.passed && b.passed && meets(trend, result.limits))
          choices.push({ kp, kd, drawJ: a.drawJ })
      }
    return choices.sort((a, b) => a.drawJ - b.drawJ)
  }
  return { run, propose, tune, measure }
})()
if (typeof module !== 'undefined') module.exports = DesignReview
