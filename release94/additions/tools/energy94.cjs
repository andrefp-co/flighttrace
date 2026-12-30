#!/usr/bin/env node
'use strict'
// Compare the same checked XR workload in 93 and 94, offline.
// CPU time never stands in for watts. Only Apple's fixed sampler uses sudo.
const fs = require('node:fs')
const os = require('node:os')
const assert = require('node:assert/strict')
const { setTimeout: sleep } = require('node:timers/promises')
const { choose: select, nominal } = require('./energy93.cjs')
const { create } = require('../api/thermal89.cjs')
const meter = require('./energy90.cjs')
const work = require('./workload94.cjs')
const order = ['v93', 'v94', 'v94', 'v93']
const tasks = ['first', 'sweep']

const meters = require('./meters93.cjs')
async function choose(args, ...platform) {
  try {
    return await select(args, ...platform)
  } catch (e) {
    if (e.message.startsWith('Use node tools/energy93.cjs'))
      throw Error(
        'Use node tools/energy94.cjs [--edits | --first] [--check | --measure | --external meter.csv]'
      )
    throw e
  }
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
    ['v93', 'v94']
  )
  const rates = pilots.map((p) => p.ms / p.operations)
  assert.ok(rates.every((r) => Number.isFinite(r) && r > 0))
  const quantum = task === 'sweep' ? 110 : 1
  const operations = quantum * Math.ceil(2250 / Math.min(...rates) / quantum)
  const expected = operations * Math.max(...rates)
  const intervals = Math.max(20, Math.ceil((1550 + 1.55 * expected) / 200))
  if (intervals > 80 || operations > (task === 'first' ? 64 : 2048))
    throw Error('Trial would exceed the bounded sample window. Retry on a quiet computer.')
  return { operations, intervals }
}

function summarize(task, rows, kind) {
  assert.ok(tasks.includes(task))
  assert.ok(['timing', 'powermetrics', 'external', 'powercap'].includes(kind))
  const measure = kind !== 'timing'

  assert.deepEqual(
    rows.map((r) => r.mode),
    order
  )
  for (const r of rows) {
    assert.ok(
      Number.isSafeInteger(r.operations) && r.operations > 0 && r.operations === rows[0].operations
    )
    assert.ok(Number.isFinite(r.ms) && r.ms > 0)
    if (task === 'sweep') {
      assert.equal(r.operations % 110, 0)
      assert.equal(r.numbers, 1253412 * (r.operations / 110))
      assert.equal(r.values, 1386881 * (r.operations / 110))
      assert.equal(r.receipts, r.operations)
    } else assert.equal(r.numbers, r.operations * 11320)
    assert.ok(Number.isFinite(r.cpuMs) && r.cpuMs > 0)
    if (measure)
      assert.ok(r.ms >= 1200 && Number.isFinite(r.joulesPerResult) && r.joulesPerResult > 0)
    else assert.equal(r.joulesPerResult, null)
    if (kind === 'powercap') {
      assert.equal(r.packageJ, meters.packageTotals(r.packages))
      assert.equal(r.joulesPerResult, r.packageJ / r.operations)
      assert.deepEqual(
        r.packages.map((p) => [p.driver, p.label, p.range]),
        rows[0].packages.map((p) => [p.driver, p.label, p.range])
      )
    } else if (kind === 'external') {
      assert.equal(r.wallJ, meters.interpolate(r.samples, r).wallJ)
      assert.equal(r.joulesPerResult, r.wallJ / r.operations)
    } else if (kind === 'powermetrics') {
      assert.ok(Number.isFinite(r.cpuJ) && r.cpuJ > 0 && Number.isFinite(r.gpuJ) && r.gpuJ >= 0)
      assert.equal(r.joulesPerResult, (r.cpuJ + r.gpuJ) / r.operations)
    }
  }
  const mean = (mode, key = 'ms') =>
    rows.filter((r) => r.mode === mode).reduce((s, r) => s + r[key] / r.operations, 0) / 2
  const v93 = mean('v93'),
    v94 = mean('v94')
  const joules = measure ? meter.compare(rows, 'v93', 'v94') : null
  if (joules) {
    joules.finding = joules.pairsPct.every((p) => p >= 5)
      ? 'Lower in both pairs by at least 5%'
      : joules.pairsPct.every((p) => p <= -5)
        ? 'Higher in both pairs by at least 5%'
        : 'Inconclusive across both pairs'
  }
  const a = mean('v93', 'cpuMs'),
    b = mean('v94', 'cpuMs')
  return {
    cpuMsPerResult: { v93: a, v94: b, ratio: a / b },
    msPerResult: { v93, v94, ratio: v93 / v94 },
    joules,
    rows,
  }
}

