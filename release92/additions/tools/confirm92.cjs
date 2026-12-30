'use strict'
// Recompute the arithmetic in a local 92 record on any OS. This cannot
// authenticate the hardware or prove that the sample stream was genuine.
const fs = require('node:fs')
const { summarize } = require('./mac92.cjs')
const { source } = require('./workload92.cjs')
const need = (ok, name) => {
  if (!ok) throw Error('Record held · ' + name)
}
const inRange = (n, min, max) => Number.isFinite(n) && n >= min && n <= max

function recompute(report) {
  need(
    report?.schema === 'flighttrace.mac-energy.92' && report.measured === true,
    'a physical measurement is required'
  )
  need(report.platform === 'darwin' && report.arch === 'arm64', 'not an Apple Silicon reading')
  need(
    report.source === source && report.parts === 96 && report.triangles === 520842,
    'different XR source'
  )
  need(
    typeof report.thermal?.lowPower === 'boolean' &&
      report.thermal.pressure === 'Nominal at checks before, during and after blocks',
    'thermal context'
  )
  need(typeof report.at === 'string' && Number.isFinite(Date.parse(report.at)), 'no timestamp')
  const chip = typeof report.chip === 'string' ? report.chip : ''
  const result = {
    scope: 'Arithmetic only. The host and sample origin are unverified.',
    reportedM2: /^Apple M2(?: Pro| Max| Ultra)?$/i.test(chip),
  }
  for (const task of ['first', 'edit']) {
    const group = report.results?.[task]
    need(Array.isArray(group?.rows) && group.rows.length === 4, 'missing trial')
    const trials = group.rows.map((row) => {
      need(
        row &&
          Number.isSafeInteger(row.operations) &&
          row.operations >= 1 &&
          row.operations <= (task === 'first' ? 64 : 2048),
        'operation count'
      )
      need(inRange(row.arrivalJitterMs, 0, 100), 'timing jitter')
      need(
        Array.isArray(row.rows) && row.rows.length >= 6 && row.rows.length <= 78,
        'power windows'
      )
      let cpuJ = 0,
        gpuJ = 0,
        ms = 0
      for (const [i, bin] of row.rows.entries()) {
        const interior = i > 0 && i < row.rows.length - 1
        need(bin && inRange(bin.ms, interior ? 100 : 0, 360) && bin.ms > 0, 'overlap duration')
        for (const watts of [bin.cpuMw, bin.gpuMw])
          need(inRange(watts, 0, 1e6) && watts < 1e6, 'power channel')
        cpuJ += (bin.cpuMw * bin.ms) / 1e6
        gpuJ += (bin.gpuMw * bin.ms) / 1e6
        ms += bin.ms
      }
      const joulesPerResult = (cpuJ + gpuJ) / row.operations
      need(
        ms >= 1199.9 &&
          ms === row.ms &&
          cpuJ > 0 &&
          cpuJ === row.cpuJ &&
          gpuJ === row.gpuJ &&
          joulesPerResult === row.joulesPerResult,
        'integrated power'
      )
      return { ...row, ms, cpuJ, gpuJ, joulesPerResult }
    })
    let value
    try {
      value = summarize(task, trials, true)
    } catch {
      throw Error('Record held · unequal work or invalid block order')
    }
    const j = value.joules
    for (const k of [
      'baseline',
      'candidate',
      'baselineJ',
      'candidateJ',
      'savingsPct',
      'direction',
      'finding',
    ])
      need(group.joules?.[k] === j[k], 'reported energy comparison')
    need(
      Array.isArray(group.joules.pairsPct) &&
        group.joules.pairsPct.length === 2 &&
        j.pairsPct.every((v, i) => v === group.joules.pairsPct[i]),
      'pair disagreement'
    )
    for (const k of ['v90', 'v92', 'ratio'])
      need(group.msPerResult?.[k] === value.msPerResult[k], 'reported timing')
    result[task] = { ...j, msPerResult: value.msPerResult }
  }
  return result
}
function read(file) {
  need(typeof file === 'string' && file.endsWith('.json'), 'specify one .json file')
  const size = fs.lstatSync(file)
  need(
    size.isFile() && size.size > 0 && size.size <= 1024 * 1024,
    'use a regular record up to one MiB'
  )
  const bytes = fs.readFileSync(file)
  need(bytes.length === size.size, 'file length changed')
  return recompute(JSON.parse(bytes.toString('utf8')))
}
if (require.main === module) {
  try {
    need(process.argv.length === 3, 'pass one energy JSON path')
    console.log(JSON.stringify(read(process.argv[2]), null, 2))
  } catch (e) {
    console.error(
      e.message.startsWith('Record held') ? e.message : 'Record held · unreadable measurement'
    )
    process.exitCode = 1
  }
}
module.exports = { recompute }
