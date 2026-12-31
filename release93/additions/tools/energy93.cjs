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
const work = require('./workload93.cjs')
const order = ['v90', 'v93', 'v93', 'v90']
const root = path.resolve(__dirname, '..')
const tasks = ['first', 'edit']

const meters = require('./meters93.cjs')
const timing = (reason) => ({
  kind: 'timing',
  scope: reason + ' No energy measurement. Timings cannot establish savings.',
})
async function ask() {
  const prompt = require('node:readline/promises').createInterface({
    input: process.stdin,
    output: process.stderr,
  })
  try {
    return /^y(es)?$/i.test(
      (
        await prompt.question(
          'Allow only Apple powermetrics to use sudo for short measurements? [y/N] '
        )
      ).trim()
    )
  } finally {
    prompt.close()
  }
}
async function choose(args, host = process, confirm = ask, open = meters.linux) {
  const [arg = '--auto', file] = args
  if (host.platform === 'darwin' && host.getuid() === 0) throw Error('Do not run Node with sudo.')
  if (arg === '--external' && args.length === 2) return meters.external(file)
  if (args.length > 1 || !['--check', '--auto', '--measure'].includes(arg))
    throw Error(
      'Use node tools/energy93.cjs [--edits] [--check | --measure | --external meter.csv]'
    )
  if (arg === '--check') return timing('Timing requested.')
  const unavailable = (why) => {
    if (arg === '--measure') throw Error(why + ' Run --check for timings only.')
    return timing(why)
  }
  if (host.platform === 'darwin' && host.arch === 'arm64') {
    if (!host.stdin.isTTY || !host.stderr.isTTY)
      return unavailable('Run directly in Terminal for Apple sampling.')
    if (arg === '--auto' && !(await confirm())) return timing('Apple sampling declined.')
    return {
      kind: 'powermetrics',
      scope:
        'Device-wide CPU + GPU estimates from Apple powermetrics, including background work. Excludes display and wall power.',
    }
  }
  if (host.platform === 'linux') {
    try {
      return open()
    } catch {
      return unavailable('No usable unprivileged Linux package counters.')
    }
  }
  return unavailable(
    'No supported built-in meter. Use --external with a live cumulative meter log.'
  )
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
  assert.ok(tasks.includes(task) || task === 'sweep')
  assert.deepEqual(
    pilots.map((p) => p.mode),
    ['v90', 'v93']
  )
  const rates = pilots.map((p) => p.ms / p.operations)
  assert.ok(rates.every((r) => Number.isFinite(r) && r > 0))
  const quantum = task === 'sweep' ? 110 : task === 'edit' ? 2 : 1
  const operations = quantum * Math.ceil(2250 / Math.min(...rates) / quantum)
  const expected = operations * Math.max(...rates)
  const intervals = Math.max(20, Math.ceil((1550 + 1.55 * expected) / 200))
  if (intervals > 80 || operations > (task === 'first' ? 64 : 2048))
    throw Error('Trial would exceed the bounded sample window. Retry on a quiet computer.')
  return { operations, intervals }
}

function summarize(task, rows, kind) {
  assert.ok(tasks.includes(task) || task === 'sweep')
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
    } else assert.equal(r.numbers, r.operations * (task === 'first' ? 11320 : 44518))
    if (task === 'edit') {
      assert.equal(r.operations % 2, 0)
      assert.equal(r.avoided, (r.mode === 'v90' ? 0 : 1000) * r.operations)
    }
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
  const v90 = mean('v90'),
    v93 = mean('v93')
  const joules = measure ? meter.compare(rows, 'v90', 'v93') : null
  if (joules) {
    joules.finding = joules.pairsPct.every((p) => p >= 5)
      ? 'Lower in both pairs by at least 5%'
      : joules.pairsPct.every((p) => p <= -5)
        ? 'Higher in both pairs by at least 5%'
        : 'Inconclusive across both pairs'
  }
  const a = mean('v90', 'cpuMs'),
    b = mean('v93', 'cpuMs')
  return {
    cpuMsPerResult: { v90: a, v93: b, ratio: a / b },
    msPerResult: { v90, v93, ratio: v90 / v93 },
    joules,
    rows,
  }
}

