'use strict'
// Recompute reported arithmetic. The meter origin and execution are not authenticated.
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { source } = require('./workload94.cjs')
function check(ok, why) {
  if (!ok) throw Error('Record held · ' + why)
}
function apple(row) {
  check(
    Number.isFinite(row.arrivalJitterMs) && row.arrivalJitterMs >= 0 && row.arrivalJitterMs <= 100,
    'unknown jitter'
  )
  check(Array.isArray(row.rows) && row.rows.length >= 6 && row.rows.length <= 78, 'power coverage')
  let ms = 0,
    cpuJ = 0,
    gpuJ = 0
  for (const [i, bin] of row.rows.entries()) {
    check(
      Number.isFinite(bin.ms) &&
        bin.ms > 0 &&
        bin.ms <= 360 &&
        (i === 0 || i === row.rows.length - 1 || bin.ms >= 100),
      'window'
    )
    for (const power of [bin.cpuMw, bin.gpuMw])
      check(Number.isFinite(power) && power >= 0 && power < 1e6, 'channel')
    cpuJ += (bin.cpuMw * bin.ms) / 1e6
    gpuJ += (bin.gpuMw * bin.ms) / 1e6
    ms += bin.ms
  }
  check(cpuJ === row.cpuJ && gpuJ === row.gpuJ && ms === row.ms, 'integrated power')
}
function recompute(report) {
  const { summarize } = require('./energy94.cjs')
  const k = report?.method
  check(
    report?.schema === 'flighttrace.energy.94' &&
      ['powercap', 'powermetrics', 'external', 'timing'].includes(k),
    'unknown format'
  )
  check(report.measured === (k !== 'timing'), 'wrong energy status')
  check(
    report.source === source && report.parts === 96 && report.triangles === 520842,
    'XR identity'
  )
  check(typeof report.at === 'string' && Number.isFinite(Date.parse(report.at)), 'time')
  if (k === 'powercap') check(report.platform === 'linux', 'Linux required')
  if (k === 'powermetrics')
    check(report.platform === 'darwin' && report.arch === 'arm64', 'Apple Silicon required')
  if (report.platform === 'darwin')
    check(
      typeof report.thermal?.lowPower === 'boolean' &&
        report.thermal.pressure === 'Nominal at checks before, during and after blocks',
      'thermal state'
    )
  const out = {
    scope: 'Arithmetic check only. Meter source and host unverified.',
    method: k,
    measured: report.measured,
  }
  let lastEnd = 0,
    prior
  check(['design', 'first'].includes(report.workload), 'workload')
  const tasks = report.workload === 'design' ? ['sweep'] : ['first']
  assert.deepEqual(Object.keys(report.results).sort(), tasks.slice().sort())
  for (const task of tasks) {
    const group = report.results?.[task]
    check(Array.isArray(group?.rows) && group.rows.length === 4, 'missing trial')
    for (const row of group.rows) {
      check(row.operations <= (task === 'first' ? 64 : 2048), 'too much work')
      check(
        Number.isSafeInteger(row.epochMs) &&
          Number.isSafeInteger(row.endEpochMs) &&
          row.epochMs >= lastEnd &&
          row.endEpochMs >= row.epochMs,
        'overlapping windows'
      )
      check(Math.abs(row.endEpochMs - row.epochMs - row.ms) <= 50, 'clock discontinuity')
      lastEnd = row.endEpochMs
      if (k === 'powermetrics') apple(row)
      if (k === 'external') {
        check(
          Array.isArray(row.samples) &&
            row.samples.every(
              (s) => Number.isSafeInteger(s.ms) && Number.isFinite(s.j) && s.j >= 0
            ),
          'external sample'
        )
        const { samples } = require('./meters93.cjs').interpolate(row.samples, row)
        assert.deepEqual(samples, row.samples)
        check(!prior || prior.at(-1).j <= samples[0].j, 'meter reset between blocks')
        prior = samples
      }
      if (k === 'powercap') {
        const packages = row.packages.map((p) => [p.driver, p.label, p.range])
        if (prior) assert.deepEqual(packages, prior)
        prior = packages
      }
    }
    const actual = summarize(task, group.rows, k)
    for (const field of ['joules', 'msPerResult', 'cpuMsPerResult'])
      assert.deepEqual(actual[field], group[field])
    const { rows, ...summary } = actual
    out[task] = summary
  }
  return out
}
function read(file) {
  check(typeof file === 'string' && file.endsWith('.json'), 'pass one report path')
  const stat = fs.lstatSync(file)
  check(
    stat.isFile() && stat.size > 0 && stat.size <= 8 * 1024 * 1024,
    'use a regular report up to 8 MiB'
  )
  return recompute(JSON.parse(fs.readFileSync(file, 'utf8')))
}
if (require.main === module) {
  try {
    check(process.argv.length === 3, 'pass one report path')
    console.log(JSON.stringify(read(process.argv[2]), null, 2))
  } catch (e) {
    console.error(
      e.message.startsWith('Record held')
        ? e.message
        : 'Record held · incomplete or inconsistent evidence'
    )
    process.exitCode = 1
  }
}
module.exports = { recompute }
