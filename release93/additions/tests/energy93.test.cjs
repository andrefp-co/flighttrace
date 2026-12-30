'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const { choose, nominal, summarize, plan } = require('../tools/energy93.cjs')
const { linux, parseLog, interpolate } = require('../tools/meters93.cjs')
const { recompute } = require('../tools/confirm93.cjs')
const work = require('../tools/workload93.cjs')
const { withReference } = require('../tools/reference92.cjs')

test('93 host selection requires native terminal consent, keeps CPU time separate and never elevates Node', async () => {
  const mac = {
    platform: 'darwin',
    arch: 'arm64',
    getuid: () => 501,
    stdin: { isTTY: true },
    stderr: { isTTY: true },
  }
  const silent = async () => {
    throw Error('unexpected prompt')
  }
  assert.equal((await choose([], mac, async () => false)).kind, 'timing')
  assert.equal((await choose([], mac, async () => true)).kind, 'powermetrics')
  assert.equal((await choose(['--check'], mac, silent)).kind, 'timing')
  await assert.rejects(choose(['--measure'], { ...mac, stdin: {} }))
  await assert.rejects(choose([], { ...mac, getuid: () => 0 }, silent))
  const pc = { platform: 'win32' }
  assert.equal((await choose([], pc, silent)).kind, 'timing')
  await assert.rejects(choose(['--measure'], pc, silent))
  await assert.rejects(choose(['--external'], pc))
  const host = { platform: 'linux' }
  const missing = () => {
    throw Error('denied')
  }
  assert.equal((await choose([], host, silent, missing)).kind, 'timing')
  await assert.rejects(choose(['--measure'], host, silent, missing))
  assert.equal((await choose([], host, silent, () => ({ kind: 'powercap' }))).kind, 'powercap')
  assert.throws(() => nominal({ level: 'fair', lowPower: true }))
  assert.throws(() => nominal({ level: 'nominal', lowPower: true }, false))
  assert.equal(
    plan('edit', [
      { mode: 'v90', ms: 22, operations: 1 },
      { mode: 'v93', ms: 10, operations: 1 },
    ]).operations,
    226
  )
})

test(
  '93 simulated Linux packages exclude nested cores and duplicate drivers, fail closed on resets or loss',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flighttrace-rapl-'))
    t.after(() => fs.rmSync(dir, { force: true, recursive: true }))
    function zone(name, label) {
      const z = path.join(dir, name)
      fs.mkdirSync(z, { recursive: true })
      fs.writeFileSync(path.join(z, 'name'), label)
      fs.writeFileSync(path.join(z, 'max_energy_range_uj'), '500000000')
      const set = (val) => fs.writeFileSync(path.join(z, 'energy_uj'), String(val))
      set(1000000)
      return set
    }
    const a = zone('intel-rapl/intel-rapl:0', 'package-0'),
      b = zone('intel-rapl/intel-rapl:1', 'package-1')
    zone('intel-rapl:0:1', 'dram')
    zone('intel-rapl:4', 'psys')
    zone('intel-rapl-mmio:0', 'package-0')
    const sensor = linux(dir)
    const r = await sensor.sample(async () => {
      a(2000000)
      b(4000000)
      return { operations: 2, ms: 1 }
    })
    assert.equal(r.packages.length, 2)
    assert.equal(r.packageJ, 4)
    assert.equal(r.joulesPerResult, 2)
    await assert.rejects(
      sensor.sample(async () => {
        a(0)
        return { ms: 0 }
      })
    )
    await assert.rejects(
      sensor.sample(async () => {
        b('nan')
        return { ms: 0 }
      })
    )
    assert.throws(() => linux(dir))
  }
)

