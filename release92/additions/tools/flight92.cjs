'use strict'
// Fixed-model flight changes. The shared, locally approved design receipt binds
// the solver stamp, source archive, edits, and all eleven design review groups.
const { createHash } = require('node:crypto')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const D = require('../r14-dynamics')
const E = require('../evidence89')
const L = require('../linked')
const Replay = require('../replay91')
const pressure = require('../api/thermal89.cjs').create()
require('../continuum-build')
const format = 'XR92/1'
const limit = 8192
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
function need(ok, message) {
  if (!ok) throw Error(message)
}
function object(o, allowed) {
  need(
    o &&
      Object.getPrototypeOf(o) === Object.prototype &&
      Object.keys(o).every((k) => allowed.includes(k)),
    'Unsupported flight field'
  )
}
function parse(bytes, size) {
  need(
    Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= size,
    'Invalid flight file size'
  )
  return JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
}
const integer = (x, min, max) =>
  Number.isSafeInteger(x) && x >= min && x <= max && !Object.is(x, -0)
function normalize(plan) {
  object(plan, ['scenario', 'steps', 'changes'])
  const { scenario, steps } = plan
  need(['calm', 'gust', 'crosswind', 'power'].includes(scenario), 'Unsupported flight scenario')
  need(integer(steps, 1, 3000), 'Use 1 to 3000 fixed steps')
  need(Array.isArray(plan.changes) && integer(plan.changes.length, 0, 32), 'Use up to 32 changes')
  let next = 0
  const changes = plan.changes.map((c) => {
    object(c, ['at', 'length', 'pitch', 'roll', 'throttle'])
    need(
      integer(c.at, next, steps - 1) && integer(c.length, 1, steps - c.at),
      'Check control change order and span'
    )
    next = c.at + c.length
    const delta = { at: c.at, length: c.length }
    for (const axis of ['pitch', 'roll', 'throttle'])
      if (Object.hasOwn(c, axis)) {
        const x = c[axis]
        need(
          Number.isFinite(x) && !Object.is(x, -0) && x >= (axis === 'throttle' ? 0 : -1) && x <= 1,
          'Control outside range'
        )
        if (axis === 'throttle' || x !== 0) delta[axis] = x
      }
    need(Object.keys(delta).length > 2, 'Empty control change')
    return delta
  })
  return { scenario, steps, changes }
}
function packet(bytes, design) {
  const p = parse(bytes, limit)
  object(p, ['format', 'design', 'plan', 'proof'])
  need(p.format === format && p.design === sha(design), 'Use the agreed design receipt')
  need(typeof p.proof === 'string' && /^[0-9a-f]{64}$/.test(p.proof), 'Invalid flight proof')
  const header = { format, design: p.design, plan: normalize(p.plan) }
  need(
    bytes.equals(Buffer.from(JSON.stringify({ ...header, proof: p.proof }))),
    'Noncanonical flight packet'
  )
  return { header, proof: p.proof }
}
async function cool() {
  need(!['serious', 'critical'].includes((await pressure.read()).level), 'Workstation cooling hold')
}
async function aircraft(raw, fresh) {
  const receipt = parse(raw, E.limit)
  need(
    receipt?.format === 'XR89/1' &&
      receipt.source === M.sourceHash &&
      receipt.build === globalThis.ContinuumBuild,
    'Use the same verified build and aircraft'
  )
  await cool()
  const source = await M.load(undefined, { precompute: !fresh })
  need(source.length === 96 && !(fresh && M.isIndexed89(source)), 'Wrong source mode')
  const report = await E.create(source).verify(raw.toString('utf8'), { full: fresh })
  need(
    report.status === 'match' &&
      report.proof === receipt.proof &&
      (!fresh || (report.linkedReused === 0 && report.reusedTriangles === 0)),
    'Design replay failed'
  )
  const { design } = report
  const parts = M.build(source, design.edits)
  const model = (fresh ? P.computeFresh : P.compute)(parts, design.equipment, design)
  const batteryMassG = design.equipment.find((e) => e.id === 'battery')?.massG
  const powerPack = design.powerPack ?? L.defaults()
  const triangles = parts.reduce((n, p) => n + p.pos.length / 9, 0)
  need(
    !model.holdIds.length &&
      !model.omittedIds.length &&
      model.parts.length === 96 &&
      batteryMassG > 0 &&
      triangles === report.scannedTriangles,
    'Use a complete, repaired 96-part XR with battery'
  )
  await cool()
  return { model, batteryMassG, powerPack, triangles, designNumbers: report.counts.numbers }
}
function steps(plan) {
  const inputs = Array.from({ length: plan.steps }, () => ({}))
  for (const { at, length, ...control } of plan.changes)
    for (let i = at; i < at + length; i++) inputs[i] = control
  return inputs
}
function full(model, opts, inputs) {
  // Synchronous work scoped to this CLI process. Neither checkpoints nor
  // staged wing solutions are allowed in the independent integration.
  const prior = globalThis.SWORT_CONTINUUM
  try {
    globalThis.SWORT_CONTINUUM = { enabled: false }
    D.resetWing()
    const sim = D.create(model, opts)
    const frames = [sim.state]
    for (const c of inputs) {
      if (sim.state.stop) break
      frames.push(sim.step(c))
    }
    return { dt: sim.dt, trim: sim.trim, info: sim.info, frames }
  } finally {
    if (prior === undefined) delete globalThis.SWORT_CONTINUUM
    else globalThis.SWORT_CONTINUUM = prior
  }
}
function count(t) {
  if (typeof t === 'number') return 1
  if (!t || typeof t !== 'object') return 0
  let n = 0
  for (const v of Object.values(t)) n += count(v)
  return n
}
// Reuse a digest only for an ordered block of the very same frozen frames
// from this one private replay session. The recipient hashes every frame.
async function fingerprint(header, history, prior) {
  const { dt, trim, info, frames } = history
  const blocks = []
  let reusedFrames = 0,
    numbers = count({ dt, trim, info })
  for (let i = 0; i < frames.length; i += Replay.stride) {
    const batch = frames.slice(i, i + Replay.stride)
    const slot = prior?.blocks[blocks.length]
    if (
      slot &&
      slot.length === batch.length &&
      batch.every((frame, j) => frame === prior.frames[i + j] && Object.isFrozen(frame))
    ) {
      blocks.push(slot)
      reusedFrames += batch.length
    } else {
      blocks.push({ length: batch.length, numbers: count(batch), hash: await E.digest([i, batch]) })
    }
    numbers += blocks.at(-1).numbers
  }
  const proof = await E.digest([header, dt, trim, info, frames.length, blocks])
  return { proof, numbers, reusedFrames, blocks, frames }
}
async function calculate(airframe, header, sender, expand = false) {
  const { model, powerPack, batteryMassG, triangles, designNumbers } = airframe
  const { plan } = header
  const opts = {
    scenario: plan.scenario,
    dt: 0.01,
    seed: 75,
    assist: true,
    powerPack,
    batteryMassG,
  }
  const commands = steps(plan)
  const history = sender ? sender.session.run(model, opts, commands) : full(model, opts, commands)
  need(history.frames.length === plan.steps + 1, 'Flight ended before the requested horizon')
  const checked = await fingerprint(header, history, sender?.previous)
  await cool()
  if (sender) sender.previous = checked
  const { proof, numbers, reusedFrames } = checked
  const report = {
    status: 'match',
    proof,
    numbers,
    designNumbers,
    parts: 96,
    triangles,
    frames: history.frames.length,
    integrated: sender ? history.audit.integrated : plan.steps,
    reusedFrames,
    method: sender ? history.audit.mode : 'full-source',
    flightRelease: 'hold',
  }
  return { report, ...(expand ? { history } : {}) }
}
function copyDesign(raw) {
  need(Buffer.isBuffer(raw) && raw.length > 0 && raw.length <= E.limit, 'Invalid design file size')
  return Buffer.from(raw)
}
// A private session belongs to exactly one approved aircraft. Its first
// requested history starts from trim. Subsequent revisions reuse exact state.
// There is no prerequisite untimed integration or synthetic initial flight.
function createSender(raw) {
  const design = copyDesign(raw)
  const sender = { session: Replay.create() }
  let busy = false,
    airframe
  async function prepare(planBytes) {
    need(!busy, 'Wait for the active revision')
    busy = true
    try {
      const header = { format, design: sha(design), plan: normalize(parse(planBytes, limit)) }
      await cool()
      airframe ||= await aircraft(design, false)
      const { report } = await calculate(airframe, header, sender)
      const bytes = Buffer.from(JSON.stringify({ ...header, proof: report.proof }))
      need(bytes.length <= limit, 'Flight packet too large')
      return {
        bytes,
        report: { ...report, status: 'prepared', bytes: bytes.length, receiptSha256: sha(bytes) },
      }
    } catch (e) {
      sender.session.reset()
      sender.previous = airframe = undefined
      throw e
    } finally {
      busy = false
    }
  }
  // Free an entire trajectory without rebuilding a verified inspection model.
  function forgetFlight() {
    need(!busy, 'Wait for the active revision')
    sender.session.reset()
    sender.previous = undefined
  }
  return Object.freeze({ prepare, forgetFlight })
}
function request(bytes, design) {
  const { header, proof } = packet(bytes, design)
  // Capture identity before the first await. Later caller-owned writes cannot
  // change the bytes for which a direct replay is acknowledged.
  return { header, proof, bytes: bytes.length, receiptSha256: sha(bytes) }
}
async function checkedFlight(airframe, parsed, expand = false) {
  const { header, proof, bytes, receiptSha256 } = parsed
  const { report, history } = await calculate(airframe, header, null, expand)
  need(report.proof === proof, 'Independent flight replay differs')
  return { report: { ...report, bytes, receiptSha256 }, history }
}
async function verify(raw, bytes, { expand = false } = {}) {
  const design = copyDesign(raw)
  const parsed = request(bytes, design)
  return checkedFlight(await aircraft(design, true), parsed, expand)
}
// One private copy of the approved aircraft per explicit receiver batch.
// Every flight still starts from trim and every frame is rehashed locally.
async function verifyBatch(raw, deliveries) {
  const design = copyDesign(raw)
  need(
    Array.isArray(deliveries) && deliveries.length > 0 && deliveries.length <= 16,
    'Expected 1 to 16 packets'
  )
  const parsed = deliveries.map((bytes) => request(bytes, design))
  const airframe = await aircraft(design, true)
  const flights = []
  for (const item of parsed) {
    const { report } = await checkedFlight(airframe, item)
    flights.push({ ...report, method: 'full-flight' })
  }
  return {
    status: 'match',
    method: 'full-source-batch',
    designChecks: 1,
    flightRelease: 'hold',
    flights,
  }
}
module.exports = Object.freeze({ createSender, verify, verifyBatch, limit, normalize, packet })
