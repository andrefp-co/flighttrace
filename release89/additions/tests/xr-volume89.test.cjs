'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const M = require('../r14-mesh'),
  P = require('../r14-properties'),
  V = require('../volume89')
test('96 real XR occurrences, 96 independent edits, 96 restorations and one separate full reconstruction', async () => {
  const source = await M.load(),
    ed = M.repairedEdits(source),
    parts = M.build(source, ed)
  const receiver = V.create()
  const start = performance.now()
  const r = receiver.check(parts)
  const baselineMs = performance.now() - start
  assert.equal(r.parts, 96)
  assert.equal(r.triangles, 520842)
  assert.equal(r.cells, 458856)
  assert.equal(r.envelopeMm3, 39155712)
  assert.equal(r.volumeMm3, 2479258.0227473676)
  let occupied = 0,
    delta = 0,
    edits = 0,
    checked = 0,
    reused = 0
  for (const [i, p] of parts.entries()) {
    const w = r.claim.parts[i]
    const exact = Number(BigInt('0x' + w.sixVolume447)) / 6 / 2 ** 447
    const approx = P.integrate(p)
    assert.equal(approx.sheet, false)
    delta = Math.max(delta, Math.abs(approx.volumeMm3 - exact))
    assert.ok(Math.abs(approx.volumeMm3 - exact) < 1e-5, p.id)
    const mesh = V.indexed(r, p.id)
    const replay = V.createTetra().check(mesh)
    assert.equal(replay.volumeMm3, w.voxels * 512)
    assert.equal(replay.cells, w.voxels * 6)
    occupied += replay.cells
  }
  assert.equal(occupied, r.cells)
  let changedMs = 0,
    fullMs = 0,
    first
  for (const [i, g] of source.entries()) {
    const id = g.id,
      changed = parts.slice()
    changed[i] = M.apply(g, { ...ed[id], move: [0, 0, 1] })
    const before = performance.now()
    const q = receiver.check(changed)
    const duration = performance.now() - before
    assert.deepEqual(q.changed, [id])
    assert.equal(q.checkedTriangles, changed[i].pos.length / 9)
    const one = V.create().check([changed[i]])
    assert.deepEqual(q.claim.parts[i], one.claim.parts[0])
    assert.equal(q.checkedCells, one.cells)
    assert.equal(q.checkedCells + q.reusedCells, q.cells)
    for (let j = 0; j < source.length; j++)
      if (i !== j) assert.deepEqual(q.claim.parts[j], r.claim.parts[j])
    edits++
    checked += q.checkedCells
    reused += q.reusedCells
    if (id === 'P26') {
      changedMs = duration
      const now = performance.now()
      const full = V.create().check(changed, JSON.parse(JSON.stringify(q.claim)))
      fullMs = performance.now() - now
      assert.equal(q.volumeMm3, full.volumeMm3)
      assert.equal(q.reusedCells, 446328)
      assert.equal(q.checkedCells, 12102)
      first = { checkedCells: q.checkedCells, reusedCells: q.reusedCells, volumeMm3: q.volumeMm3 }
    }
    assert.deepEqual(receiver.check(parts).claim, r.claim)
  }
  console.log(
    'XR tetrahedral checks',
    JSON.stringify({
      parts: r.parts,
      occupied,
      delta,
      edits,
      checked,
      reused,
      first,
      baselineMs,
      changedMs,
      fullMs,
      claimBytes: Buffer.byteLength(JSON.stringify(r.claim)),
    })
  )
})
