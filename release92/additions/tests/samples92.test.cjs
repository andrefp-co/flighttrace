'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { recompute } = require('../tools/confirm92.cjs')
const { summarize } = require('../tools/mac92.cjs')
const { source } = require('../tools/workload92.cjs')
const meter = require('../tools/energy90.cjs')

// These artificial, constant-power bins exercise only the arithmetic.
function fixture() {
  const results = {}
  for (const task of ['first', 'edit']) {
    const edit = task === 'edit'
    const operations = edit ? 100 : 8
    const rows = ['v90', 'v92', 'v92', 'v90'].map((mode) => {
      const cpu = mode === 'v90' ? 1000 : 700
      const samples = Array.from({ length: 20 }, (_, i) => ({
        begin: 200 * i,
        end: 200 * i + 200,
        cpu,
        gpu: 100,
      }))
      return {
        ...meter.integrate({ samples, jitter: 12 }, { start: 410, end: 2600, operations, mode }),
        numbers: (edit ? 44518 : 11320) * operations,
        avoided: edit && mode === 'v92' ? 1000 * operations : 0,
      }
    })
    results[task] = summarize(task, rows, true)
  }
  return {
    schema: 'flighttrace.mac-energy.92',
    measured: true,
    source,
    at: '2026-12-30T00:00:00Z',
    platform: 'darwin',
    arch: 'arm64',
    parts: 96,
    triangles: 520842,
    chip: 'Synthetic fixture',
    thermal: { lowPower: false, pressure: 'Nominal at checks before, during and after blocks' },
    results,
  }
}
test('92 synthetic energy windows round-trip through arithmetic review', () => {
  const raw = JSON.parse(JSON.stringify(fixture()))
  const out = recompute(raw)
  assert.equal(out.reportedM2, false)
  assert.ok(Math.abs(out.first.baselineJ - (1.1 * 2.19) / 8) < 1e-12)
  assert.ok(Math.abs(out.edit.candidateJ - (0.8 * 2.19) / 100) < 1e-12)
})
test('92 record rejects timing-only runs, altered figures, incorrect work, damaged samples and reordered trials', () => {
  const changes = [
    (x) => (x.measured = false),
    (x) => (x.parts = 95),
    (x) => (x.source = 'bad'),
    (x) => (x.thermal.pressure = 'unknown'),
    (x) => x.results.first.joules.savingsPct++,
    (x) => (x.results.first.joules.pairsPct[0] = NaN),
    (x) => x.results.edit.msPerResult.v92++,
    (x) => x.results.edit.rows[1].numbers--,
    (x) => x.results.edit.rows[0].rows.pop(),
    (x) => x.results.first.rows[0].rows[0].cpuMw++,
    (x) => (x.results.first.rows[2].arrivalJitterMs = 101),
    (x) => (x.results.first.rows[3].rows[2].ms = -1),
    (x) => (x.results.first.rows[0].mode = 'v92'),
  ]
  for (const change of changes) {
    const x = fixture()
    change(x)
    assert.throws(() => recompute(x), /held/)
  }
})
