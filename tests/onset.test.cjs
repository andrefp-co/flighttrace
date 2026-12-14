'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Onset = require('../onset')
const Eval = require('../tools/onset-eval.cjs')

// Development clips only. No test reads holdout signals.
const parts = Eval.split(Eval.load())
const development = parts.development

function random(seed) {
  let s = seed
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}
const cut = (clip, n) => ({
  t: clip.t.slice(0, n),
  channels: Object.fromEntries(Eval.CHANNELS.map((c) => [c, clip.channels[c].slice(0, n)])),
})
// A synthetic cruise at 2.5 Hz with an optional throttle step to zero.
function synthetic(step) {
  const next = random(11),
    t = [],
    channels = { airspeed: [], groundspeed: [], throttle: [], climb: [] }
  for (let i = 0; i < 300; i++) {
    t.push(i * 0.4)
    channels.airspeed.push(16 + 0.3 * (next() - 0.5))
    channels.groundspeed.push(18 + 0.3 * (next() - 0.5))
    channels.throttle.push(step != null && t[i] >= step ? 0 : 0.4 + 0.02 * (next() - 0.5))
    channels.climb.push(next() - 0.5)
  }
  return { t, channels }
}

test('split is deterministic and keeps days and flights on one side', () => {
  assert.equal(development.length, 29)
  assert.equal(parts.holdout.length, 17)
  assert.equal(development.filter((c) => c.onset != null).length, 24)
  assert.equal(parts.holdout.filter((c) => c.onset != null).length, 12)
  const side = (key) => (list) => new Set(list.map((c) => c[key]))
  for (const key of ['day', 'flight']) {
    const dev = side(key)(development)
    for (const x of side(key)(parts.holdout)) assert.ok(!dev.has(x), key + ' straddles: ' + x)
  }
  assert.deepEqual([...side('day')(development)].sort(), ['2018-07-18', '2018-07-30', '2018-09-11'])
  // Spread: arrays loaded through node:vm belong to another realm.
  assert.deepEqual(
    [...Eval.split(Eval.load()).holdout.map((c) => c.id)],
    [...parts.holdout.map((c) => c.id)]
  )
})

test('causality: truncation never changes alarms at or before the cut', () => {
  for (const clip of development) {
    const full = Onset.detect(clip.t, clip.channels)
    for (let n = 1; n <= clip.t.length; n += 7) {
      const part = cut(clip, n),
        r = Onset.detect(part.t, part.channels),
        last = part.t[n - 1]
      assert.equal(r.alarm, full.alarm != null && full.alarm <= last ? full.alarm : null, clip.id)
      assert.deepEqual(
        r.evaluated,
        full.evaluated.filter((x) => x <= last),
        clip.id
      )
    }
  }
})

test('causality: appended future samples never change earlier alarms', () => {
  const next = random(7319)
  for (const clip of development) {
    const n = 1 + Math.floor(next() * clip.t.length),
      part = cut(clip, n),
      before = Onset.detect(part.t, part.channels),
      last = part.t[n - 1]
    for (let i = 1; i <= 80; i++) {
      part.t.push(last + 0.4 * i)
      for (const c of Eval.CHANNELS) part.channels[c].push(1000 * (next() - 0.5))
    }
    const after = Onset.detect(part.t, part.channels)
    if (before.alarm != null) assert.equal(after.alarm, before.alarm, clip.id)
    else assert.ok(after.alarm == null || after.alarm > last, clip.id)
    assert.deepEqual(
      after.evaluated.filter((x) => x <= last),
      before.evaluated,
      clip.id
    )
  }
})

