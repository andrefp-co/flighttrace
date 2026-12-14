'use strict'
// Frozen evaluation protocol for onset screening on the versioned ALFA traces.
//
// This file was committed before any causal detector existed. Do not change the split, the hit
// rules, the tuning objective or the decision rule after looking at detector results. If one of
// them must change, say so in docs/BENCHMARKS.md and treat every earlier number as void.
//
// DATA
//   data/alfa-results.js only: 46 clips (36 with a recorded onset, 10 no-failure controls), four
//   channels (airspeed, groundspeed, throttle, climb) at about 2.5 Hz. The raw ALFA archive is
//   not read. The onset label is the first nonzero failure-status message, so it includes
//   logging latency and is not a physical onset time.
//
// SPLIT (deterministic, by recording day, then by original flight)
//   day    = first 10 characters of the clip group (YYYY-MM-DD)
//   flight = clip group (parent recording identifier, 19 characters)
//   Days are sorted ascending. Whole days are assigned to DEVELOPMENT, earliest first, until
//   development holds at least 60 percent of all clips. Every later day is HOLDOUT. A day, and
//   therefore a flight, never straddles the split. The rule was fixed from clip identifiers and
//   counts alone, before any detector output existed.
//
// HOLDOUT DISCIPLINE
//   Nothing is computed on holdout signals unless --holdout is passed. Tuning (--tune) reads
//   development clips only. The holdout run is made once, after the detector and its parameters
//   are committed, and its output is recorded in docs/BENCHMARKS.md.
//
// METHODS (identical clips, identical hit rules)
//   shipped3    diagnostics.js rule exactly as tools/benchmark.cjs calls it: up to three distinct
//               anomaly times ranked by score over the whole clip. RETROSPECTIVE: each score uses
//               a trailing baseline, but the ranking and the cut to three picks use the full clip.
//   shipped1    same, first pick only. RETROSPECTIVE.
//   endclock3   end-of-clip baseline as in docs/PAPER.md: picks are clip end minus offsets
//               learned from other clips' labels. NON-CAUSAL: needs the clip end. No telemetry.
//   endclock1   same, first pick only. NON-CAUSAL.
//   startclock1 negative control: one pick at clip start plus the modal onset-from-start offset
//               of other clips. No telemetry. Exposes how much the clip layout alone reveals to
//               any method that can count elapsed time.
//   causal      onset.js, strictly causal, one alarm at most. Present only when onset.js exists.
//   Clock baselines are fitted leave-one-flight-out inside development, and on all development
//   event clips when applied to holdout. No holdout label is used to fit anything.
//
// HIT RULES (pick p, recorded onset o, both in seconds from the first sample)
//   R2  event recall at plus or minus 2 s: some pick with |p - o| <= 2.
//   D5  detection within 0 to +5 s: some pick with 0 <= p - o <= 5. This is the causal,
//       operationally meaningful window.
//   Control false alarm: any pick on a no-failure clip.
//   Early false alarm: a pick with p < o - 2 on an event clip.
//   False alarms per flight hour: false picks divided by nominal exposure. Nominal time is the
//   whole control clip, and the event clip from its first sample to o - 2. For one-alarm methods
//   the exposure of a clip is censored at its alarm. For multi-pick retrospective methods the
//   figure is false picks per nominal hour, which is not an online alarm rate.
//   Latency: for event clips with a pick at or after o - 2, the earliest such pick minus o.
//   Reported as median and quartiles with the number of clips that contribute.
//   Coverage: clips on which the method evaluated at least one time step. For event clips
//   "armed at onset" additionally requires an evaluated step inside [o - 2, o + 5].
//
// UNCERTAINTY
//   Percentile intervals from 2000 bootstrap resamples of flights (groups) inside a part, seed
//   7319. Clips are never resampled individually. Days are not resampled because a part holds
//   two or three days, so day-to-day variation is NOT in the intervals. Paired differences
//   against shipped3 use the same resamples.
//
// TUNING OBJECTIVE (development only, fixed before the detector existed)
//   Over the finite grid exported by onset.js: keep settings with at most one development
//   control false alarm, maximise D5 hits, then minimise control plus early false alarms, then
//   maximise R2 hits, then take the earliest grid entry.
//
// DECISION RULE for exposing the detector in the product (fixed in advance)
//   "Clearly better" means, on development AND on holdout: the paired interval for D5 recall
//   (causal minus shipped3) excludes zero, R2 hits are not lower, and the control false-alarm
//   fraction is not higher. Otherwise product behaviour stays unchanged.
//
// USAGE
//   node tools/onset-eval.cjs            split listing and development results
//   node tools/onset-eval.cjs --split    split listing only
//   node tools/onset-eval.cjs --tune     development grid for onset.js
//   node tools/onset-eval.cjs --holdout  development and holdout results (final run)
//   add --json for machine-readable output
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const Diagnostics = require('../diagnostics')
let Onset = null
try {
  Onset = require('../onset')
} catch (e) {
  if (e.code !== 'MODULE_NOT_FOUND') throw e
}

