'use strict'
// Compare the actual release 90 and 91 CPU paths with no shared worker state.
const assert = require('node:assert/strict')
const path = require('node:path')
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads')
const { controls } = require('./workload91.cjs')
async function run({ root, cases, version }) {
  const survey = require(path.join(root, 'api/survey90.cjs'))
  const rows = []
  try {
    for (const k of [1, 1, 0, 0, 1, 0]) {
      const t = performance.now()
      const { raw, expected } = cases[k]
      const { method, reason, ...data } = await survey.review(raw)
      assert.equal(data.status, 'pass', reason)
      assert.deepEqual(data, expected)
      const mode = method || 'solve'
      assert.equal(mode, version === 91 && ![0, 2].includes(rows.length) ? 'reuse' : 'solve')
      rows.push({ stock: k === 0, mode, ms: performance.now() - t })
    }
  } finally {
    survey.close()
  }
  parentPort.postMessage(rows)
}
async function main() {
  if (!process.argv[2]) throw Error('Supply a trusted local FlightTrace-90 folder')
  const roots = { 90: path.resolve(process.argv[2]), 91: path.resolve(__dirname, '..') }
  assert.notEqual(roots[90], roots[91])
  const cases = await controls()
  const trials = []
  for (const version of [90, 91, 91, 90, 91, 90, 90, 91]) {
    const t = performance.now()
    let rows
    await new Promise((resolve, reject) => {
      const w = new Worker(__filename, {
        workerData: { root: roots[version], version, cases },
        env: { ...process.env, FLIGHTTRACE_NO_METAL: '1', FLIGHTTRACE_BENCH_91: '1' },
      })
      w.on('error', reject)
      w.on('message', (data) => { rows = data })
      w.on('exit', (code) => code || !rows ? reject(Error('Incomplete comparison')) : resolve())
    })
    trials.push({ version, rows, elapsedMs: performance.now() - t })
  }
  const mean = (version) => trials.filter(t => t.version === version).reduce((n,t) => n+t.elapsedMs, 0) / 24
  console.log(JSON.stringify({ host: process.platform, arch: process.arch, node: process.version,
    directCoordinates: cases.map(c => c.expected.coordinates), v90Ms: mean(90), v91Ms: mean(91),
    ratio: mean(90) / mean(91), trials }, null, 2))
}
if (isMainThread) main().catch(e => { console.error(e); process.exitCode = 1 })
else run(workerData).catch(e => { throw e })
