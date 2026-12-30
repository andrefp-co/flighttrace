#!/usr/bin/env node
'use strict'
const fs = require('node:fs')
const os = require('node:os')
const { setTimeout: sleep } = require('node:timers/promises')
const { create } = require('../api/thermal89.cjs')
const policy = require('../api/energy91.cjs')
const meter = require('./energy90.cjs')
const work = require('./workload91.cjs')

async function cool(lowPower) {
  if (process.platform !== 'darwin') return
  const reading = await create().read()
  if (reading.level !== 'nominal')
    throw Error('Requires a cool Mac reporting nominal thermal pressure.')
  if (lowPower !== undefined && lowPower !== reading.lowPower)
    throw Error('Power mode changed during test')
  return reading.lowPower
}
function elapsed(trials) {
  const perResult = (mode) =>
    trials.filter((r) => r.mode === mode).reduce((n, r) => n + r.ms / r.operations, 0) / 2
  const freshMs = perResult('fresh'),
    cachedMs = perResult('cached')
  return { freshMs, cachedMs, speedup: freshMs / cachedMs }
}
async function main() {
  const option = process.argv[2],
    measure = option === '--measure'
  if (process.argv.length !== 3 || !(measure || option === '--check')) {
    console.log(
      'node tools/mac91.cjs --check    Compare CPU surveys with direct XR controls. No energy estimate.'
    )
    console.log(
      'node tools/mac91.cjs --measure  On Apple Silicon, compare CPU routes with sudo /usr/bin/powermetrics and save the local preference.'
    )
    return
  }
  if (measure && (process.platform !== 'darwin' || process.arch !== 'arm64'))
    throw Error('Energy measurement requires a physical Apple Silicon Mac with native ARM64 Node.')
  if (process.platform === 'darwin' && process.getuid() === 0)
    throw Error('Run as a standard user. Never use sudo to launch FlightTrace.')
  if (measure && (!process.stdin.isTTY || !process.stderr.isTTY))
    throw Error('Run directly in Terminal. Do not pipe credentials.')
  const lowPower = await cool()
  const cases = await work.controls()
  const { source, parts, triangles, stations, coordinates } = cases[0].expected
  const workload = {
    source,
    parts,
    triangles,
    stations,
    coordinatesPerControl: coordinates,
    controls:
      'Two independent full section sweeps. All coordinates matched. All timed public survey fields checked except method and reason. Method checked separately.',
    sequence: 'P26 +1 mm Z, repeat, stock, repeat. Clear both entries after each cycle.',
    timing:
      'CPU routes only. Fresh worker per block. Includes worker launch, loading, reconstruction, cache fill, verification and shutdown. Direct controls are outside the timed window.',
  }
  const trials = []
  if (!measure) {
    for (const mode of policy.order) {
      await cool(lowPower)
      trials.push(await work.block(mode, cases, 1))
    }
    await cool(lowPower)
    console.log(
      JSON.stringify({ workload, trials, perSurvey: elapsed(trials), joules: null }, null, 2)
    )
    return
  }
  const pilots = []
  for (const mode of ['fresh', 'cached']) {
    await cool(lowPower)
    pilots.push(await work.block(mode, cases, 2))
  }
  const { cycles, intervals } = work.plan(pilots)
  console.error(
    'CPU surveys. Device-wide CPU + GPU estimates. Close other workloads. Control-C stops the test.'
  )
  console.error(
    'Only the Apple utility requests administrator access. Four invocations of /usr/bin/sudo ' +
      meter.sampleArgs(intervals).join(' ')
  )
  for (const [i, mode] of policy.order.entries()) {
    await sleep(1200)
    await cool(lowPower)
    console.error('Block ' + (i + 1) + ' of 4 · ' + mode)
    let result, trial
    const controller = new AbortController()
    try {
      trial = await meter.sample(async () => {
        await cool(lowPower)
        await sleep(240, undefined, { signal: controller.signal })
        result = await work.block(mode, cases, cycles, controller.signal)
        return result
      }, intervals)
    } finally {
      controller.abort()
    }
    await cool(lowPower)
    trials.push({ ...trial, solves: result.solves, reuses: result.reuses })
    console.error(
      result.operations + ' surveys · ' + trial.joulesPerResult.toFixed(5) + ' J/survey'
    )
  }
  const at = new Date().toISOString()
  const comparison = meter.compare(trials, 'fresh', 'cached')
  const report = {
    schema: 'flighttrace.mac-energy.91',
    at,
    chip: os.cpus()[0]?.model,
    os: os.release(),
    node: process.version,
    lowPower,
    identity: policy.fingerprint(),
    thermal: 'Nominal at block boundaries',
    workload,
    cycles,
    intervals,
    source:
      'Apple powermetrics interval estimates of device-wide CPU plus GPU power. No idle subtraction or process isolation. Excludes display, wall power and browser.',
    trials,
    comparison,
    perSurvey: elapsed(trials),
    selection: policy.preferReuse(trials) ? 'reuse' : 'fresh',
  }
  const file = 'FlightTrace-91-Energy-' + at.replace(/[.:]/g, '-') + '.json'
  fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  console.log('Saved ' + file)
  console.log(
    'Fresh ' +
      comparison.baselineJ.toFixed(5) +
      ' J/survey · Cached ' +
      comparison.candidateJ.toFixed(5) +
      ' J/survey · ' +
      Math.abs(comparison.savingsPct).toFixed(1) +
      '% ' +
      (comparison.savingsPct >= 0 ? 'lower' : 'higher') +
      ' (' +
      comparison.direction +
      ')'
  )
  policy.select(trials)
  console.log('Local CPU preference · ' + report.selection)
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