test('93 external log integrates real interval endpoints only and rejects invalid coverage', () => {
  const trial = { epochMs: 1700000000050, endEpochMs: 1700000000250, ms: 200 }
  const input = 'epochMs,joules\r\n1700000000000,0\r\n1700000000100,2\r\n1700000000300,6\r\n'
  const data = parseLog(input + '1700')
  assert.equal(interpolate(data, trial).wallJ, 4)
  assert.throws(() => parseLog(input + '1700000000400,1\n'))
  assert.throws(() => parseLog(input + '1700000000300,7\n'))
  assert.throws(() => interpolate(data.slice(0, 2), trial))
  assert.throws(() => interpolate([data[0], data[2]], trial))
  assert.throws(() => interpolate(data, { ...trial, ms: 1000 }))
})
function mockReport(kind) {
  const darwin = kind === 'powermetrics'
  const out = {
    schema: 'flighttrace.energy.93',
    workload: 'review-flight',
    method: kind,
    source: work.source,
    parts: 96,
    triangles: 520842,
    at: new Date().toISOString(),
    platform: darwin ? 'darwin' : 'linux',
    arch: darwin ? 'arm64' : 'x64',
    thermal: darwin
      ? { pressure: 'Nominal at checks before, during and after blocks', lowPower: false }
      : null,
    measured: kind !== 'timing',
    results: {},
  }
  let epochMs = 1700000000000,
    energy = 0
  for (const task of ['first', 'edit']) {
    const records = ['v90', 'v93', 'v93', 'v90'].map((mode) => {
      epochMs += 2000
      const k = mode === 'v90' ? 2 : 1
      const r = {
        mode,
        operations: 2,
        cpuMs: 1000,
        ms: 1200,
        numbers: task === 'first' ? 22640 : 89036,
        epochMs,
        endEpochMs: epochMs + 1200,
        joulesPerResult: kind === 'timing' ? null : 3 * k,
      }
      if (task === 'edit') r.avoided = k === 2 ? 0 : 2000
      if (darwin)
        Object.assign(r, {
          cpuJ: 6 * k,
          gpuJ: 0,
          arrivalJitterMs: 10,
          rows: Array.from({ length: 6 }, () => ({ ms: 200, cpuMw: 5000 * k, gpuMw: 0 })),
        })
      if (kind === 'external')
        Object.assign(r, {
          wallJ: 6 * k,
          samples: Array.from({ length: 7 }, (_, i) => ({
            ms: epochMs + i * 200,
            j: energy + i * k,
          })),
        })
      if (kind === 'powercap')
        Object.assign(r, {
          packageJ: 6 * k,
          packages: [
            {
              driver: 'amd-rapl',
              label: 'package-0',
              range: 1e9,
              before: energy * 1e6,
              after: (energy + 6 * k) * 1e6,
              checks: [(energy + 3 * k) * 1e6],
            },
          ],
        })
      energy += 6 * k
      return r
    })
    out.results[task] = summarize(task, records, kind)
  }
  return out
}
for (const kind of ['timing', 'powercap', 'external', 'powermetrics']) {
  test(
    '93 arithmetic recheck rejects altered ' + kind + ' readings, counts, ordering and totals',
    () => {
      const valid = mockReport(kind)
      const summary = recompute(valid)
      assert.equal(summary.edit.joules?.savingsPct ?? null, kind === 'timing' ? null : 50)
      for (const tweak of [
        (g) => {
          g.rows[0].numbers--
        },
        (g) => {
          g.rows[1].mode = 'v90'
        },
        (g) => {
          g.cpuMsPerResult.v93++
        },
        (g) => {
          g.rows[0].joulesPerResult = 0
        },
        (g) => {
          const r = g.rows[0]
          if (kind === 'powercap') r.packages[0].checks[0] = 1e8
          else if (kind === 'external') r.samples[1].j = -1
          else if (kind === 'powermetrics') r.rows[0].cpuMw = 1
          else g.joules = { savingsPct: 90 }
        },
      ]) {
        const bad = structuredClone(valid)
        tweak(bad.results.edit)
        assert.throws(() => recompute(bad))
      }
    }
  )
}
test('93 timed processes with pinned 90 and current solver each reproduce every reviewed XR value and edited gust sample', async () => {
  const root = path.resolve(__dirname, '..')
  let temp
  await withReference(root, async (prior) => {
    temp = prior
    const oracle = await work.controls(prior)
    const ctl = new AbortController()
    const plain = (launch) => launch()
    for (const [mode, dir] of [
      ['v90', prior],
      ['v93', root],
    ]) {
      const review = await work.execute('first', dir, mode, oracle, 1, ctl.signal, plain)
      assert.ok(review.cpuMs > 0 && review.ms > 0)
      assert.equal(review.numbers, 11320)
      const edit = await work.execute('edit', dir, mode, oracle, 2, ctl.signal, plain)
      assert.ok(edit.cpuMs > 0 && edit.ms > 0)
      assert.equal(edit.numbers, 89036)
      assert.equal(edit.avoided, mode === 'v90' ? 0 : 2000)
    }
    oracle.review.dense[0].fixtureMismatch = true
    await assert.rejects(
      work.execute('first', root, 'v93', oracle, 1, ctl.signal, plain),
      /field count|field/
    )
    ctl.abort()
    await assert.rejects(work.execute('edit', root, 'v93', oracle, 2, ctl.signal, plain))
  })
  assert.ok(temp && !fs.existsSync(temp))
})

test('93 design meter requires whole 110-edit sweeps and every verified field and receipt', () => {
  const record = mockReport('powercap')
  record.workload = 'design'
  const rows = record.results.first.rows
  for (const row of rows) {
    Object.assign(row, {
      operations: 110,
      numbers: 1253412,
      values: 1386881,
      receipts: 110,
      joulesPerResult: row.packageJ / 110,
    })
  }
  record.results = { sweep: summarize('sweep', rows, 'powercap') }
  assert.equal(recompute(record).sweep.joules.savingsPct, 50)
  for (const k of ['values', 'numbers', 'receipts', 'operations']) {
    const bad = structuredClone(record)
    bad.results.sweep.rows[3][k]--
    assert.throws(() => recompute(bad))
  }
  const sizing = plan('sweep', [
    { mode: 'v90', ms: 1450, operations: 110 },
    { mode: 'v93', ms: 900, operations: 110 },
  ])
  assert.equal(sizing.operations, 330)
})
