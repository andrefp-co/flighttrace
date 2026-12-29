'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const M = require('../r14-mesh')
const S = require('../section87')
const G = require('../geometry88')
test('Independent verification covers the actual XR, all 96 edits and 99 restorations', async () => {
  const src = await M.load(),
    edits = M.repairedEdits(src),
    parts = M.build(src, edits)
  assert.equal(src.length, 96)
  assert.equal(parts.filter(M.checked866).length, 9)
  const index = S.create(),
    g = G.create()
  const metrics = {
    cases: 0,
    coordinates: 0,
    changedCuts: 0,
    scanned: 0,
    reused: 0,
    verifyMs: 0,
    fullMs: 0,
  }
  function compare(list) {
    const candidate = index.update(list)
    const start = performance.now()
    const r = g.verify(list, candidate.section)
    const middle = performance.now()
    const ref = S.full(list)
    metrics.fullMs += performance.now() - middle
    metrics.verifyMs += middle - start
    assert.deepEqual(candidate.section, ref)
    assert.equal(r.totalTriangles, 520842)
    assert.equal(r.scannedTriangles + r.reusedTriangles, r.totalTriangles)
    if (!r.baseline) assert.ok(r.reusedTriangles > 0)
    metrics.cases++
    metrics.coordinates += r.coordinates
    if (r.sectionChanged && !r.baseline) metrics.changedCuts++
    metrics.scanned += r.scannedTriangles
    metrics.reused += r.reusedTriangles
    return r
  }
  assert.equal(compare(parts).segments, 1897)
  for (const [i, p] of src.entries()) {
    const next = parts.slice()
    next[i] = M.apply(p, { ...edits[p.id], move: [0, 0, 1] })
    assert.deepEqual(compare(next).changed, [p.id])
    compare(parts)
  }
  for (const id of ['P51', 'P30', 'P33']) {
    const i = src.findIndex((p) => p.id === id),
      p = src[i],
      next = parts.slice()
    next[i] = M.apply(p, { ...edits[id], move: [0, 350.5 - (p.minMm[1] + p.maxMm[1]) / 2, 0] })
    assert.ok(compare(next).sectionChanged)
    assert.ok(compare(parts).sectionChanged)
  }
  assert.equal(metrics.cases, 199)
  assert.equal(metrics.coordinates, 1518224)
  assert.equal(metrics.changedCuts, 12)
  console.log('XR geometry review', metrics)
})
