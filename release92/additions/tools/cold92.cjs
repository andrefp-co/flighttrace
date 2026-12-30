'use strict'
// Run from the private 92 release. Example:
// node tools/cold92.cjs --rounds 6 --v90 ../FlightTrace-90 > cold.json
const started = performance.now()
const cpu = process.cpuUsage()
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const v8 = require('node:v8')

async function child(mode, root) {
  // Each fresh child loads exactly one implementation. No prior solve, index,
  // archive read, station map or persisted profile can prime this process.
  const at = (name) => require(path.join(root, name))
  const M = at('r14-mesh'),
    P = at('r14-properties'),
    X = at('xr87')
  const full = mode === 'direct'
  const session = X.create()
  // Charge the full cost of independent review to both releases. Only
  // direct recomputation receives no such charge or geometry snapshots.
  const verify = !full ? at('geometry88').create() : undefined
  const t0 = performance.now()
  const source = await M.load(undefined, { precompute: !full })
  const t1 = performance.now()
  if (M.isIndexed89) assert.equal(M.isIndexed89(source), !full)
  const d = { name: 'XR-AHE-1', edits: M.repairedEdits(source), equipment: P.defaults() }
  const recipe = M.parse(M.stringify(d, source), source)
  const parts = M.build(source, recipe.edits)
  const a = session.run(parts, recipe, { full, verifySection: !full })
  const numerical = performance.now()
  const receipt = a.receipt ?? verify?.verify(parts, a.data.section)
  const t2 = performance.now()
  const cpuFirst = process.cpuUsage(cpu)
  const first = P.cold88?.()
  const next = structuredClone(d)
  next.edits.P33 = { ...next.edits.P33, move: [0, 0, 1] }
  const t3 = performance.now()
  const q = M.parse(M.stringify(next, source), source)
  const changed = full ? M.build(source, q.edits) : parts.slice()
  if (!full) {
    const i = source.findIndex((s) => s.id === 'P33')
    changed[i] = M.apply(source[i], q.edits.P33)
  }
  const b = session.run(changed, q, { full, verifySection: !full })
  const changedReceipt = b.receipt ?? verify?.verify(changed, b.data.section)
  const t4 = performance.now()
  if (verify) {
    assert.equal(receipt.scannedTriangles, 520842)
    assert.deepEqual(changedReceipt.changed, ['P33'])
  }
  assert.equal(parts.length, 96)
  assert.equal(parts.filter(M.checked866).length, 9)
  assert.equal(
    parts.reduce((n, p) => n + p.pos.length / 9, 0),
    520842
  )
  assert.equal(a.data.dense.length, 81)
  assert.equal(b.data.dense.length, 81)
  if (mode === 'seeded') {
    assert.equal(first.staged, 105)
    assert.equal(first.used, 96)
  }
  if (full) assert.equal(first.used, 0)
  const timings = {
    importMs: t0 - started,
    loadMs: t1 - t0,
    firstNumericalMs: numerical - t1 - (a.checkedCutMs ?? 0),
    independentMs: t2 - numerical + (a.checkedCutMs ?? 0),
    firstReviewMs: t2 - t1,
    firstIncludingSetupMs: t2 - started,
    firstCpuMs: (cpuFirst.user + cpuFirst.system) / 1000,
    nextP33Ms: t4 - t3,
  }
  fs.writeFileSync(
    1,
    v8.serialize({ mode, timings, first, source: M.sourceHash, data: [a.data, b.data] })
  )
}

function main() {
  const { spawnSync } = require('node:child_process')
  const compare = require('../revision87').compare
  const root = path.resolve(__dirname, '..')
  const index = (flag) => process.argv.indexOf(flag)
  const rounds = index('--rounds') < 0 ? 6 : Number(process.argv[index('--rounds') + 1])
  const prior = index('--v90') < 0 ? null : path.resolve(process.argv[index('--v90') + 1])
  const modes = prior ? ['direct', 'seeded', 'v90'] : ['direct', 'seeded']
  const orders = prior
    ? [
        [0, 1, 2],
        [2, 1, 0],
        [1, 2, 0],
        [0, 2, 1],
        [2, 0, 1],
        [1, 0, 2],
      ]
    : [
        [0, 1],
        [1, 0],
      ]
  assert.ok(Number.isSafeInteger(rounds) && rounds >= 2 && rounds <= 60)
  let reference, source, counts
  const samples = []
  for (let i = 0; i < rounds; i++)
    for (const id of orders[i % orders.length]) {
      const mode = modes[id]
      const job = spawnSync(
        process.execPath,
        [__filename, '--child', mode, mode === 'v90' ? prior : root],
        { timeout: 90000, maxBuffer: 8 * 1024 * 1024 }
      )
      if (job.error) throw job.error
      if (job.status !== 0) throw Error(job.stderr.toString())
      const result = v8.deserialize(job.stdout)
      if (!reference) {
        assert.equal(mode, 'direct')
        reference = result.data
        source = result.source
      }
      assert.equal(source, result.source)
      counts = result.data.map((value, j) => compare(value, reference[j]))
      samples.push({ round: i + 1, mode, ...result.timings })
    }
  const median = (xs) => {
    const s = xs.slice().sort((a, b) => a - b)
    return (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2
  }
  const medians = {}
  for (const mode of modes) {
    const rows = samples.filter((r) => r.mode === mode)
    medians[mode] = {}
    for (const key of Object.keys(rows[0]).filter((k) => k.endsWith('Ms')))
      medians[mode][key] = median(rows.map((r) => r[key]))
  }
  const speedups = {}
  for (const mode of modes.filter((m) => m !== 'seeded')) {
    speedups[mode] = {}
    for (const key of ['firstIncludingSetupMs', 'firstCpuMs', 'firstReviewMs', 'nextP33Ms'])
      speedups[mode][key] = medians[mode][key] / medians.seeded[key]
  }
  console.log(
    JSON.stringify(
      {
        source,
        node: process.version,
        platform: process.platform,
        arch: process.arch,
        parts: 96,
        verifiedRepairs: 9,
        triangles: 520842,
        rounds,
        counts,
        timing:
          'Fresh Node processes in rotating order. First including setup covers imports, source I/O and verification, optional seed decoding and hashing, repair, build and expanded review. Each accelerated version pays the extra independent geometry verification for both revisions. In 90 independentMs also includes section production. OS disk caches may be warm. Excludes Node launch, comparison, UI and IPC. Second P33 shifts 1 mm along Z.',
        medians,
        speedups,
        samples,
      },
      null,
      2
    )
  )
}
if (process.argv[2] === '--child')
  child(process.argv[3], process.argv[4]).catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
else main()
