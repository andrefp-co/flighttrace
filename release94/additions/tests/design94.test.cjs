'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const D = require('../design94')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const G = require('../geometry88')
const XR = require('../xr87')
const { compare } = require('../revision87')
async function fixture() {
  const parts = await M.load()
  const base = { name: 'XR-AHE-1', edits: M.repairedEdits(parts), equipment: P.defaults() }
  return { parts, base }
}
test('94 repeated design returns a new copy and checks its actual transition', async () => {
  const { parts, base } = await fixture()
  const s = await D.open(),
    old = await require('../design93').open()
  const shifted = structuredClone(base)
  shifted.edits.P26 = { ...base.edits.P26, move: [0, 0, 1] }
  for (const [i, d] of [base, shifted, base, shifted, shifted].entries()) {
    const a = old.run(d),
      b = s.run(d)
    assert.equal(compare(b.data, a.data).numbers, 11320)
    assert.equal(b.audit.reusedResult94, i >= 2)
    assert.equal(b.receipt.sectionChanged, a.receipt.sectionChanged)
    assert.deepEqual(b.receipt.changed, a.receipt.changed)
    assert.equal(b.receipt.scannedTriangles + b.receipt.reusedTriangles, 520842)
    if (i >= 2) assert.equal(b.receipt.scannedTriangles, 0)
    b.data.flight.boxes[0][0][0] = -200
    b.data.model.massKg = -1
    b.data.beam.rows[0][0] = []
    b.audit.reused.length = 0
  }
  s.reset()
  assert.equal(s.run(base).audit.reusedResult94, false)
  assert.throws(() => s.run({ ...base, illegal: 1 }))
  assert.equal(s.run(base).audit.captured93, 96)
  assert.equal(s.run(shifted, { full: true }).route.mode, 'full')
  assert.equal(s.run(shifted).audit.reusedResult94, false)
  const literal = M.build(parts, shifted.edits)
  compare(s.run(shifted).data, XR.create().run(literal, shifted, { full: true }).data)
})
test('94 fresh metadata and mutated editor vertices invalidate dependent outputs', async () => {
  const { parts, base } = await fixture()
  const editor = D.editor(parts)
  const geom = M.build(parts, base.edits)
  const run = () => editor.run(base, { parts: geom })
  const a = run()
  assert.equal(run().audit.reusedResult94, true)
  geom.find((p) => p.id === 'P26').pos[0] += 0.125
  const changed = run()
  assert.equal(changed.audit.reusedResult94, false)
  const file = JSON.parse(M.stringify(base, parts))
  compare(changed.data, XR.create().run(geom, file, { full: true }).data)
  assert.throws(() => editor.run(base, { parts: geom.slice().reverse() }))
  const renamed = { ...base, name: 'New revision' }
  const check = (await D.open()).run(renamed)
  assert.equal(check.audit.reusedResult94, false)
  assert.equal(a.receipt.status, 'pass')
})
test('94 certified cut is bound to plane, endpoints and immutable input', () => {
  const raw = { id: 'A', pos: new Float64Array([0, -1, 0, 1, 1, 0, 3, -1, 2]) }
  const check = G.checked(true)
  const a = G.capture93(raw)
  const first = check.review([a], 0)
  const second = check.review([a], 0.25)
  assert.notDeepEqual(first.slice.section, second.slice.section)
  const back = check.review([a], 0)
  assert.deepEqual(first.slice.section, back.slice.section)
  raw.pos[0] += 0.25
  assert.notDeepEqual(check.review([raw], 0).slice.section, first.slice.section)
  const copy = structuredClone(first.slice.section)
  copy.segments[0][0][0] += 1e-12
  assert.throws(() => G.create().verify([a], copy, 0))
})
