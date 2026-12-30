#!/usr/bin/env node
'use strict'
// One-command local comparison of the pinned 90 and current XR code.
// CPU time never stands in for watts. Only Apple's fixed sampler uses sudo.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const { setTimeout: sleep } = require('node:timers/promises')
const { withReference } = require('./reference92.cjs')
const { create } = require('../api/thermal89.cjs')
const meter = require('./energy90.cjs')
const work = require('./workload92.cjs')
const order = ['v90', 'v92', 'v92', 'v90']
const root = path.resolve(__dirname, '..')
const tasks = ['first', 'edit']

function requirePlatform(measure, env = process) {
  if (measure && (env.platform !== 'darwin' || env.arch !== 'arm64'))
    throw Error(
      'Physical Apple Silicon and native ARM64 Node are required. Use --check for timings only.'
    )
  if (env.platform === 'darwin' && env.getuid() === 0)
    throw Error('Do not run the benchmark or Node with sudo.')
  if (measure && (!env.stdin.isTTY || !env.stderr.isTTY))
    throw Error('Run directly in Terminal. Do not pipe credentials.')
}

function nominal(reading, expected) {
  if (reading?.level !== 'nominal' || typeof reading.lowPower !== 'boolean')
    throw Error('Cooling hold. A Mac reporting nominal thermal pressure is required.')
  if (expected !== undefined && reading.lowPower !== expected)
    throw Error('Low Power Mode changed. Hold this comparison.')
  return reading.lowPower
}
async function probe(expected) {
  if (process.platform !== 'darwin') return null
  return nominal(await create().read(), expected)
}
async function guarded(lowPower, workload) {
  const ctl = new AbortController()
  let pending
  const check = () => {
    if (!pending)
      pending = probe(lowPower)
        .catch((e) => ctl.abort(e))
        .finally(() => {
          pending = undefined
        })
    return pending
  }
  await check()
  ctl.signal.throwIfAborted()
  const timer = process.platform === 'darwin' ? setInterval(check, 1800) : undefined
  try {
    const result = await workload(ctl.signal)
    await check()
    ctl.signal.throwIfAborted()
    return result
  } catch (e) {
    throw ctl.signal.reason || e
  } finally {
    clearInterval(timer)
    ctl.abort()
  }
}

function plan(task, pilots) {
  assert.ok(tasks.includes(task))
  assert.deepEqual(
    pilots.map((p) => p.mode),
    ['v90', 'v92']
  )
  const rates = pilots.map((p) => p.ms / p.operations)
  assert.ok(rates.every((r) => Number.isFinite(r) && r > 0))
  const quantum = task === 'edit' ? 2 : 1
  const operations = quantum * Math.ceil(2250 / Math.min(...rates) / quantum)
  const expected = operations * Math.max(...rates)
  const intervals = Math.max(20, Math.ceil((1550 + 1.55 * expected) / 200))
  if (intervals > 80 || operations > (task === 'edit' ? 2048 : 64))
    throw Error('Trial would exceed the bounded sample window. Retry on a quiet Mac.')
  return { operations, intervals }
}

function summarize(task, rows, measure) {
  assert.deepEqual(
    rows.map((r) => r.mode),
    order
  )
  for (const r of rows) {
    assert.ok(
      Number.isSafeInteger(r.operations) && r.operations > 0 && r.operations === rows[0].operations
    )
    assert.ok(Number.isFinite(r.ms) && r.ms > 0)
    assert.equal(r.numbers, r.operations * (task === 'first' ? 11320 : 44518))
    if (task === 'edit') {
      assert.equal(r.operations % 2, 0)
      assert.equal(r.avoided, (r.mode === 'v90' ? 0 : 1000) * r.operations)
    }
    if (measure) {
      assert.ok(Number.isFinite(r.cpuJ) && r.cpuJ > 0 && Number.isFinite(r.gpuJ) && r.gpuJ >= 0)
      assert.equal(r.joulesPerResult, (r.cpuJ + r.gpuJ) / r.operations)
    }
  }
  const mean = (mode) =>
    rows.filter((r) => r.mode === mode).reduce((s, r) => s + r.ms / r.operations, 0) / 2
  const v90 = mean('v90'),
    v92 = mean('v92')
  const joules = measure ? meter.compare(rows, 'v90', 'v92') : null
  if (joules) {
    joules.finding = joules.pairsPct.every((p) => p >= 5)
      ? 'Lower in both pairs by at least 5%'
      : joules.pairsPct.every((p) => p <= -5)
        ? 'Higher in both pairs by at least 5%'
        : 'Inconclusive across both pairs'
  }
  return { msPerResult: { v90, v92, ratio: v90 / v92 }, joules, rows }
}

