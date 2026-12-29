'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const F = require('../fem90'),
  M = require('../r14-mesh'),
  P = require('../r14-properties')
function valid(r) {
  assert.equal(r.status, 'pass', r.reason)
  assert.equal(r.designRelease, 'hold')
  assert.deepEqual(r.boreSegments, [72, 72])
  assert.equal(r.claim.stressMPa.length, r.cells * 6)
  assert.equal(r.claim.displacementMm.length, r.dofs)
  assert.ok(r.displacementErrorMm <= 1e-9)
  assert.ok(r.stressErrorMPa <= 1e-6)
}
test('96 XR occurrences screened, four actual two-bore articles verified against full checked solves', async () => {
  const source = await M.load(),
    stock = M.build(source, M.repairedEdits(source))
  assert.equal(stock.length, 96)
  assert.equal(stock.filter(M.checked866).length, 9)
  assert.equal(
    stock.reduce((a, p) => a + p.pos.length / 9, 0),
    520842
  )
  const f = F.create()
  let checked = 0,
    held = 0,
    compared = 0
  for (const part of stock) {
    const id = part.id
    const a = f.review(stock, { id })
    if (!['P76', 'P77', 'P82', 'P83'].includes(id)) {
      assert.equal(a.status, 'hold')
      held++
      continue
    }
    valid(a)
    assert.equal(a.cells, 558)
    assert.equal(a.nodes, 350)
    assert.equal(a.dofs, 186)
    assert.ok(Math.abs(a.volumeMm3 - P.integrate(part).volumeMm3) < 1e-7)
    const b = f.review(stock, { id, loadN: 3 })
    valid(b)
    assert.equal(b.method, 'reconstruct')
    assert.equal(b.setupReused, true)
    const independent = F.create()
    const claim = JSON.parse(JSON.stringify(b.claim))
    const replay = independent.review(stock, { id, loadN: 3 }, claim)
    valid(replay)
    assert.equal(replay.method, 'verify')
    const full = independent.review(stock, { id, loadN: 3, full: true })
    valid(full)
    for (const [field, err] of [
      ['displacementMm', 'displacementErrorMm'],
      ['stressMPa', 'stressErrorMPa'],
    ]) {
      for (const [i, value] of full.claim[field].entries()) {
        assert.ok(Math.abs(value - replay.claim[field][i]) <= full[err] + replay[err])
        compared++
      }
    }
    checked++
  }
  assert.deepEqual([checked, held, compared], [4, 92, 14136])
})
test('P82 exact holes, in-place changes, stale peer fields and independent mesh sensitivity', async () => {
  const s = await M.load(),
    parts = M.build(s, M.repairedEdits(s)),
    f = F.create()
  const rows = [4, 8, 12].map((bands) => f.review(parts, { bands }))
  rows.forEach(valid)
  const r = rows[1]
  assert.ok(rows[2].maxDisplacementMm - r.maxDisplacementMm > 0.01)
  assert.ok(r.maxDisplacementMm - rows[0].maxDisplacementMm > 0.009)
  assert.equal(r.volumeMm3, 672.6104798254892)
  const p = parts[81]
  // Every input has binary32 coordinates. A geometry update of the same
  // typed array must also invalidate all stiffness and support records.
  const repeat = f.review(parts)
  assert.equal(repeat.method, 'solve')
  for (let i = 2; i < p.pos.length; i += 3) p.pos[i] *= 2
  const changed = f.review(parts)
  valid(changed)
  assert.equal(changed.setupReused, false)
  assert.equal(changed.volumeMm3, 2 * r.volumeMm3)
  assert.notEqual(changed.maxDisplacementMm, r.maxDisplacementMm)
  assert.equal(f.review(parts, {}, r.claim).status, 'hold')
  const trial = M.apply(s[81], { move: [0, 0, 1] })
  parts[81] = trial
  valid(f.review(parts))
  assert.equal(f.review(parts, {}, r.claim).status, 'hold')
})