const CHANNELS = ['airspeed', 'groundspeed', 'throttle', 'climb']
const DEV_SHARE = 0.6
const DRAWS = 2000
const SEED = 7319

function family(id) {
  if (id.includes('no_failure')) return 'control'
  const kinds = ['engine', 'elevator', 'rudder', 'aileron'].filter((k) => id.includes(k))
  return kinds.length === 1 ? kinds[0] : kinds.join('+')
}

function load() {
  const file = path.join(__dirname, '..', 'data', 'alfa-results.js')
  const alfa = vm.runInNewContext(fs.readFileSync(file, 'utf8') + ';alfa')
  return alfa.records.map((r) => {
    const [t, ...series] = r.trace
    return {
      id: r.id,
      flight: r.group,
      day: r.group.slice(0, 10),
      family: family(r.id),
      onset: r.onset,
      t,
      channels: Object.fromEntries(CHANNELS.map((c, i) => [c, series[i]])),
    }
  })
}

function split(clips) {
  const days = [...new Set(clips.map((c) => c.day))].sort()
  const dev = new Set()
  let n = 0
  for (const day of days) {
    if (n >= DEV_SHARE * clips.length) break
    dev.add(day)
    n += clips.filter((c) => c.day === day).length
  }
  const part = (c) => (dev.has(c.day) ? 'development' : 'holdout')
  for (const flight of new Set(clips.map((c) => c.flight)))
    if (new Set(clips.filter((c) => c.flight === flight).map(part)).size !== 1)
      throw Error('Flight straddles the split: ' + flight)
  return {
    development: clips.filter((c) => part(c) === 'development'),
    holdout: clips.filter((c) => part(c) === 'holdout'),
  }
}

// ---- methods. Each returns { picks: [seconds], evaluated: [seconds] } for one clip.

const median = (x) => {
  const a = Array.from(x).sort((a, b) => a - b),
    m = a.length >> 1
  return a.length ? (a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2) : null
}

// Replica of the binning in diagnostics.js departures(), used only to report where the shipped
// rule was able to score a bin. Picks always come from Diagnostics.run itself.
function shippedEvaluated(t) {
  const dt = []
  for (let i = 1; i < t.length && dt.length < 4096; i++)
    if (t[i] > t[i - 1]) dt.push(t[i] - t[i - 1])
  const cadence = median(dt)
  if (!cadence || t.length < 25) return []
  const step = Math.max(0.25, cadence, (t.at(-1) - t[0]) / 8000)
  const out = []
  let bin = -1,
    history = 0,
    first = null
  const flush = () => {
    if (first == null) return
    if (history === 24) out.push(first)
    else history++
  }
  for (let i = 0; i < t.length; i++) {
    const k = Math.floor((t[i] - t[0]) / step + 1e-8)
    if (k !== bin) {
      flush()
      if (k > bin + 1) history = 0
      bin = k
      first = t[i]
    }
  }
  flush()
  return out
}

function shipped(clip, k) {
  const names = ['Airspeed', 'Ground speed', 'Throttle', 'Climb']
  const signals = Object.fromEntries(
    CHANNELS.map((c, i) => [names[i], { t: clip.t, v: clip.channels[c] }])
  )
  const all = [...new Set(Diagnostics.run({ signals }).anomalies.map((x) => x.t))]
  const evaluated = shippedEvaluated(clip.t)
  for (const p of all)
    if (!evaluated.includes(p)) throw Error('Coverage replica disagrees with diagnostics.js')
  return { picks: all.slice(0, k), evaluated }
}

