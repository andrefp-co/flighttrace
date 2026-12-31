'use strict'
// Equal-work measurements. No disk cache, benchmark state or previous
// integration is shared across test arms. OS file cache can stay warm.
const path = require('node:path')
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const { Worker, isMainThread, workerData, parentPort } = require('node:worker_threads')
const { promisify } = require('node:util')
const v8 = require('node:v8')
const source = '67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f'
const versions = ['v90', 'v93']
const tick = () => Number(process.hrtime.bigint()) / 1e6
const settings = () => ({ scenario: 'gust', dt: 0.01, seed: 75 })
const inputs = (sign) =>
  Array.from({ length: 1200 }, (_, i) =>
    sign && i >= 1020 && i < 1040 ? { roll: sign * 0.12, pitch: 0.04 } : {}
  )
function direct(D, model, setup, commands) {
  const sim = D.create(model, setup)
  const frames = [sim.state]
  for (const command of commands) {
    if (sim.state.stop) break
    frames.push(sim.step(command))
  }
  return { dt: sim.dt, trim: sim.trim, info: sim.info, frames }
}
function checkedFields({ dt, trim, info, frames }) {
  assert.equal(frames.length, 1201)
  return { dt, trim, info, frames }
}
async function first(root, full = false) {
  const at = (name) => require(path.join(root, name))
  const M = at('r14-mesh')
  const P = at('r14-properties')
  const engine = at('xr87').create()
  const src = await M.load(undefined, { precompute: !full })
  assert.equal(src.length, 96)
  assert.equal(M.sourceHash, source)
  const d = { name: 'XR-AHE-1', edits: M.repairedEdits(src), equipment: P.defaults() }
  const recipe = M.parse(M.stringify(d, src), src)
  const parts = M.build(src, recipe.edits)
  const result = engine.run(parts, recipe, { full, verifySection: !full })
  assert.equal(parts.filter(M.checked866).length, 9)
  assert.equal(
    parts.reduce((n, p) => n + p.pos.length / 9, 0),
    520842
  )
  if (!full) {
    const receipt = result.receipt ?? at('geometry88').create().verify(parts, result.data.section)
    assert.equal(receipt.scannedTriangles, 520842)
    assert.equal(receipt.coordinates, 7588)
  }
  assert.equal(result.data.liftCheck.status, 'pass')
  assert.equal(result.data.beamCheck.status, 'pass')
  return result.data
}
async function controls(root) {
  // Untimed oracle uses 90 with all reuse disabled, including geometry seeds.
  const previous = globalThis.SWORT_CONTINUUM
  try {
    globalThis.SWORT_CONTINUUM = { enabled: false }
    const review = await first(root, true)
    const D = require(path.join(root, 'r14-dynamics'))
    const flights = [0, 1, -1].map((sign) => {
      D.resetWing()
      return checkedFields(direct(D, review.model, settings(), inputs(sign)))
    })
    assert.notDeepEqual(flights[1].frames[1021], flights[2].frames[1021])
    return { review, flights }
  } finally {
    if (previous === undefined) delete globalThis.SWORT_CONTINUUM
    else globalThis.SWORT_CONTINUUM = previous
  }
}