async function testTask(task, oracle, lowPower, backend) {
  const measure = backend.kind !== 'timing'

  const raw = async (run) => run()
  const execute = (mode, n, wrap = raw) =>
    guarded(lowPower, (signal) =>
      work.execute(task, mode, oracle, n, signal, (run) => wrap(run, signal))
    )
  let operations = task === 'sweep' ? 110 : 1,
    intervals
  if (measure) {
    const pilots = []
    for (const mode of order.slice(0, 2)) {
      await sleep(700)
      pilots.push(await execute(mode, task === 'sweep' ? 110 : 2))
    }
    ;({ operations, intervals } = plan(task, pilots))
    console.error(
      'Each block covers ' +
        operations +
        ' verified ' +
        (task === 'sweep' ? 'design edits' : 'first reviews') +
        '.'
    )
    if (backend.kind === 'powermetrics')
      console.error('Four samples via /usr/bin/sudo ' + meter.sampleArgs(intervals).join(' '))
  }
  const rows = []
  for (const [i, mode] of order.entries()) {
    if (!measure) {
      const { start, end, ...row } = await execute(mode, operations)
      rows.push({ ...row, joulesPerResult: null })
      continue
    }
    await sleep(1400)
    const label = task === 'sweep' ? 'XR design edit' : 'First review'
    console.error(label + ' · ' + (i + 1) + '/4 · ' + mode)
    const row = await execute(mode, operations, async (run, signal) => {
      if (backend.kind !== 'powermetrics') {
        const { start, end, ...row } = await backend.sample(run)
        return row
      }
      let trial
      const reading = await meter.sample(async () => {
        await probe(lowPower)
        await sleep(220, undefined, { signal })
        trial = await run()
        return trial
      }, intervals)
      return {
        ...reading,
        cpuMs: trial.cpuMs,
        epochMs: trial.epochMs,
        endEpochMs: trial.endEpochMs,
        numbers: trial.numbers,
        ...(task === 'sweep' ? { values: trial.values, receipts: trial.receipts } : {}),
      }
    })
    rows.push(row)
    console.error(row.joulesPerResult.toFixed(6) + ' J/result')
  }
  return summarize(task, rows, backend.kind)
}

async function run(backend, task = 'sweep') {
  assert.ok(tasks.includes(task))
  const measure = backend.kind !== 'timing'
  const lowPower = await probe()
  console.error(backend.scope)
  if (measure)
    console.error(
      'Keep the power source steady and close other workloads. Control-C stops the test.'
    )
  const oracle = await guarded(lowPower, (signal) => work.controls(task, signal))
  const results = { [task]: await testTask(task, oracle, lowPower, backend) }
  return {
    schema: 'flighttrace.energy.94',
    workload: task === 'sweep' ? 'design' : 'first',
    method: backend.kind,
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
        'FlightTrace 93 design session. Each stock or edited answer was separately compared against a complete untimed reference.',
      work:
        task === 'sweep'
          ? '110 XR edits per sequence following an untimed checked stock review. Includes all numerical and section receipt comparisons.'
          : 'Fresh process, source loading, model, review and comparison, including process launch and exit. OS file cache may be warm.',
      cpu:
        task === 'first'
          ? 'Parent CPU plus child CPU through the solver, excluding child serialization and exit.'
          : (process.threadCpuUsage ? 'Worker thread' : 'Process') + ' CPU during checked edits.',
      energy: backend.scope,
    },
    results,
  }
}
async function main() {
  const args = process.argv.slice(2)
  const selector = args.find((a) => a === '--edits' || a === '--first')
  const task = selector === '--first' ? 'first' : 'sweep'
  if (selector) args.splice(args.indexOf(selector), 1)
  if (args.some((a) => a === '--edits' || a === '--first'))
    throw Error('Choose either --edits or --first.')
  const report = await run(await choose(args), task)
  require('./confirm94.cjs').recompute(report)
  const data = JSON.stringify(report, null, 2) + '\n'
  if (args[0] === '--check') {
    process.stdout.write(data)
    return
  }
  const name = 'FlightTrace-94-Energy-' + report.at.replace(/[.:]/g, '-') + '.json'
  fs.writeFileSync(name, data, { flag: 'wx', mode: 0o600 })
  console.log('Saved ' + name)

  const label = task === 'sweep' ? 'XR design edit' : 'First XR review'
  const { msPerResult: m, cpuMsPerResult: c, joules: j } = report.results[task]
  console.log(
    label +
      ' · 93 → 94 · ' +
      m.v93.toFixed(2) +
      ' → ' +
      m.v94.toFixed(2) +
      ' ms · ' +
      c.v93.toFixed(2) +
      ' → ' +
      c.v94.toFixed(2) +
      ' CPU ms'
  )
  console.log(
    j
      ? j.baselineJ.toFixed(6) +
          ' → ' +
          j.candidateJ.toFixed(6) +
          ' J/result · ' +
          Math.abs(j.savingsPct).toFixed(1) +
          '% ' +
          (j.savingsPct >= 0 ? 'lower' : 'higher') +
          ' · ' +
          j.finding
      : 'Energy unmeasured'
  )
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
module.exports = { choose, plan, nominal, summarize, run }