// Greedy modal offsets on a quarter-second grid, as tools/alfa.cjs prior().
function modalOffsets(offsets, limit, k) {
  let rest = offsets.slice()
  const out = []
  for (let j = 0; j < k; j++) {
    let best = 0,
      count = 0
    for (let x = 0; x <= limit; x += 0.25) {
      const c = rest.filter((o) => Math.abs(o - x) <= 2).length
      if (c > count) {
        count = c
        best = x
      }
    }
    if (!count) break
    out.push(best)
    rest = rest.filter((o) => Math.abs(o - best) > 2)
  }
  return out
}

function clock(clip, train, k, fromEnd) {
  const start = clip.t[0],
    end = clip.t.at(-1)
  const others = train.filter((c) => c.onset != null && c.flight !== clip.flight)
  const offsets = others.map((c) => (fromEnd ? c.t.at(-1) - c.onset : c.onset - c.t[0]))
  const picks = modalOffsets(offsets, end - start, k).map((o) => (fromEnd ? end - o : start + o))
  return { picks, evaluated: clip.t }
}

function causal(clip, params) {
  const r = Onset.detect(clip.t, clip.channels, params)
  return { picks: r.alarm == null ? [] : [r.alarm], evaluated: r.evaluated }
}

const METHODS = {
  shipped3: { label: 'Shipped rule, 3 picks', kind: 'retrospective', run: (c) => shipped(c, 3) },
  shipped1: { label: 'Shipped rule, 1 pick', kind: 'retrospective', run: (c) => shipped(c, 1) },
  endclock3: {
    label: 'End-of-clip clock, 3 picks',
    kind: 'non-causal',
    run: (c, train) => clock(c, train, 3, true),
  },
  endclock1: {
    label: 'End-of-clip clock, 1 pick',
    kind: 'non-causal',
    run: (c, train) => clock(c, train, 1, true),
  },
  startclock1: {
    label: 'Start clock control, 1 pick',
    kind: 'no telemetry',
    sequential: true,
    run: (c, train) => clock(c, train, 1, false),
  },
}
if (Onset)
  METHODS.causal = {
    label: 'Causal online detector',
    kind: 'causal',
    sequential: true,
    run: (c, train, params) => causal(c, params),
  }

// ---- scoring

function score(clip, { picks, evaluated }, sequential) {
  const start = clip.t[0],
    end = clip.t.at(-1),
    event = clip.onset != null
  const limit = event ? clip.onset - 2 : end
  const early = picks.filter((p) => (event ? p < limit : true))
  const first = picks.length ? Math.min(...picks) : null
  const stop = sequential && first != null ? Math.min(first, limit) : limit
  const late = event ? picks.filter((p) => p >= limit) : []
  return {
    id: clip.id,
    flight: clip.flight,
    family: clip.family,
    event,
    picks,
    covered: evaluated.length > 0,
    armed: event && evaluated.some((x) => x >= clip.onset - 2 && x <= clip.onset + 5),
    r2: event && picks.some((p) => Math.abs(p - clip.onset) <= 2),
    d5: event && picks.some((p) => p - clip.onset >= 0 && p - clip.onset <= 5),
    falsePicks: early.length,
    exposure: Math.max(0, stop - start),
    latency: late.length ? Math.min(...late) - clip.onset : null,
  }
}

function quantile(values, q) {
  const a = [...values].sort((a, b) => a - b)
  if (!a.length) return null
  const x = q * (a.length - 1),
    i = Math.floor(x)
  return a[i] + (x - i) * ((a[Math.min(i + 1, a.length - 1)] ?? a[i]) - a[i])
}

function tally(rows) {
  const events = rows.filter((r) => r.event),
    controls = rows.filter((r) => !r.event)
  const count = (list, f) => list.filter(f).length
  const exposure = rows.reduce((s, r) => s + r.exposure, 0) / 3600
  return {
    events: events.length,
    controls: controls.length,
    covered: count(rows, (r) => r.covered),
    armed: count(events, (r) => r.armed),
    r2: count(events, (r) => r.r2),
    d5: count(events, (r) => r.d5),
    controlFalse: count(controls, (r) => r.falsePicks > 0),
    earlyFalse: count(events, (r) => r.falsePicks > 0),
    falsePicks: rows.reduce((s, r) => s + r.falsePicks, 0),
    exposureHours: exposure,
    falsePerHour: exposure > 0 ? rows.reduce((s, r) => s + r.falsePicks, 0) / exposure : null,
  }
}