async function testTask(task, roots, oracle, lowPower, measure) {
  const raw = async (run) => run()
  const execute = (mode, n, wrap = raw) =>
    guarded(lowPower, (signal) =>
      work.execute(task, roots[mode], mode, oracle, n, signal, (run) => wrap(run, signal))
    )
  let operations = task === 'first' ? 1 : 12,
    intervals
  if (measure) {
    const pilots = []
    for (const mode of order.slice(0, 2)) {
      await sleep(700)
      pilots.push(await execute(mode, task === 'first' ? 2 : 24))
    }
    ;({ operations, intervals } = plan(task, pilots))
    console.error(
      'Each block covers ' +
        operations +
        ' verified ' +
        (task === 'first' ? 'first reviews' : 'late flight edits') +
        '.'
    )
    console.error('Four samples via /usr/bin/sudo ' + meter.sampleArgs(intervals).join(' '))
  }
  const rows = []
  for (const [i, mode] of order.entries()) {
    if (!measure) {
      const { start, end, ...row } = await execute(mode, operations)
      rows.push(row)
      continue
    }
    await sleep(1400)
    const label = task === 'first' ? 'First review' : 'Late control edit'
    console.error(label + ' · ' + (i + 1) + '/4 · ' + mode)
    const row = await execute(mode, operations, async (run, signal) => {
      let trial
      const reading = await meter.sample(async () => {
        await probe(lowPower)
        await sleep(220, undefined, { signal })
        trial = await run()
        return trial
      }, intervals)
      return {
        ...reading,
        numbers: trial.numbers,
        ...(task === 'edit' ? { avoided: trial.avoided } : {}),
      }
    })
    rows.push(row)
    console.error(row.joulesPerResult.toFixed(6) + ' J/result')
  }
  return summarize(task, rows, measure)
}

async function run(measure) {
  requirePlatform(measure)
  const lowPower = await probe()
  if (measure)
    console.error(
      'Eight bounded blocks use Apple powermetrics. The benchmark remains unprivileged. Close other workloads and keep power conditions steady. Control-C stops the test.'
    )
  return withReference(root, async (reference) => {
    const roots = { v90: reference, v92: root }
    const oracle = await work.controls(reference)
    const results = {}
    for (const task of tasks) results[task] = await testTask(task, roots, oracle, lowPower, measure)
    return {
      schema: 'flighttrace.mac-energy.92',
      at: new Date().toISOString(),
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      chip: os.cpus()[0]?.model,
      os: os.release(),
      thermal:
        lowPower === null
          ? null
          : { lowPower, pressure: 'Nominal at checks before, during and after blocks' },
      measured: measure,
      source: work.source,
      parts: 96,
      triangles: 520842,
      scope: {
        baseline:
          'Pinned 90 subset. Untimed direct 90 controls disable Continuum. Every timed result field must match.',
        first:
          'Fresh process per review including launch, source loading, geometry checks, transfer, exit and all 11,320 numerical comparisons. Disk cache may be warm.',
        edit: 'A prepared 12 s gust simulation alternates roll pulses at 10.20 s. Each timed new edit includes comparisons against all 1,201 reference samples. Excludes initial setup and warmup.',
        energy: measure
          ? 'Device-wide CPU + GPU estimates from powermetrics, including background work, with no idle subtraction. Excludes display and wall power. No per-process measurement.'
          : 'No energy measurement. Timings alone cannot establish savings.',
      },
      results,
    }
  })
}
async function main() {
  const arg = process.argv[2]
  if (process.argv.length !== 3 || !['--measure', '--check'].includes(arg))
    throw Error('Use node tools/mac92.cjs --check or --measure')
  const measure = arg === '--measure'
  const report = await run(measure)
  const data = JSON.stringify(report, null, 2) + '\n'
  if (!measure) {
    process.stdout.write(data)
    return
  }
  const name = 'FlightTrace-92-Energy-' + report.at.replace(/[.:]/g, '-') + '.json'
  fs.writeFileSync(name, data, { flag: 'wx', mode: 0o600 })
  console.log('Saved ' + name)
  for (const [k, label] of [
    ['first', 'First XR review'],
    ['edit', 'Late flight edit'],
  ]) {
    const j = report.results[k].joules
    console.log(
      label +
        ' · 90 ' +
        j.baselineJ.toFixed(6) +
        ' J · 92 ' +
        j.candidateJ.toFixed(6) +
        ' J · ' +
        Math.abs(j.savingsPct).toFixed(1) +
        '% ' +
        (j.savingsPct >= 0 ? 'lower' : 'higher') +
        ' · ' +
        j.finding
    )
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
module.exports = { plan, nominal, summarize, requirePlatform }
