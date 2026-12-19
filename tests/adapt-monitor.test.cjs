'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { analyze } = require('../adapt-monitor.js')
const { sample, competition } = require('../data/nasa-adapt.json')

function fixture(length = 80) {
  return Array.from({ length }, (_, i) => ({
    t: i / 2,
    E240: 24,
    E242: 23.94,
    E265: 120,
    E281: 23.4,
    IT240: 17,
    IT267: 2.4,
    IT281: 2.4,
    ST516: 900,
    ESH244A: 1,
    ISH236: 1,
  }))
}

test('ADAPT detector ignores labels, unsupported fields, isolated spikes and asynchronous readings', () => {
  const frames = fixture()
  frames[35].E281 = 0
  frames[36].E281 = NaN
  frames[37].E281 = 0
  frames[38].IT240 = 100
  frames[39].IT240 = 100
  delete frames[39].ST516
  frames[40].IT240 = 100
  frames[41].faultInjection = { component: 'IT240', time: 20 }
  assert.equal(analyze(frames).alarm, null)
  assert.equal(analyze(frames).aligned, 78)
  assert.throws(() => analyze(frames.slice(20)), /Insufficient/)
  assert.throws(() => analyze(frames.reverse()), /ordered/)
})

test('ADAPT confirms a sustained difference without future data or a change to the fitted reference', () => {
  const frames = fixture()
  for (const row of frames.slice(40)) row.E240 += 0.26
  const report = analyze(frames)
  assert.equal(analyze(frames, false).alarm, null)
  assert.deepEqual(report.alarm, { timeS: 20.5, channel: 'E240 − E242' })
  assert.equal(analyze(frames.slice(0, 41)).alarm, null)
  assert.deepEqual(analyze(frames.slice(0, 42)).alarm, report.alarm)
  assert.ok(report.timeline.at(-1)[1] > 1)
})

test('ADAPT handles duplicate times and an unloaded DC branch', () => {
  const frames = fixture()
  for (const row of frames) row.IT281 = 0
  frames[50].IT240 = 20
  frames[51].IT240 = 20
  frames[51].t = frames[50].t
  const { alarm, timeline } = analyze(frames)
  assert.equal(alarm, null)
  assert.ok(timeline.every(([, score]) => Number.isFinite(score)))
})

test('ADAPT summary accounts for every run and confirms first alarm time from each replay', () => {
  assert.deepEqual([sample.runs, competition.runs], [39, 152])
  assert.deepEqual([competition.faults, competition.nominal, competition.aligned], [132, 20, 72911])
  assert.deepEqual([competition.monitor.timely, competition.baseline.timely], [90, 86])
  assert.equal(competition.monitor.falseAlarms, 1)
  assert.equal(competition.groups.drift.monitor.timely, 5)
  for (const s of [sample, competition]) {
    assert.equal(s.runs, s.faults + s.nominal)
    for (const key of ['monitor', 'baseline']) {
      const alg = s[key]
      assert.equal(s.nominal, alg.falseAlarms + alg.quiet)
      assert.equal(s.faults, alg.early + alg.misses + alg.timely + alg.late)
      for (const k of ['early', 'misses', 'timely', 'late'])
        assert.equal(alg[k], s.groups.drift[key][k] + s.groups.other[key][k])
    }
    assert.equal(s.example.timeline.find(([, score]) => score >= 1)[0], s.example.alarmS)
  }
})

function recording(annotation = '') {
  const lines = [
    "scenarioInfo @0 scenarioName = 'Exp_1000_pb_ADAPT-Lite', system = 'ADAPT-Lite', systemVersion = 'DXC10', scenarioLength = 40000;",
  ]
  for (const { t, ...inputs } of fixture()) {
    if (t >= 24) inputs.IT240 += 0.8
    const terms = Object.entries(inputs).map(([k, x]) => k + ' = ' + x)
    lines.push('sensors @' + t * 1000 + ' { ' + terms.join(', ') + ',};')
  }
  if (annotation) lines.push(annotation)
  return lines.join('\r\n')
}
test('Local DXC parser keeps labels out of the decision and reports unmarked traces separately', () => {
  const { scenario } = require('../adapt-monitor.js')
  const note =
    "faultInjection @24000 isInjection = true, fault = { IT240 = Offset }, parameters = { Offset = ' 0.8' };"
  const report = scenario(recording(note))
  const blind = scenario(recording())
  assert.equal(report.id, 'Exp_1000')
  assert.equal(report.onsetS, 24)
  assert.equal(report.alarmS, 24.5)
  assert.equal(blind.onsetS, null)
  assert.equal(blind.alarmS, report.alarmS)
  assert.deepEqual(blind.timeline, report.timeline)
  assert.equal(scenario(recording(note.replace('@24000', '@28000'))).alarmS, 24.5)
  assert.throws(() => scenario(recording(note + '\n' + note)), /single-fault/)
  assert.throws(() => scenario(recording().replace('IT240 = 17', 'IT240 = 1e999')), /Invalid/)
  assert.throws(
    () => scenario(recording().replace('IT240 = 17', 'IT240 = 17, IT240 = 7')),
    /duplicate/
  )
  assert.throws(() => scenario(recording().replace('IT240 = 17', '__proto__ = 1')), /Unsupported/)
  assert.throws(() => scenario('x'.repeat(1048577)), /1 MiB/)
})