function bootstrap(rowsByMethod) {
  const flights = [...new Set(Object.values(rowsByMethod)[0].map((r) => r.flight))].sort()
  let seed = SEED
  const draw = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return flights[Math.floor((seed / 4294967296) * flights.length)]
  }
  const draws = Array.from({ length: DRAWS }, () => flights.map(draw))
  const byFlight = Object.fromEntries(
    Object.entries(rowsByMethod).map(([m, rows]) => [
      m,
      Object.fromEntries(flights.map((f) => [f, rows.filter((r) => r.flight === f)])),
    ])
  )
  const stats = draws.map((d) =>
    Object.fromEntries(
      Object.keys(rowsByMethod).map((m) => [m, tally(d.flatMap((f) => byFlight[m][f]))])
    )
  )
  const interval = (values) => {
    const a = values.filter((v) => v != null && Number.isFinite(v)).sort((a, b) => a - b)
    return a.length
      ? [a[Math.floor(0.025 * a.length)], a[Math.ceil(0.975 * a.length) - 1]]
      : [null, null]
  }
  const ratio = (a, b) => (b ? a / b : null)
  const out = {}
  for (const m of Object.keys(rowsByMethod)) {
    out[m] = {
      r2: interval(stats.map((s) => ratio(s[m].r2, s[m].events))),
      d5: interval(stats.map((s) => ratio(s[m].d5, s[m].events))),
      controlFalse: interval(stats.map((s) => ratio(s[m].controlFalse, s[m].controls))),
      falsePerHour: interval(stats.map((s) => s[m].falsePerHour)),
      r2VsShipped3: interval(stats.map((s) => ratio(s[m].r2 - s.shipped3.r2, s[m].events))),
      d5VsShipped3: interval(stats.map((s) => ratio(s[m].d5 - s.shipped3.d5, s[m].events))),
    }
  }
  return { flights: flights.length, intervals: out }
}

// Evaluate one part. `train` supplies labels for the clock baselines only.
function evaluate(clips, train, params) {
  const rows = {}
  for (const [name, m] of Object.entries(METHODS))
    rows[name] = clips.map((c) => score(c, m.run(c, train, params), Boolean(m.sequential)))
  const boot = bootstrap(rows)
  const result = { clips: clips.length, flights: boot.flights, methods: {} }
  for (const name of Object.keys(METHODS)) {
    const latency = rows[name].filter((r) => r.latency != null).map((r) => r.latency)
    const families = {}
    for (const f of [...new Set(clips.filter((c) => c.onset != null).map((c) => c.family))]) {
      const list = rows[name].filter((r) => r.family === f)
      families[f] = {
        n: list.length,
        r2: list.filter((r) => r.r2).length,
        d5: list.filter((r) => r.d5).length,
        earlyFalse: list.filter((r) => r.falsePicks > 0).length,
        silent: list.filter((r) => !r.picks.length).length,
      }
    }
    result.methods[name] = {
      label: METHODS[name].label,
      kind: METHODS[name].kind,
      ...tally(rows[name]),
      latency: {
        n: latency.length,
        median: quantile(latency, 0.5),
        q25: quantile(latency, 0.25),
        q75: quantile(latency, 0.75),
      },
      ci: boot.intervals[name],
      families,
      rows: rows[name],
    }
  }
  return result
}

// Development grid search under the frozen objective.
function tune(development) {
  if (!Onset) throw Error('onset.js is not present.')
  const trials = Onset.grid.map((params, index) => {
    const rows = development.map((c) => score(c, causal(c, params), true))
    return { index, params, ...tally(rows) }
  })
  const best = trials
    .filter((x) => x.controlFalse <= 1)
    .sort(
      (a, b) =>
        b.d5 - a.d5 ||
        a.controlFalse + a.earlyFalse - (b.controlFalse + b.earlyFalse) ||
        b.r2 - a.r2 ||
        a.index - b.index
    )[0]
  return { trials, best }
}

// ---- reporting

const pct = (a, b) => (b ? a + ' / ' + b + ' (' + Math.round((100 * a) / b) + '%)' : 'n/a')
const num = (x, d = 1) => (x == null ? 'n/a' : x.toFixed(d))
const range = (ci, scale = 100, d = 0) =>
  ci[0] == null ? 'n/a' : num(scale * ci[0], d) + ' to ' + num(scale * ci[1], d)

