'use strict'
const assert = require('node:assert/strict'),
  test = require('node:test')
const I = require('../isolation')
const C = require('../compute')
const demo = require('../teton-project.json')
const ft = require('../api/flighttrace.cjs')
const csv = 't,current_a,bus_v,pack_v\n0,2,23.84,23.88\n0.04,2,23.84,23.96'
const tick = (t, battery, errors = 0) =>
  JSON.stringify({
    t,
    trust: { battery },
    diagnosis: { nominal: 1 },
    health: { bad_samples: errors, contained_errors: 0 },
    level: 'NORMAL',
    actions: ['IGNORE'],
  })
test('Teton counterexample in the real constant-power solver and complete monitor replay', () => {
  const simulate = (resistance, harness) =>
    C.circuit({ ...demo.workspace.bus, harness, resistance }, demo.rows, C.firmware).data
  const a = simulate(60, 20),
    b = simulate(20, 60)
  const peak = a.reduce((p, r) => (r.current > p.current ? r : p))
  assert.equal(a.length, 601)
  assert.equal(a.filter((r) => r.values.warning).length, 199)
  assert.equal(a.find((r) => r.values.warning).t.toFixed(1), '13.2')
  assert.equal(peak.t.toFixed(1), '41.8')
  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i].bus_v, b[i].bus_v)
    assert.equal(a[i].current, b[i].current)
    assert.ok(Math.abs(b[i].pack_v - a[i].pack_v - a[i].current * 0.04) < 1e-9)
  }
  const plan = ft.run('isolation', { current: peak.current })
  assert.equal(plan.gap.toFixed(3), '91.486')
  assert.equal(plan.choice, 'pack')
  assert.equal(plan.tests.find((t) => t.id === 'bus').bits, 0)
  assert.ok(plan.coverage)
  assert.equal(I.plan({ current: 2, error: 40 }).coverage, false)
  assert.equal(I.plan({ current: 2, error: 40, pathError: 5, minutes: { path: 1 } }).choice, 'path')
  assert.equal(I.plan({ current: 2, a: 20, b: 20 }).choice, null)
  assert.equal(I.plan({ current: 0, error: 0 }).choice, null)
  assert.throws(() => I.plan({ current: 1, error: -1 }))
})
test('A saved revision loses coverage if both independent observations become unavailable', () => {
  const baseline = {
    schema: 'SWORT-isolation-1',
    settings: { current: 2, a: 20, b: 60, total: 80 },
  }
  const candidate = {
    ...baseline,
    settings: { ...baseline.settings, available: { pack: false, path: false } },
  }
  assert.equal(ft.run('coverage', { before: baseline, after: candidate }).lost, true)
  candidate.settings.a = 30
  assert.equal(I.compare(baseline, candidate).comparable, false)
  assert.throws(() => I.compare({}, candidate))
})
test('Linked native log gates only causal clock-aligned evidence, with explicit abstention', () => {
  assert.equal(I.evidence({ csv }).verdict, 'inconsistent')
  assert.equal(I.evidence({ csv, error: 100 }).verdict, 'ambiguous')
  const jsonl = [tick(0, 0.9), tick(0.04, 0.5)].join('\n')
  assert.equal(ft.run('csia', { jsonl }).count, 2)
  const result = ft.run('isolation', { csv, jsonl })
  assert.equal(result.verdict, 'A')
  assert.equal(result.reasons.trust, 1)
  assert.equal(
    I.evidence({ csv, jsonl: tick(0.02, 0.9) + '\n' + tick(0.03, 0.9, 1) }).verdict,
    'insufficient'
  )
  assert.equal(I.evidence({ csv: csv.replace('0.04,2', '1.21,2'), jsonl }).reasons.unpaired, 1)
  assert.throws(() => I.csia(tick(0, 1) + '\n' + tick(0, 0.9)))
  assert.throws(() => I.csia(tick(0, 1) + '\n' + tick(0.1, 9)))
  assert.throws(() => I.history(csv.replace('23.84', '')))
  assert.throws(() => I.history(csv.replace('23.84', 'NaN')))
  assert.throws(() => I.history(csv.replace('0.04', '0')))
  const shifted =
    't,current_a,bus_v,pack_v\n' +
    Array.from({ length: 12 }, (_, i) => [i, 1, 4, i > 4 ? 4.03 : 4.02].join(',')).join('\n')
  const d = I.track(shifted, 20, 5)
  assert.equal(d.frozen, 7)
  assert.equal(d.first, 5)
  assert.ok(Math.abs(d.last.prior - 20) < 1e-8)
})
test('Public build excludes state logs and does not pass through action fields', () => {
  const files = require('../tools/public-assets.json')
  assert.equal(
    files.some((name) => /\.jsonl$|csia.*\.json$/i.test(name)),
    false
  )
  const playback = I.csia(tick(0, 1) + '\n' + tick(1, 0.5))
  assert.equal(playback.summary.gaps, 1)
  assert.ok(!JSON.stringify(playback).includes('IGNORE'))
})
