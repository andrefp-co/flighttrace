'use strict'
// Use a trusted engineering tree. The solver never exports a private mesh unless
// --field is explicitly selected, for local comparison to the decimal reference.
const assert = require('node:assert/strict')
const M = require('../r14-mesh'),
  F = require('../fem90')
function timed(op) {
  const t = performance.now(),
    result = op()
  assert.equal(result.status, 'pass', result.reason)
  return [result, performance.now() - t]
}
const maxDelta = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])))
function compare(a, b) {
  assert.equal(a.claim.mesh, b.claim.mesh)
  assert.equal(a.id, b.id)
  assert.equal(a.loadN, b.loadN)
  const stats = {}
  for (const [key, err] of [
    ['displacementMm', 'displacementErrorMm'],
    ['stressMPa', 'stressErrorMPa'],
  ]) {
    assert.equal(a.claim[key].length, b.claim[key].length)
    const delta = maxDelta(a.claim[key], b.claim[key])
    assert.ok(delta <= a[err] + b[err])
    stats[key] = { count: a.claim[key].length, maxDelta: delta, sumOfBounds: a[err] + b[err] }
  }
  return stats
}
async function main() {
  const args = process.argv.slice(2)
  const source = await M.load(),
    edits = M.repairedEdits(source),
    parts = M.build(source, edits)
  assert.equal(parts.length, 96)
  assert.equal(
    parts.reduce((s, x) => s + x.pos.length / 9, 0),
    520842
  )
  assert.equal(parts.filter(M.checked866).length, 9)
  if (args[0] === '--field') {
    const [result] = timed(() =>
      F.create().review(parts, {
        id: args[1] ?? 'P82',
        bands: Number(args[2] ?? 8),
        loadN: Number(args[3] ?? 1),
      })
    )
    return console.log(JSON.stringify(result))
  }
  if (args.length)
    throw Error('Use no options for benchmarks or --field [P82 [8 [1]]] for the local reference')
  const runs = []
  for (const [id, bands] of [
    ['P82', 4],
    ['P82', 8],
    ['P82', 12],
    ['P83', 8],
    ['P76', 8],
    ['P77', 8],
  ]) {
    const session = F.create(),
      options = { id, bands }
    const [one, firstMs] = timed(() => session.review(parts, options))
    const changed = { ...options, loadN: 3 }
    const [three, reconstructedMs] = timed(() => session.review(parts, changed))
    const receiver = F.create()
    const [fresh, reviewColdMs] = timed(() =>
      receiver.review(parts, changed, JSON.parse(JSON.stringify(three.claim)))
    )
    const [warm, reviewWarmMs] = timed(() => receiver.review(parts, changed, three.claim))
    const [direct, fullCheckedMs] = timed(() =>
      F.create().review(parts, { ...changed, full: true })
    )
    assert.equal(three.method, 'reconstruct')
    assert.equal(fresh.method, 'verify')
    assert.equal(warm.setupReused, true)
    assert.equal(direct.method, 'solve')
    assert.deepEqual(fresh.claim, warm.claim)
    const { claim, ...oneN } = one
    runs.push({
      oneN,
      timingMs: { firstMs, reconstructedMs, reviewColdMs, reviewWarmMs, fullCheckedMs },
      load3N: compare(warm, direct),
    })
  }
  const supported = new Set(['P82', 'P83', 'P76', 'P77'])
  let screened = 0
  for (const p of parts) {
    if (supported.has(p.id)) continue
    const r = F.create().review(parts, { id: p.id })
    assert.equal(r.status, 'hold', p.id)
    screened++
  }
  console.log(
    JSON.stringify(
      {
        source: M.sourceHash,
        node: process.version,
        platform: process.platform,
        architecture: process.arch,
        parts: 96,
        checkedRepairs: 9,
        triangles: 520842,
        supported: [...supported],
        unsupported: screened,
        scope:
          'Timings include conforming remesh, solver and inverse certificate on a cold review. A warm review retains geometry, stiffness and a verified bound. All exclude shared XR load. Static screening only.',
        runs,
      },
      null,
      2
    )
  )
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