function listing(parts) {
  const lines = []
  for (const [name, clips] of Object.entries(parts)) {
    const events = clips.filter((c) => c.onset != null)
    const counts = {}
    for (const c of clips) counts[c.family] = (counts[c.family] || 0) + 1
    const seconds = clips.reduce((s, c) => s + c.t.at(-1) - c.t[0], 0)
    lines.push(
      name.toUpperCase() +
        ': ' +
        clips.length +
        ' clips (' +
        events.length +
        ' events, ' +
        (clips.length - events.length) +
        ' controls), ' +
        new Set(clips.map((c) => c.flight)).size +
        ' flights, ' +
        new Set(clips.map((c) => c.day)).size +
        ' days, ' +
        seconds.toFixed(0) +
        ' s'
    )
    lines.push(
      '  families: ' +
        Object.entries(counts)
          .sort()
          .map(([k, v]) => k + ' ' + v)
          .join(', ')
    )
    for (const c of clips) lines.push('  ' + c.day + '  ' + c.family.padEnd(15) + ' ' + c.id)
  }
  return lines.join('\n')
}

function table(name, result) {
  const lines = [
    '',
    '### ' +
      name +
      ': ' +
      result.clips +
      ' clips, ' +
      result.flights +
      ' flights (bootstrap units)',
    '',
    '| Method | Kind | Coverage | Armed at onset | R2 hits | R2 95% | D5 hits | D5 95% | Controls flagged | Early false, event clips | False per hour | False per hour 95% | Latency median (IQR), n |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ]
  for (const m of Object.values(result.methods))
    lines.push(
      '| ' +
        [
          m.label,
          m.kind,
          pct(m.covered, result.clips),
          pct(m.armed, m.events),
          pct(m.r2, m.events),
          range(m.ci.r2),
          pct(m.d5, m.events),
          range(m.ci.d5),
          pct(m.controlFalse, m.controls),
          pct(m.earlyFalse, m.events),
          num(m.falsePerHour, 0) + ' (' + m.falsePicks + ' in ' + num(m.exposureHours, 2) + ' h)',
          range(m.ci.falsePerHour, 1, 0),
          m.latency.n
            ? num(m.latency.median) +
              ' (' +
              num(m.latency.q25) +
              ' to ' +
              num(m.latency.q75) +
              '), ' +
              m.latency.n
            : 'n/a, 0',
        ].join(' | ') +
        ' |'
    )
  lines.push('', 'Paired difference against the shipped rule with 3 picks, percentage points:', '')
  lines.push('| Method | R2 difference 95% | D5 difference 95% |', '|---|---:|---:|')
  for (const [key, m] of Object.entries(result.methods))
    if (key !== 'shipped3')
      lines.push(
        '| ' + [m.label, range(m.ci.r2VsShipped3), range(m.ci.d5VsShipped3)].join(' | ') + ' |'
      )
  const families = Object.keys(Object.values(result.methods)[0].families).sort()
  lines.push('', 'Per fault family, R2 hits / D5 hits / clips with an early false pick / n:', '')
  lines.push(
    '| Method | ' + families.join(' | ') + ' |',
    '|---|' + families.map(() => '---:|').join('')
  )
  for (const m of Object.values(result.methods))
    lines.push(
      '| ' +
        m.label +
        ' | ' +
        families
          .map((f) => {
            const x = m.families[f]
            return x.r2 + ' / ' + x.d5 + ' / ' + x.earlyFalse + ' / ' + x.n
          })
          .join(' | ') +
        ' |'
    )
  return lines.join('\n')
}

function main(argv) {
  const flag = (name) => argv.includes('--' + name)
  const parts = split(load())
  if (flag('tune')) {
    const { trials, best } = tune(parts.development)
    if (flag('json')) return console.log(JSON.stringify({ trials, best }, null, 2))
    for (const x of trials)
      console.log(
        String(x.index).padStart(3),
        'D5',
        x.d5,
        'R2',
        x.r2,
        'controls',
        x.controlFalse,
        'early',
        x.earlyFalse,
        JSON.stringify(x.params)
      )
    return console.log('selected', best ? best.index + ' ' + JSON.stringify(best.params) : 'none')
  }
  const results = {}
  if (!flag('split')) {
    results.development = evaluate(parts.development, parts.development)
    if (flag('holdout')) results.holdout = evaluate(parts.holdout, parts.development)
  }
  if (flag('json')) return console.log(JSON.stringify(results, null, 2))
  console.log(listing(parts))
  for (const [name, r] of Object.entries(results))
    console.log(table(name[0].toUpperCase() + name.slice(1), r))
}

if (require.main === module) main(process.argv.slice(2))
module.exports = { load, split, evaluate, tune, score, family, METHODS, CHANNELS }