function validCount(operations, limit) {
  assert.ok(Number.isSafeInteger(operations) && operations >= 1 && operations <= limit)
}
async function cold(root, mode, oracle, operations, signal) {
  const compare = require('../revision87').compare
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
    const { stdout } = await exec(process.execPath, [__filename, '--first', root], {
      signal,
      timeout: 30000,
      maxBuffer: 8 * 1024 * 1024,
      encoding: 'buffer',
      killSignal: 'SIGKILL',
      env: {
        PATH: process.env.PATH,
        ...(process.platform === 'win32' ? { SystemRoot: process.env.SystemRoot } : {}),
      },
    })
    const { cpu, data } = v8.deserialize(stdout)
    childrenUs += cpu.user + cpu.system
    const count = compare(data, oracle.review)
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

// Prepare the 110 exact inputs once using the pinned 90 recipe generator.
async function sweepControls(root, signal) {
  const { engine, edits, makeRunner } = require('./measure88.cjs')
  const e = engine(root)
  const src = await e.M.load()
  assert.equal(src.length, 96)
  assert.equal(e.M.sourceHash, source)
  const d = { name: 'XR-AHE-1', edits: e.M.repairedEdits(src), equipment: e.P.defaults() }
  const cases = edits(d, src, e.L)
  assert.equal(cases.length, 110)
  const reference = makeRunner(e, src, 'fast'),
    full = makeRunner(e, src, 'full')
  const sweep = []
  for (const { label, d: input } of [{ label: 'stock', d }, ...cases]) {
    signal.throwIfAborted()
    const { data, receipt } = reference(input)
    assert.equal(receipt.status, 'pass')
    require('../revision87').compare(data, full(input).data)
    sweep.push({ label, input, data, receipt })
    await new Promise((resolve) => setImmediate(resolve))
  }
  return { sweep }
}
async function sweepAction({ root, mode, oracle }) {
  const { engine, makeRunner } = require('./measure88.cjs')
  const { compare } = require('../revision87')
  const session = mode === 'v93' ? await require(path.join(root, 'design93')).open() : null
  if (session) assert.equal(session.captured, true)
  const e = session ? null : engine(root)
  const run = session ? session.run : makeRunner(e, await e.M.load(), 'fast')
  function apply(i) {
    const { input, data, receipt } = oracle.sweep[i]
    const result = run(input)
    assert.deepEqual(result.receipt, receipt)
    assert.equal(result.audit.triangles, 520842)
    const counts = compare(result.data, data)
    if (i === 0) assert.equal(counts.numbers, 11320)
    return { ...counts, avoided: 0 }
  }
  apply(0)
  return (i) => apply(1 + (i % 110))
}
async function flightAction({ root, mode, oracle }) {
  const compare = require('../revision87').compare
  const data = await first(root)
  assert.equal(compare(data, oracle.review).numbers, 11320)
  const D = require(path.join(root, 'r14-dynamics'))
  const history = mode === 'v93' ? require(path.join(root, 'replay91')).create() : null
  const setup = settings()
  const run = (commands) =>
    history ? history.run(data.model, setup, commands) : direct(D, data.model, setup, commands)
  const commands = [0, 1, -1].map(inputs)
  const base = checkedFields(run(commands[0]))
  compare(base, oracle.flights[0])
  let previous = 0
  function edit() {
    const i = previous === 1 ? 2 : 1
    const result = run(commands[i])
    const count = compare(checkedFields(result), oracle.flights[i])
    if (history) {
      assert.equal(result.audit.prefix, 1020)
      assert.equal(result.audit.avoided + result.audit.integrated, 1200)
      assert.ok(result.audit.avoided > 0)
    }
    previous = i
    return { numbers: count.numbers, avoided: result.audit?.avoided ?? 0 }
  }
  // Warm both solvers and checkers, then measure only actual changed edits.
  for (let i = 0; i < 12; i++) edit()
  return edit
}
async function workerTask(state) {
  const { mode, oracle } = state
  const edit = await (oracle.sweep ? sweepAction : flightAction)(state)
  parentPort.once('message', (operations) => {
    validCount(operations, 2048)
    assert.equal(operations % (oracle.sweep ? 110 : 2), 0)
    let numbers = 0,
      values = 0,
      avoided = 0
    const epochMs = Date.now()
    const cpuRead = process.threadCpuUsage || process.cpuUsage
    const cpuUsage = cpuRead()
    const start = tick()
    for (let i = 0; i < operations; i++) {
      const r = edit(i)
      values += r.values || 0
      numbers += r.numbers
      avoided += r.avoided
    }
    const end = tick()
    const cpu = cpuRead(cpuUsage)
    const cpuMs = (cpu.user + cpu.system) / 1000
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
      ...(oracle.sweep ? { values, receipts: operations } : { avoided }),
    })
  })
  parentPort.postMessage('ready')
}

async function runWorker(root, mode, oracle, operations, signal, measure) {
  signal.throwIfAborted()
  assert.ok(versions.includes(mode))
  validCount(operations, 2048)
  const worker = new Worker(__filename, {
    workerData: { root, mode, oracle },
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
function execute(task, root, mode, oracle, operations, signal, measure) {
  if (task === 'first') return measure(() => cold(root, mode, oracle, operations, signal))
  if (task === 'edit' || task === 'sweep')
    return runWorker(root, mode, oracle, operations, signal, measure)
  throw Error('Unknown task')
}

if (!isMainThread && workerData?.oracle) {
  workerTask(workerData).catch((e) => {
    throw e
  })
} else if (require.main === module) {
  if (process.argv[2] !== '--first' || process.argv.length !== 4)
    throw Error('Use the parent benchmark command')
  first(process.argv[3])
    .then((data) => {
      const fs = require('node:fs')
      const buf = v8.serialize({ data, cpu: process.cpuUsage() })
      for (let i = 0; i < buf.length; ) i += fs.writeSync(1, buf, i)
    })
    .catch((e) => {
      console.error(e)
      process.exitCode = 1
    })
}
module.exports = { source, controls, sweepControls, execute }