async function testTask(task, roots, oracle, lowPower, backend) {
  const measure = backend.kind !== 'timing'

  const raw = async (run) => run()
  const execute = (mode, n, wrap = raw) =>
    guarded(lowPower, (signal) =>
      work.execute(task, roots[mode], mode, oracle, n, signal, (run) => wrap(run, signal))
    )
  let operations = task === 'sweep' ? 110 : task === 'first' ? 1 : 12,
    intervals
  if (measure) {
    const pilots = []
    for (const mode of order.slice(0, 2)) {
      await sleep(700)
      pilots.push(await execute(mode, task === 'sweep' ? 110 : task === 'first' ? 2 : 24))
    }
    ;({ operations, intervals } = plan(task, pilots))
    console.error(
      'Each block covers ' +
        operations +
        ' verified ' +
        (task === 'sweep'
          ? 'design edits'
          : task === 'first'
            ? 'first reviews'
            : 'late flight edits') +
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
    const label =
      task === 'sweep' ? 'XR design edit' : task === 'first' ? 'First review' : 'Late control edit'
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
        ...(task === 'edit' ? { avoided: trial.avoided } : {}),
        ...(task === 'sweep' ? { values: trial.values, receipts: trial.receipts } : {}),
      }
    })
    rows.push(row)
    console.error(row.joulesPerResult.toFixed(6) + ' J/result')
  }
  return summarize(task, rows, backend.kind)
}

async function run(backend, sweep = false) {
  const measure = backend.kind !== 'timing'
  const lowPower = await probe()
  console.error(backend.scope)
  if (measure)
    console.error(
      'Keep the power source steady and close other workloads. Control-C stops the test.'
    )
  return withReference(root, async (reference) => {
    const roots = { v90: reference, v93: root }
    const oracle = await guarded(lowPower, (signal) =>
      sweep ? work.sweepControls(reference, signal) : work.controls(reference)
    )
    const results = {}
    for (const task of sweep ? ['sweep'] : tasks)
      results[task] = await testTask(task, roots, oracle, lowPower, backend)
    return {
      schema: 'flighttrace.energy.93',
      workload: sweep ? 'design' : 'review-flight',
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
        ...(sweep
          ? {
              baseline:
                'Pinned 90 fast controls checked against full 90 reruns, including separate receipt comparisons against fast 90.',
              sweep:
                '110 XR design edits in order after a fresh stock review. Both setup and the initial review are excluded. Timed work includes every output and section receipt comparison.',
            }
          : {
              baseline:
                'Pinned 90 subset. Untimed direct 90 controls disable Continuum. Every timed result field must match.',
              first:
                'Fresh process per review including launch, source loading, geometry checks, transfer, exit and all 11,320 numerical comparisons. Disk cache may be warm.',
              edit: 'A prepared 12 s gust simulation alternates roll pulses at 10.20 s. Each timed new edit includes comparisons against all 1,201 reference samples. Excludes initial setup and warmup.',
            }),

        cpu:
          'First review sums parent process CPU and child CPU through solver output. Excludes child final serialization and exit. Edits use ' +
          (process.threadCpuUsage ? 'worker thread' : 'process') +
          ' CPU. CPU milliseconds are not energy.',
        energy: backend.scope,
      },
      results,
    }
  })
}
async function main() {
  const args = process.argv.slice(2)
  const sweep = args.includes('--edits')
  if (sweep) args.splice(args.indexOf('--edits'), 1)
  const report = await run(await choose(args), sweep)
  require('./confirm93.cjs').recompute(report)
  const data = JSON.stringify(report, null, 2) + '\n'
  if (args[0] === '--check') {
    process.stdout.write(data)
    return
  }
  const name = 'FlightTrace-93-Energy-' + report.at.replace(/[.:]/g, '-') + '.json'
  fs.writeFileSync(name, data, { flag: 'wx', mode: 0o600 })
  console.log('Saved ' + name)
  for (const [k, label] of sweep
    ? [['sweep', 'XR design edit']]
    : [
        ['first', 'First XR review'],
        ['edit', 'Late flight edit'],
      ]) {
    const { msPerResult: m, cpuMsPerResult: c, joules: j } = report.results[k]
    console.log(
      label +
        ' · 90 → 93 · ' +
        m.v90.toFixed(2) +
        ' → ' +
        m.v93.toFixed(2) +
        ' ms · ' +
        c.v90.toFixed(2) +
        ' → ' +
        c.v93.toFixed(2) +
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
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
module.exports = { choose, plan, nominal, summarize, run }
