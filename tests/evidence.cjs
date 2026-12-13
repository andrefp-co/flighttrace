'use strict'
const fs = require('node:fs')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const load = (path, key) => vm.runInNewContext(fs.readFileSync(path, 'utf8') + ';' + key)
const { records, totals } = load('data/alfa-results.js', 'alfa')
const nasa = load('data/nasa-results.js', 'nasa')
const model = load('data/model.js', 'onsetModel')
const predict = require('../predict')
const events = records.filter((r) => r.onset != null)
assert.equal(events.length, 36)
assert.equal(records.length, 46)
for (const [name, summary] of Object.entries(totals)) {
  const count = (list, k, w) =>
    list.filter((r) => r[name].slice(0, k).some((p) => Math.abs(p - r.onset) <= w)).length
  assert.equal(count(events, 3, 2), summary.hits)
  console.log(
    name,
    '±1, 2, 3 s',
    [1, 2, 3].map((w) => count(events, 3, w)),
    'engine',
    count(
      events.filter((r) => r.id.includes('engine')),
      3,
      2
    ),
    'top one',
    count(events, 1, 2)
  )
}
const sum = (a) => a.reduce((s, x) => s + x, 0)
for (const key of ['global', 'ordered', 'sorted']) {
  let n = sum(nasa.train)
  for (const split of ['test', 'stress']) {
    const { matrix, macroF1 } = nasa[key][split]
    n += sum(matrix.flat())
    const f =
      sum(matrix.map((row, i) => (2 * row[i]) / (sum(row) + sum(matrix.map((r) => r[i]))))) / 4
    assert.ok(Math.abs(f - macroF1) < 1e-12)
  }
  assert.equal(n, 99837)
}
const header = 'time_s,airspeed_mps,groundspeed_mps,throttle,climb_mps'
assert.throws(() => predict(header + '\n1,2,3,70,5', model))
assert.throws(() => predict(header + '\n1,2,3,0,5\n2,2,3,0,5', model))
if (process.argv[2]) {
  const signals = JSON.parse(fs.readFileSync(process.argv[2]))[0].signals
  const csv = [
    header,
    ...signals.airspeed.t.map((t, i) =>
      [t, ...Object.values(signals).map((c) => c.v[i])].join(',')
    ),
  ].join('\n')
  const { scores } = predict(csv, model)
  const python = [0.07629556, 0.01511416, 0.02974213, 0.01487106, 0.07674067]
  python.forEach((v, i) => assert.ok(Math.abs(scores[i].score - v) < 1e-8))
}
