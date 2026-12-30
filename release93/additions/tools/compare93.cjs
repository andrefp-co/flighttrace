'use strict'
// Run only with the trusted extracted 90 build. Timed edits exclude source loading.
// The two engines have separate modules, inputs, per-part snapshots and private caches.
const { makeRunner, engine, edits, pair, sum } = require('./measure88.cjs')
const { compare } = require('../revision87')
const assert = require('node:assert/strict')
const path = require('node:path')
async function main(prior) {
  if (!prior) throw Error('Supply the local path to FlightTrace-90')
  const old = engine(path.resolve(prior)),
    next = engine(path.resolve(__dirname, '..'))
  assert.notEqual(old.P, next.P)
  const a = await old.M.load(),
    b = await next.M.load(),
    c = await old.M.load(undefined, { precompute: false })
  assert.equal(a.length, 96)
  assert.equal(old.M.sourceHash, next.M.sourceHash)
  assert.equal(old.M.isIndexed89(c), false)
  assert.deepEqual(a, c)
  assert.deepEqual(b, c)
  const initial = { name: 'XR-AHE-1', edits: old.M.repairedEdits(a), equipment: old.P.defaults() }
  const cases = edits(initial, a, old.L)
  const runners = {
    full: makeRunner(old, c, 'full'),
    v90: makeRunner(old, a, 'fast'),
    v93: require('./matrix93.cjs').timed(await require('../design93').open()),
  }
  const baseline = runners.full(initial)
  const first = runners.v93(initial)
  const base = compare(first.data, baseline.data)
  compare(runners.v90(initial).data, baseline.data)
  assert.equal(base.numbers, 11320)
  assert.equal(first.audit.triangles, 520842)
  const rows = []
  const orders = [
    ['full', 'v90', 'v93'],
    ['v90', 'v93', 'full'],
    ['v93', 'full', 'v90'],
    ['full', 'v93', 'v90'],
    ['v93', 'v90', 'full'],
    ['v90', 'full', 'v93'],
  ]
  for (const [i, input] of cases.entries()) {
    const results = {}
    for (const mode of orders[i % orders.length]) results[mode] = runners[mode](input.d)
    const { full, v90, v93 } = results
    const counts = compare(v93.data, full.data)
    assert.deepEqual(compare(v90.data, full.data), counts)
    assert.deepEqual(v90.receipt, v93.receipt)
    assert.equal(v93.data.model.parts.length, 96)
    assert.equal(v93.audit.triangles, 520842)
    assert.equal(v93.data.liftCheck.status, 'pass')
    assert.equal(v93.data.beamCheck.status, 'pass')
    rows.push({
      label: input.label,
      ...counts,
      full: full.ms,
      v90: v90.ms,
      v93: v93.ms,
      checkedSectionMs: v93.verifyMs,
      captured: v93.audit.captured93,
      reused: v93.audit.reused93,
      classified: v93.receipt.scannedTriangles,
      route: v93.route,
    })
  }
  assert.equal(rows.length, 110)
  const total = (key) => sum(rows.map((r) => r[key])) + base[key]
  const match = (old) => ({
    ...pair(rows, old, 'v93'),
    wins: rows.filter((r) => r.v93 < r[old]).length,
  })
  console.log(
    JSON.stringify(
      {
        platform: process.platform,
        arch: process.arch,
        node: process.version,
        source: next.M.sourceHash,
        parts: b.length,
        triangles: first.audit.triangles,
        edits: rows.length,
        base,
        exactNumbers: total('numbers'),
        exactValues: total('values'),
        unit: 'ms',
        full: match('full'),
        prior: match('v90'),
        rows,
      },
      null,
      2
    )
  )
}
;(process.argv[2]
  ? main(process.argv[2])
  : require('./reference92.cjs').withReference(path.resolve(__dirname, '..'), main)
).catch((e) => {
  console.error(e)
  process.exitCode = 1
})
