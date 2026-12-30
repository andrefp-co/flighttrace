'use strict'
// Compare two senders with the same approved geometry, output schema and
// verifier. Only one is allowed to keep its previously computed trajectory.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { gzipSync } = require('node:zlib')
const path = require('node:path')
const F = require('./flight92.cjs')
async function timed(action) {
  const start = performance.now()
  const result = await action()
  return { result, ms: performance.now() - start }
}
async function study() {
  const design = execFileSync(
    process.execPath,
    [path.join(__dirname, 'peer89.cjs'), 'send', '--p26'],
    { timeout: 30000 }
  )
  const direct = F.createSender(design),
    revision = F.createSender(design)
  const rows = [],
    batches = []
  let artifact
  for (const scenario of ['gust', 'calm', 'crosswind', 'power']) {
    const packets = []
    for (const [i, changes] of [
      [],
      [{ at: 1029, length: 20, pitch: 0.04, roll: 0.12 }],
      [{ at: 889, length: 28, pitch: 0.03, roll: -0.08 }],
      [{ at: 1180, length: 15, throttle: 0.33 }],
      [
        { at: 725, length: 12, roll: 0.16 },
        { at: 1020, length: 16, pitch: -0.03 },
      ],
      [{ at: 1110, length: 31, roll: 0.1 }],
    ].entries()) {
      const plan = Buffer.from(JSON.stringify({ scenario, steps: 1200, changes }))
      const methods = {
        direct: () => {
          direct.forgetFlight()
          return direct.prepare(plan)
        },
        revision: () => revision.prepare(plan),
      }
      const paired = {}
      for (const method of rows.length % 2 ? ['direct', 'revision'] : ['revision', 'direct'])
        paired[method] = await timed(methods[method])
      const { bytes, report } = paired.revision.result
      packets.push(bytes)
      assert.deepEqual(bytes, paired.direct.result.bytes)
      assert.equal(paired.direct.result.report.integrated, 1200)
      const expand = i === 1 && scenario === 'gust'
      const check = await timed(() => F.verify(design, bytes, { expand }))
      assert.equal(check.result.report.proof, report.proof)
      assert.equal(check.result.report.integrated, 1200)
      if (expand) {
        const exportJson = JSON.stringify({
          flightRelease: 'hold',
          receiptSha256: report.receiptSha256,
          ...check.result.history,
        })
        artifact = {
          designBytes: design.length,
          packetBytes: bytes.length,
          expandedBytes: Buffer.byteLength(exportJson),
          gzipExpandedBytes: gzipSync(exportJson, { level: 9 }).length,
        }
      }
      rows.push({
        scenario,
        index: i,
        fullMs: paired.direct.ms,
        revisionMs: paired.revision.ms,
        verifyMs: check.ms,
        integrated: report.integrated,
        reusedFrames: report.reusedFrames,
        frames: report.frames,
        numbers: report.numbers,
        packetBytes: bytes.length,
      })
    }
    const batch = await timed(() => F.verifyBatch(design, packets))
    assert.equal(batch.result.designChecks, 1)
    assert.equal(batch.result.flights.length, 6)
    for (const row of batch.result.flights) {
      assert.equal(row.integrated, 1200)
      assert.equal(row.reusedFrames, 0)
    }
    batches.push({ scenario, verifyMs: batch.ms, flights: batch.result.flights.length })
  }
  function summary(runs) {
    const sum = (key) => runs.reduce((n, r) => n + r[key], 0)
    return {
      cases: runs.length,
      fullMs: sum('fullMs'),
      revisionMs: sum('revisionMs'),
      verifyMs: sum('verifyMs'),
      senderRatio: sum('fullMs') / sum('revisionMs'),
      wins: runs.filter((r) => r.fullMs > r.revisionMs).length,
      fullSteps: 1200 * runs.length,
      integrated: sum('integrated'),
      reusedFrames: sum('reusedFrames'),
      verifiedFlightNumbers: sum('numbers'),
      packetBytes: sum('packetBytes'),
    }
  }
  const batchMs = batches.reduce((n, t) => n + t.verifyMs, 0)
  return {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    parts: 96,
    triangles: 520842,
    scope:
      'P26 +1 mm Z. 24 coupled flights with 1200 steps each. Both senders validate the same design and hash all required output. The full sender forgets flight state before each call. Each sender pays its first design verification once, including source loading. Receipt issuance and network transfer excluded. Recipient independently verifies each new packet with full source and direct integration. Receiver verification time reported separately. The receiver also timed four six-flight batches with one fresh aircraft review per batch and all flight steps freshly integrated. No hardware test or energy measurement.',
    artifact,
    batchReceiver: { batches, batchMs, ratio: summary(rows).verifyMs / batchMs },
    all: summary(rows),
    edits: summary(rows.filter((r) => r.index !== 0)),
    rows,
  }
}
if (require.main === module)
  study()
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => {
      console.error(e)
      process.exitCode = 1
    })
module.exports = { study }
