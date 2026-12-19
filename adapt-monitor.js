'use strict'

// Post-test ADAPT-Lite change screening. No filenames, annotations, injection
// times, or fault classes enter this sensor-only interface. Scores are ratios
// to fixed decision margins, never probabilities or equipment health limits.
const AdaptMonitor = (() => {
  const required = [
    'E240',
    'E242',
    'E265',
    'E281',
    'IT240',
    'IT267',
    'IT281',
    'ST516',
    'ESH244A',
    'ISH236',
  ]
  const margins = [0.35, 0.35, 0.6, 0.45, 0.25, 0.1, 0.14, 100, 0.5, 0.5, 0.2, 0.45, 0.45]
  const labels = [...required, 'E240 − E242', 'E242 − E281', 'E281 / IT281']
  const warmup = 15
  function median(values) {
    const a = [...values].sort((a, b) => a - b)
    return (a[a.length >> 1] + a[(a.length - 1) >> 1]) / 2
  }

  function analyze(frames, enhanced = true) {
    if (!Array.isArray(frames) || frames.length > 20000)
      throw Error('Expected up to 20000 ADAPT-Lite frames')
    const checks = labels.slice(0, enhanced ? labels.length : required.length).map((label, i) => ({
      label,
      floor: margins[i],
      startup: [],
      prior: [],
      previous: 0,
      last: -Infinity,
    }))
    let alarm = null,
      last = -Infinity,
      aligned = 0
    const timeline = []
    for (const row of frames) {
      const t = row?.t
      if (!Number.isFinite(t) || t < 0 || t < last) throw Error('Expected ordered times in seconds')
      last = t
      const values = required.map((k) => row[k])
      // Only simultaneous samples, no interpolation or stale values.
      if (!values.every(Number.isFinite)) continue
      aligned++
      values.push(
        row.E240 - row.E242,
        row.E242 - row.E281,
        Math.abs(row.IT281) >= 0.25 ? row.E281 / row.IT281 : NaN
      )
      let peak = 0,
        winner = null
      for (const [i, c] of checks.entries()) {
        const x = values[i]
        if (!Number.isFinite(x)) continue
        if (t < warmup) {
          c.startup.push(x)
          continue
        }
        if (c.startup.length < 20) continue
        if (c.reference === undefined) {
          c.reference = median(c.startup)
          c.margin = Math.max(
            c.floor,
            7 * 1.4826 * median(c.startup.map((y) => Math.abs(y - c.reference)))
          )
          c.prior = c.startup.slice(-10)
        }
        // The startup reference remains frozen, even when a sustained offset
        // has been absorbed by the recent reference.
        if (t - c.last > 0.8 || t === c.last) {
          c.previous = 0
          if (Number.isFinite(c.last)) c.prior.length = 0
        }
        const fixed = Math.abs(x - c.reference)
        const recent = enhanced && c.prior.length === 10 ? Math.abs(x - median(c.prior)) : 0
        const score = Math.max(fixed, recent) / c.margin
        const sustained = Math.min(c.previous, score)
        c.previous = score
        if (sustained > peak) {
          peak = sustained
          winner = c.label
        }
        c.prior.push(x)
        if (c.prior.length > 10) c.prior.shift()
        c.last = t
      }
      if (t >= warmup) {
        if (!alarm && winner && peak >= 1) alarm = { timeS: t, channel: winner }
        timeline.push([t, peak])
      }
    }
    if (!timeline.length || checks.slice(0, required.length).some((c) => c.startup.length < 20))
      throw Error('Insufficient aligned ADAPT-Lite observations during calibration or monitoring')
    return { alarm, aligned, timeline }
  }
  // DXC'10 files are data, never scripts. Validate the narrowly defined format
  // and retain only the fixed sensor vocabulary. Labels stay outside analyze().
  function scenario(text) {
    if (typeof text !== 'string' || text.length > 1048576)
      throw Error('Choose an ADAPT-Lite .scn file up to 1 MiB')
    const lines = text.trim().split(/\r?\n/)
    if (lines.length > 20002 || lines.some((line) => line.length > 2048))
      throw Error('Unexpected ADAPT-Lite file dimensions')
    const header =
      /^scenarioInfo @0 scenarioName = '([A-Za-z0-9_-]{1,96})', system = 'ADAPT-Lite', systemVersion = 'DXC10',/.exec(
        lines[0]
      )
    if (!header) throw Error("Expected a DXC'10 ADAPT-Lite scenario header")
    const frames = []
    let annotation = null
    for (const line of lines.slice(1)) {
      if (line.startsWith('faultInjection ')) {
        if (annotation) throw Error('Use a nominal or single-fault ADAPT-Lite scenario')
        annotation = line
        continue
      }
      const record = /^sensors @(\d{1,9}) \{ (.*)\};$/.exec(line)
      if (!record) throw Error('Expected a DXC sensor record')
      const row = { t: Number(record[1]) / 1000 }
      for (const term of record[2].split(',')) {
        const value = term.trim()
        if (!value) continue
        const fields = /^([A-Z0-9]{1,12}) = (true|false|[+-]?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?)$/.exec(
          value
        )
        if (
          !fields ||
          (!required.includes(fields[1]) && fields[1] !== 'TE228') ||
          Object.hasOwn(row, fields[1])
        )
          throw Error('Unsupported or duplicate sensor field')
        const x = fields[2] === 'true' ? 1 : fields[2] === 'false' ? 0 : Number(fields[2])
        if (!Number.isFinite(x) || Math.abs(x) > 1e8) throw Error('Invalid sensor value')
        row[fields[1]] = x
      }
      frames.push(row)
    }
    const report = analyze(frames)
    const baseline = analyze(frames, false)
    let onsetS = null,
      component = null,
      mode = null
    if (annotation) {
      const event =
        /^faultInjection @(\d{1,9}) isInjection = true, fault = \{ ([A-Za-z0-9_]{1,40}) = ([A-Za-z0-9_]{1,64}) \}, parameters = \{.*\};$/.exec(
          annotation
        )
      if (!event) throw Error('Unsupported injection annotation')
      onsetS = Number(event[1]) / 1000
      if (onsetS < 15 || onsetS > frames.at(-1).t)
        throw Error('Injection falls outside the monitored interval')
      component = event[2]
      mode = event[3]
    }
    return {
      id: header[1].replace(/_pb_ADAPT-Lite$/, ''),
      component,
      mode,
      onsetS,
      alarmS: report.alarm?.timeS ?? null,
      channel: report.alarm?.channel ?? null,
      timeline: report.timeline,
      aligned: report.aligned,
      baselineAlarmS: baseline.alarm?.timeS ?? null,
    }
  }
  return { analyze, scenario, required: Object.freeze(required) }
})()
if (typeof module !== 'undefined') module.exports = AdaptMonitor
