'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { choose, plan, summarize } = require('../tools/energy94.cjs')
const { recompute } = require('../tools/confirm94.cjs')
const work = require('../tools/workload94.cjs')

test('94 no sensor or interactive permission means no measured result', async () => {
  for (const host of [
    { platform: 'linux' },
    { platform: 'darwin', arch: 'arm64', getuid: () => 501, stdin: { isTTY: false } },
    { platform: 'win32' },
  ]) {
    const call = (arg) =>
      choose(
        [arg],
        host,
        async () => false,
        () => {
          throw Error('no counters')
        }
      )
    assert.equal((await call('--check')).kind, 'timing')
    assert.equal((await call('--auto')).kind, 'timing')
    await assert.rejects(call('--measure'))
  }
  await assert.rejects(choose(['--measure'], { platform: 'darwin', getuid: () => 0 }), /sudo/)
})
test('94 design energy uses whole 110-edit sweeps and bounded capture windows', () => {
  const planFor = (a, b) =>
    plan('sweep', [
      { mode: 'v93', ms: a, operations: 110 },
      { mode: 'v94', ms: b, operations: 110 },
    ])
  assert.equal(planFor(1450, 900).operations, 330)
  assert.throws(() => planFor(22000, 9))
  assert.throws(() => planFor(0, 1000))
})
// Synthetic interval fixtures exercise meter parsing and arithmetic only.
function fixture(kind) {
  const darwin = kind === 'powermetrics',
    timing = kind === 'timing'
  const frames = ['v93', 'v94', 'v94', 'v93'].map((mode, i) => {
    const j = mode === 'v93' ? 12 : 6
    const start = 1700000000000 + i * 3000
    const r = {
      mode,
      operations: 110,
      numbers: 1253412,
      values: 1386881,
      receipts: 110,
      epochMs: start,
      endEpochMs: start + 1200,
      ms: 1200,
      cpuMs: 900,
      joulesPerResult: timing ? null : j / 110,
    }
    if (darwin)
      Object.assign(r, {
        cpuJ: j,
        gpuJ: 0,
        arrivalJitterMs: 20,
        rows: Array.from({ length: 6 }, () => ({
          ms: 200,
          cpuMw: j === 12 ? 10000 : 5000,
          gpuMw: 0,
        })),
      })
    if (kind === 'powercap')
      Object.assign(r, {
        packageJ: j,
        packages: [
          {
            label: 'package-0',
            driver: 'amd-rapl',
            range: 1e9,
            before: i * 20e6,
            after: i * 20e6 + j * 1e6,
            checks: [i * 20e6 + 1e6],
          },
        ],
      })
    if (kind === 'external')
      Object.assign(r, {
        wallJ: j,
        samples: Array.from({ length: 7 }, (_, k) => ({
          ms: start + k * 200,
          j: i * 20 + k * (j / 6),
        })),
      })
    return r
  })
  return {
    schema: 'flighttrace.energy.94',
    workload: 'design',
    method: kind,
    source: work.source,
    parts: 96,
    triangles: 520842,
    at: new Date().toISOString(),
    platform: darwin ? 'darwin' : 'linux',
    arch: darwin ? 'arm64' : 'x64',
    measured: !timing,
    thermal: darwin
      ? { lowPower: false, pressure: 'Nominal at checks before, during and after blocks' }
      : null,
    results: { sweep: summarize('sweep', frames, kind) },
  }
}
for (const kind of ['timing', 'powercap', 'powermetrics', 'external']) {
  test('94 ' + kind + ' rejects inconsistent totals, samples and workloads', () => {
    const good = fixture(kind)
    const result = recompute(good)
    if (kind === 'timing') assert.equal(result.sweep.joules, null)
    else {
      assert.equal(result.sweep.joules.savingsPct, 50)
      assert.equal(result.sweep.joules.baseline, 'v93')
      assert.equal(result.sweep.joules.candidate, 'v94')
    }
    for (const damage of [
      (r) => r.numbers--,
      (r) => r.values--,
      (r) => r.operations--,
      (r) => r.receipts--,
      (r) => (r.epochMs += 200),
      (r) => (r.mode = 'v94'),
      (r) => (r.joulesPerResult = 100),
      (r) => {
        if (kind === 'powercap') r.packages[0].checks[0] = 1e9
        else if (kind === 'powermetrics') r.rows[1].cpuMw = 0
        else if (kind === 'external') r.samples[4].ms += 100
        else r.cpuMs = 1
      },
    ]) {
      const bad = structuredClone(good)
      damage(bad.results.sweep.rows[0])
      assert.throws(() => recompute(bad))
    }
  })
}
test('94 checked work accepts different reuse counts only with the same receipt and numerical output', () => {
  const a = {
    triangles: 520842,
    data: { section: [0, 1] },
    receipt: {
      status: 'pass',
      changed: ['P1'],
      totalTriangles: 520842,
      coordinates: 2,
      scannedTriangles: 520842,
      reusedTriangles: 0,
    },
  }
  const b = structuredClone(a)
  b.receipt.scannedTriangles--
  b.receipt.reusedTriangles++
  assert.equal(work.checked(b, a).numbers, 2)
  for (const damage of [
    (r) => (r.receipt.status = 'hold'),
    (r) => r.receipt.scannedTriangles--,
    (r) => r.receipt.coordinates--,
    (r) => (r.receipt.changed[0] = 'P2'),
    (r) => (r.data.section[0] = -0),
  ]) {
    const bad = structuredClone(b)
    damage(bad)
    assert.throws(() => work.checked(bad, a))
  }
})
