'use strict'
// Diagnostic CPU and elapsed times for the warm Mac review sequence.
// No measurement or inference of watts, joules, temperature or battery life.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const path = require('node:path')

async function sample(root, mode) {
  const work = await require(path.join(root, 'tools/workload90.cjs')).prepare()
  try {
    assert.equal(work.info.numbersPerReview, 11320)
    assert.equal(work.info.parts, 96)
    for (let i = 0; i < 2; i++) await work.run(mode)
    const start = performance.now(),
      begin = process.cpuUsage()
    let count = 0
    for (let i = 0; i < 10; i++) count += await work.run(mode)
    const cpu = process.cpuUsage(begin)
    assert.equal(count, 40)
    return {
      mode,
      count,
      ms: (performance.now() - start) / count,
      cpuMs: (cpu.user + cpu.system) / 1000 / count,
    }
  } finally {
    work.close()
  }
}
const root = path.resolve(process.argv[2] || '.')
if (process.argv[3]) {
  sample(root, process.argv[3]).then((r) => console.log(JSON.stringify(r)))
} else {
  const samples = [],
    first = 'incremental89',
    second = 'continuum90'
  for (let round = 1; round <= 6; round++) {
    const row = { round }
    for (const k of round % 2 ? [first, second] : [second, first]) {
      row[k] = JSON.parse(execFileSync(process.execPath, [__filename, root, k], { timeout: 90000 }))
    }
    samples.push(row)
  }
  const summary = {}
  for (const key of ['ms', 'cpuMs']) {
    const mean = (mode) => samples.reduce((s, x) => s + x[mode][key], 0) / samples.length
    const prior = mean(first),
      current = mean(second)
    summary[key] = {
      prior,
      current,
      percentLess: 100 * (1 - current / prior),
      wins: samples.filter((x) => x[second][key] < x[first][key]).length,
    }
  }
  console.log(
    JSON.stringify(
      {
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        note: 'Gross process CPU and elapsed ms per checked revision. Two warm-up cycles then ten cycles in each isolated process. No energy measurement.',
        summary,
        samples,
      },
      null,
      2
    )
  )
}