test('no labels: the detector takes time and signal arrays only', () => {
  assert.equal(Onset.detect.length, 3) // t, channels, options
  const source = fs.readFileSync(path.join(__dirname, '..', 'onset.js'), 'utf8')
  for (const banned of [/\.onset\b/, /\.id\b/, /\.group\b/, /\.end\b/, /at\(-1\)/, /require\(/])
    assert.doesNotMatch(source, banned)
  const clip = development.find((c) => Onset.detect(c.t, c.channels).alarm != null)
  const plain = Onset.detect(clip.t, clip.channels)
  // Extra fields are ignored, and only elapsed time matters: a clock offset shifts the alarm.
  const labelled = { ...clip.channels, onset: clip.onset, id: clip.id, end: clip.t.at(-1) }
  assert.deepEqual(Onset.detect(clip.t, labelled), plain)
  const shifted = Onset.detect(
    clip.t.map((x) => x + 4096),
    clip.channels
  )
  assert.equal(shifted.alarm, plain.alarm + 4096)
  assert.equal(shifted.stream, plain.stream)
  assert.throws(() => Onset.detect(clip.t, { ...clip.channels, climb: [] }), /match/)
  assert.throws(() => Onset.detect(clip.t, clip.channels, { streams: ['label'] }), /stream/)
})

test('determinism, streaming equivalence and at most one alarm', () => {
  for (const clip of development) {
    const a = Onset.detect(clip.t, clip.channels)
    assert.deepEqual(Onset.detect(clip.t, clip.channels), a)
    const state = Onset.create(),
      alarms = new Set()
    for (let i = 0; i < clip.t.length; i++) {
      const c = clip.channels,
        r = state.push(clip.t[i], c.airspeed[i], c.groundspeed[i], c.throttle[i], c.climb[i])
      if (r.alarm) alarms.add(r.alarm.t)
    }
    assert.deepEqual([...alarms], a.alarm == null ? [] : [a.alarm])
  }
})

test('synthetic known signal: a throttle cut is flagged at its first sample, cruise is not', () => {
  const quiet = synthetic(null)
  assert.equal(Onset.detect(quiet.t, quiet.channels).alarm, null)
  const stepped = synthetic(60),
    r = Onset.detect(stepped.t, stepped.channels)
  assert.equal(r.alarm, 60)
  assert.equal(r.stream, 'throttle')
  assert.equal(r.direction, 'low')
  // Not armed during the warm-up, and state resets across a long sampling gap.
  assert.ok(r.evaluated[0] > Onset.defaults.warmup)
  const early = synthetic(4)
  assert.equal(Onset.detect(early.t, early.channels).alarm, null)
  const gapped = synthetic(60)
  gapped.t = gapped.t.map((x) => (x >= 59 ? x + 30 : x))
  assert.equal(Onset.detect(gapped.t, gapped.channels).alarm, null)
})

test('frozen development results under the frozen protocol', () => {
  const r = Eval.evaluate(development, development).methods
  const pick = (m) => [m.r2, m.d5, m.controlFalse, m.earlyFalse, m.covered, m.armed]
  // [R2 hits, D5 hits, controls flagged, event clips with an early false pick, covered, armed]
  // out of 24 events, 5 controls, 29 clips.
  assert.deepEqual(pick(r.shipped3), [3, 3, 0, 14, 28, 9])
  assert.deepEqual(pick(r.shipped1), [3, 2, 0, 11, 28, 9])
  assert.deepEqual(pick(r.endclock3), [15, 20, 5, 14, 29, 24])
  assert.deepEqual(pick(r.endclock1), [10, 11, 5, 3, 29, 24])
  assert.deepEqual(pick(r.startclock1), [6, 4, 2, 14, 29, 24])
  assert.deepEqual(pick(r.causal), [9, 7, 1, 6, 29, 18])
  assert.deepEqual(
    Object.fromEntries(Object.entries(r.causal.families).map(([k, v]) => [k, [v.r2, v.d5, v.n]])),
    {
      engine: [9, 6, 14],
      elevator: [0, 1, 2],
      aileron: [0, 0, 4],
      rudder: [0, 0, 3],
      'rudder+aileron': [0, 0, 1],
    }
  )
  const best = Eval.tune(development).best
  assert.equal(best.index, 12)
  assert.deepEqual(best.params, Onset.defaults)
})
