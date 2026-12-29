#!/usr/bin/env node
'use strict'
// Explicit, local Mac test. Never run this script with sudo.
const fs = require('node:fs')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const { Worker } = require('node:worker_threads')
const { setTimeout: sleep } = require('node:timers/promises')
const M = require('../api/metal90.cjs')
const E = require('./energy90.cjs')
const { prepare } = require('./workload90.cjs')
const { create } = require('../api/thermal89.cjs')
async function cool() {
  if (process.platform !== 'darwin') return
  const reading = await create().read()
  if (reading.level !== 'nominal')
    throw Error(
      'Requires a cool Mac with a working macOS pressure signal. Stop and retry after recovery.'
    )
  return reading
}
function next(worker, action) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => end(Error('XR worker timed out')), 45000)
    const receive = ({ result, error }) => end(error ? Error(error) : null, result)
    const failed = (e) => end(e)
    function end(e, x) {
      clearTimeout(timer)
      worker.off('message', receive)
      worker.off('error', failed)
      if (e) reject(e)
      else resolve(x)
    }
    worker.once('message', receive)
    worker.once('error', failed)
    if (action) worker.postMessage(action)
  })
}
async function measure() {
  if (!M.apple) throw Error('Joule measurement requires the physical Mac and native ARM64 Node.js.')
  if (!process.stdin.isTTY || !process.stderr.isTTY)
    throw Error('Run directly in Terminal. Do not pipe a password.')
  const before = await cool()
  const chip = execFileSync('/usr/sbin/sysctl', ['-n', 'machdep.cpu.brand_string'], {
    encoding: 'utf8',
    timeout: 1500,
  }).trim()
  const worker = new Worker(require.resolve('./workload90.cjs'))
  try {
    const workload = await next(worker)
    const trials = []
    const modes = workload.modes.filter((v) => v !== 'cpu' || workload.modes.includes('metal'))
    const order = [...modes, ...modes.slice().reverse()]
    console.error(
      'Desktop CPU + GPU estimates. Close unrelated workloads first. Stop with Control-C.'
    )
    console.error(
      'Only Apple’s measurement utility will ask for administrator access. No credential is read by this tool.'
    )
    console.error('Each of the ' + order.length + ' blocks runs /usr/bin/sudo ' + E.args.join(' '))
    console.error(workload.metal)
    for (const mode of modes) {
      await cool()
      await next(worker, { mode, warm: true })
    }
    for (const [index, mode] of order.entries()) {
      await sleep(1200)
      const prior = await cool()
      if (prior.lowPower !== before.lowPower) throw Error('Power mode changed during test')
      console.error('Block ' + (index + 1) + ' / ' + order.length + ' · ' + mode)
      const trial = await E.sample(async () => {
        // The password prompt can take arbitrarily long. Check again before starting.
        const current = await cool()
        if (current.lowPower !== before.lowPower) throw Error('Power mode changed during test')
        await sleep(240)
        return next(worker, { mode })
      })
      const after = await cool()
      if (after.lowPower !== before.lowPower) throw Error('Power mode changed during test')
      trials.push(trial)
      console.error(
        trial.operations +
          ' verified results · ' +
          trial.joulesPerResult.toFixed(5) +
          ' J per result'
      )
    }
    const review = modes.includes('continuum90') ? 'continuum90' : 'incremental89'
    const comparisons = [E.compare(trials, 'full', review)]
    if (review === 'continuum90') comparisons.push(E.compare(trials, 'incremental89', review))
    if (modes.includes('metal')) comparisons.push(E.compare(trials, 'cpu', 'metal'))
    const gpu = comparisons.find((x) => x.candidate === 'metal')
    if (gpu)
      M.select(
        'energy',
        gpu.pairsPct.every((p) => p >= 5)
      )
    const at = new Date().toISOString()
    const report = {
      schema: 'flighttrace.mac-energy.1',
      at,
      chip,
      localRoute: M.policy(),
      os: os.release(),
      node: process.version,
      lowPower: before.lowPower,
      thermal: 'Nominal at block boundaries',
      workload,
      source:
        'Apple powermetrics. Device-wide CPU plus GPU power estimates, integrated over verified warm work. No idle subtraction.',
      exclusions:
        'No hardware wall meter, per-process attribution, browser, screen, cold launch, compilation or physical cooling measurement.',
      reviews:
        'P26 +1 mm, repeat, stock, repeat. Four reviews per cycle. Every result compared to a precomputed full control.',
      sections:
        '32 planes, warm stationary XR. CPU or Metal classification plus checked CPU reconstruction and exact full reference comparison.',
      trials,
      comparisons,
    }
    const file = 'FlightTrace-90-Energy-' + at.replace(/[.:]/g, '-') + '.json'
    fs.writeFileSync(file, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    for (const c of comparisons)
      console.log(
        c.baseline +
          ' → ' +
          c.candidate +
          ' · ' +
          c.baselineJ.toFixed(5) +
          ' → ' +
          c.candidateJ.toFixed(5) +
          ' J/result · ' +
          Math.abs(c.savingsPct).toFixed(1) +
          '% ' +
          (c.savingsPct >= 0 ? 'lower' : 'higher') +
          ' (' +
          c.direction +
          ')'
      )
    if (gpu) console.log('Local 32-plane route · ' + M.policy())
    console.log('Saved ' + file)
  } finally {
    worker.postMessage({ close: true })
    const timeout = setTimeout(() => worker.terminate(), 1500)
    worker.once('exit', () => clearTimeout(timeout))
  }
}
async function main() {
  if (process.getuid?.() === 0 && process.platform === 'darwin')
    throw Error('Run as a standard user. Never use sudo to run FlightTrace.')
  if (process.argv.length !== 3 || !['--check', '--measure'].includes(process.argv[2])) {
    console.log(
      'node tools/mac90.cjs --check    Validate XR against the direct control. Enable Metal after an exact and faster warm native check.'
    )
    console.log(
      'node tools/mac90.cjs --measure  Physical Apple Silicon only. Runs an explicit sudo /usr/bin/powermetrics comparison.'
    )
    return
  }
  if (process.argv[2] === '--measure') return measure()
  await cool()
  const work = await prepare({ requestMetal: true, approve: true })
  try {
    const checked = {}
    for (const mode of work.info.modes) {
      await cool()
      checked[mode] = await work.run(mode)
    }
    console.log(
      JSON.stringify(
        { ...work.info, checked, approved: M.enabled(), localRoute: M.policy(), joules: null },
        null,
        2
      )
    )
  } finally {
    work.close()
  }
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
