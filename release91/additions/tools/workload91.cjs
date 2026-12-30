'use strict'
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads')
const assert = require('node:assert/strict')
const { tick } = require('./energy90.cjs')
const sequence = [1, 1, 0, 0]

// Build controls outside the timed blocks. Each worker loads all of its own
// model geometry via the public survey path, starting with an empty cache.
async function controls() {
  const M = require('../r14-mesh'),
    P = require('../r14-properties')
  const Cut = require('../section87'),
    S = require('../api/sections90.cjs')
  const source = await M.load()
  const stock = { name: 'XR-AHE-1', equipment: P.defaults(), edits: M.repairedEdits(source) }
  const changed = structuredClone(stock)
  changed.edits.P26 = { ...changed.edits.P26, move: [0, 0, 1] }
  const stations = S.standard()
  assert.equal(stations.length, 32)
  const cases = [stock, changed].map((design) => {
    const raw = M.stringify(design, source)
    const parts = M.build(source, M.parse(raw, source).edits)
    assert.equal(parts.length, 96)
    assert.equal(parts.filter(M.checked866).length, 9)
    const input = S.capture(parts)
    assert.equal(input.triangles, 520842)
    const direct = Array.from(stations, (y) => Cut.full(parts, y))
    const result = S.checked(input, stations, S.cpu(input.y, stations))
    assert.equal(S.compare(result, direct), 344100)
    return {
      raw,
      expected: {
        status: 'pass',
        source: M.sourceHash,
        parts: input.parts,
        triangles: input.triangles,
        stations: stations.length,
        segments: result.segments,
        coordinates: result.coordinates,
        backend: 'cpu',
        results: result.results.map(({ values, ...summary }) => summary),
      },
    }
  })
  assert.notDeepEqual(cases[0].expected.results, cases[1].expected.results)
  return cases
}
async function run({ mode, cycles, cases }) {
  const survey = require('../api/survey90.cjs')
  const fresh = mode === 'fresh'
  let solves = 0,
    reuses = 0
  const durations = []
  for (let n = 0; n < cycles; n++) {
    const start = tick()
    try {
      for (const [j, i] of sequence.entries()) {
        const { raw, expected } = cases[i]
        const { method, reason, ...actual } = await survey.review(raw, { fresh })
        assert.equal(actual.status, 'pass', reason)
        assert.equal(method, !fresh && j % 2 ? 'reuse' : 'solve')
        assert.deepEqual(actual, expected)
        if (method === 'solve') solves++
        else reuses++
      }
    } finally {
      // Charge both first fills every cycle; never measure an all-hit loop.
      survey.close()
    }
    durations.push(tick() - start)
  }
  return { solves, reuses, durations }
}
if (!isMainThread && parentPort && workerData?.xrEnergy91) {
  run(workerData)
    .then((result) => parentPort.postMessage(result))
    .catch((e) => {
      throw e
    })
}
async function block(mode, cases, cycles, signal) {
  signal?.throwIfAborted()
  assert.ok(['fresh', 'cached'].includes(mode))
  assert.ok(Number.isInteger(cycles) && cycles > 0 && cycles <= 16)
  const start = tick()
  const result = await new Promise((resolve, reject) => {
    const worker = new Worker(__filename, {
      env: { ...process.env, FLIGHTTRACE_NO_METAL: '1', FLIGHTTRACE_BENCH_91: '1' },
      workerData: { xrEnergy91: true, mode, cases, cycles },
    })
    const abort = () => worker.terminate()
    signal?.addEventListener('abort', abort, { once: true })
    let report
    const timer = setTimeout(() => {
      worker.terminate()
      reject(Error('XR survey worker timed out'))
    }, 45000)
    worker.once('message', (r) => {
      report = r
    })
    worker.once('error', reject)
    worker.once('exit', (code) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      if (code || !report) reject(Error('Incomplete XR survey block'))
      else resolve(report)
    })
  })
  const end = tick()
  const operations = cycles * sequence.length
  assert.equal(result.solves + result.reuses, operations)
  return { mode, start, end, ms: end - start, operations, ...result }
}
function plan(pilots) {
  // Equal work on both sides; include one new worker and both fills per
  // cycle. Reserve sample margins and fail closed on very slow systems.
  assert.deepEqual(
    pilots.map((p) => p.mode),
    ['fresh', 'cached']
  )
  const models = pilots.map(({ ms, durations }) => {
    assert.equal(durations.length, 2)
    const warm = durations[1]
    assert.ok(Number.isFinite(ms) && ms > warm && warm > 0)
    return (cycles) => ms + (cycles - 2) * warm
  })
  let cycles = 2
  while (cycles <= 16 && models.some((ms) => ms(cycles) < 1950)) cycles++
  const expected = Math.max(...models.map((ms) => ms(cycles)))
  const intervals = Math.max(20, Math.ceil((1600 + 1.5 * expected) / 200))
  if (intervals > 80 || cycles > 16) throw Error('XR timing outside the bounded energy window')
  return { cycles, intervals }
}
module.exports = { controls, block, plan }
