'use strict'
// Equal-work measurements. No mutable session or
// solver state is shared across test arms. OS file cache can stay warm.
const path = require('node:path')
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads')
const { promisify } = require('node:util')
const v8 = require('node:v8')
const source = '67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f'
const versions = ['v93', 'v94']
const tick = () => Number(process.hrtime.bigint()) / 1e6

const compare = require('../revision87').compare
async function open(mode) {
  assert.ok(versions.includes(mode))
  const session = await (mode === 'v93' ? require('../design93') : require('../design94')).open()
  assert.equal(session.captured, true)
  return session
}
// Force the same inputs through the full reference before opening any
// meter. The timing runs compare against its stored numerical answers.
async function controls(task, signal) {
  const { engine, edits, makeRunner } = require('./measure88.cjs')
  const e = engine(path.resolve(__dirname, '..'))
  const src = await e.M.load()
  assert.equal(src.length, 96)
  assert.equal(e.M.sourceHash, source)
  const d = { name: 'XR-AHE-1', edits: e.M.repairedEdits(src), equipment: e.P.defaults() }
  const cases = task === 'sweep' ? edits(d, src, e.L) : []
  assert.equal(cases.length, task === 'sweep' ? 110 : 0)
  const reference = await open('v93')
  const full = makeRunner(e, src, 'full')
  const oracle = []
  for (const { d: input } of [{ d }, ...cases]) {
    signal.throwIfAborted()
    const { data, receipt, audit } = reference.run(input)
    assert.equal(receipt.status, 'pass')
    assert.equal(audit.triangles, 520842)
    const direct = full(input).data
    compare(data, direct)
    oracle.push({ input, data: direct, receipt })
    await new Promise((r) => setImmediate(r))
  }
  return oracle
}
function checked(result, expected) {
  // Counts of rescanned triangles may change with exact-geometry reuse.
  // All semantic receipt fields and every coordinate must still agree.
  const sameSection = (receipt) => {
    const { scannedTriangles, reusedTriangles, ...evidence } = receipt
    for (const n of [scannedTriangles, reusedTriangles])
      assert.ok(Number.isSafeInteger(n) && n >= 0)
    assert.equal(scannedTriangles + reusedTriangles, 520842)
    assert.equal(evidence.totalTriangles, 520842)
    assert.equal(evidence.status, 'pass')
    return evidence
  }
  assert.deepEqual(sameSection(result.receipt), sameSection(expected.receipt))
  assert.equal(result.triangles, 520842)
  return compare(result.data, expected.data)
}
function calculate(session, input) {
  const { data, receipt, audit } = session.run(input)
  return { data, receipt, triangles: audit.triangles }
}
function validCount(operations, limit) {
  assert.ok(Number.isSafeInteger(operations) && operations >= 1 && operations <= limit)
}
async function cold(mode, oracle, operations, signal) {
  assert.ok(versions.includes(mode))
  validCount(operations, 64)
  const exec = promisify(execFile)
  let numbers = 0,
    childrenUs = 0
  const epochMs = Date.now()
  const cpuUsage = process.cpuUsage()
  const start = tick()
  for (let i = 0; i < operations; i++) {
    signal.throwIfAborted()
    const { stdout } = await exec(
      process.execPath,
      [__filename, '--first', mode, JSON.stringify(oracle[0].input)],
      {
        signal,
        timeout: 30000,
        maxBuffer: 8 * 1024 * 1024,
        encoding: 'buffer',
        killSignal: 'SIGKILL',
        env: {
          PATH: process.env.PATH,
          ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
        },
      }
    )
    const { cpu, result } = v8.deserialize(stdout)
    childrenUs += cpu.user + cpu.system
    const count = checked(result, oracle[0])
    assert.equal(count.numbers, 11320)
    numbers += count.numbers
  }
  const end = tick()
  signal.throwIfAborted()
  const cpu = process.cpuUsage(cpuUsage)
  const cpuMs = (cpu.user + cpu.system + childrenUs) / 1000
  return {
    mode,
    start,
    end,
    epochMs,
    endEpochMs: Date.now(),
    cpuMs,
    ms: end - start,
    operations,
    numbers,
  }
}

async function first(mode, input) {
  const session = await open(mode)
  return calculate(session, input)
}
async function workerTask({ mode, oracle }) {
  const session = await open(mode)
  assert.equal(oracle.length, 111)
  const apply = (i) => checked(calculate(session, oracle[i].input), oracle[i])
  assert.equal(apply(0).numbers, 11320)
  parentPort.once('message', (operations) => {
    validCount(operations, 2048)
    assert.equal(operations % 110, 0)
    let numbers = 0,
      values = 0
    const epochMs = Date.now()
    const cpuRead = process.threadCpuUsage || process.cpuUsage
    const cpuUsage = cpuRead()
    const start = tick()
    for (let i = 0; i < operations; i++) {
      const r = apply((i % 110) + 1)
      values += r.values
      numbers += r.numbers
    }
    const end = tick()
    const cpu = cpuRead()
    const cpuMs = (cpu.user + cpu.system - cpuUsage.user - cpuUsage.system) / 1000
    parentPort.postMessage({
      mode,
      start,
      end,
      epochMs,
      endEpochMs: Date.now(),
      cpuMs,
      ms: end - start,
      operations,
      numbers,
      values,
      receipts: operations,
    })
  })
  parentPort.postMessage('ready')
}
async function runWorker(mode, oracle, operations, signal, measure) {
  signal.throwIfAborted()
  assert.ok(versions.includes(mode))
  validCount(operations, 2048)
  const worker = new Worker(__filename, {
    workerData: { mode, oracle },
    env: {
      PATH: process.env.PATH,
      ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
    },
  })
  const stop = () => void worker.terminate()
  const receive = () =>
    new Promise((resolve, reject) => {
      function clear() {
        clearTimeout(timeout)
        worker.off('error', fail)
        worker.off('exit', exit)
        worker.off('message', done)
      }
      function fail(e) {
        clear()
        reject(e)
      }
      function exit() {
        fail(signal.reason || Error('XR worker exited early'))
      }
      function done(r) {
        clear()
        resolve(r)
      }
      const timeout = setTimeout(() => fail(Error('XR worker timed out')), 30000)
      worker.once('error', fail)
      worker.once('exit', exit)
      worker.once('message', done)
    })
  signal.addEventListener('abort', stop, { once: true })
  try {
    assert.equal(await receive(), 'ready')
    return await measure(async () => {
      signal.throwIfAborted()
      const output = receive()
      worker.postMessage(operations)
      const result = await output
      signal.throwIfAborted()
      return result
    })
  } finally {
    signal.removeEventListener('abort', stop)
    await worker.terminate()
  }
}
function execute(task, mode, oracle, operations, signal, measure) {
  if (task === 'first') return measure(() => cold(mode, oracle, operations, signal))
  if (task === 'sweep') return runWorker(mode, oracle, operations, signal, measure)
  throw Error('Unknown task')
}

if (!isMainThread && workerData?.oracle) {
  workerTask(workerData).catch((e) => {
    throw e
  })
} else if (require.main === module) {
  if (process.argv[2] !== '--first' || process.argv.length !== 5)
    throw Error('Use the parent benchmark command')
  first(process.argv[3], JSON.parse(process.argv[4]))
    .then((result) => {
      const fs = require('node:fs')
      const buf = v8.serialize({ result, cpu: process.cpuUsage() })
      for (let i = 0; i < buf.length; ) i += fs.writeSync(1, buf, i)
    })
    .catch((e) => {
      console.error(e)
      process.exitCode = 1
    })
}
module.exports = { source, controls, execute, checked }
