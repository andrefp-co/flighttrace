'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const S = require('../design93')
const G = require('../geometry88')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const XR = require('../xr87')
const { compare } = require('../revision87')
const fixture = async () => {
  const s = await M.load()
  return [s, { name: 'XR-AHE-1', edits: M.repairedEdits(s), equipment: P.defaults() }]
}
test('Snapshot and raw geometry separate mutable buffers, tampering and signed coordinates', () => {
  const raw = { id: 'A', pos: new Float64Array([0, -1, 0, 1, 1, 0, 3, -1, 2]) }
  const held = G.capture93(raw)
  assert.ok(Object.isFrozen(held))
  assert.deepEqual(Object.keys(held), ['id'])
  const verify = G.checked()
  const first = verify.review([held], 0)
  raw.pos[0] += 0.25
  assert.deepEqual(verify.review([held], 0).slice.section, first.slice.section)
  const fresh = verify.review([raw], 0)
  assert.notDeepEqual(fresh.slice.section, first.slice.section)
  raw.pos[0] = -0
  assert.deepEqual(verify.review([raw], 0).receipt.changed, ['A'])
  raw.pos[0] = +0
  assert.deepEqual(verify.review([raw], 0).receipt.changed, ['A'])
  assert.throws(() => G.create().verify([held], fresh.slice.section, 0))
})
test('XR session covers undo, mixed changes, a failed transaction and disabled reuse', async () => {
  const [s, d] = await fixture()
  const session = await S.open(),
    control = XR.create()
  const run = (input) => {
    const r = session.run(input)
    const full = control.run(M.build(s, input.edits), input, { full: true })
    assert.ok(compare(r.data, full.data).numbers > 10000)
    return r
  }
  const first = run(d)
  assert.equal(first.audit.captured93, 96)
  first.data.model.massKg = -1
  assert.equal(run(d).audit.reused93, 96)
  const next = structuredClone(d)
  for (const id of ['P26', 'P43', 'P66'])
    next.edits[id] = { ...next.edits[id], move: [0.13, -0.3, 0.51], rot: [0, 0.02, 0] }
  next.equipment[0].massG += 8
  assert.equal(run(next).audit.captured93, 3)
  assert.equal(run(d).audit.reused93, 96)
  assert.equal(session.run(next, { full: true }).route.mode, 'full')
  assert.throws(() => session.run({ ...d, illegal: 1 }))
  assert.equal(run(d).audit.captured93, 96)
  const flag = globalThis.SWORT_CONTINUUM
  try {
    globalThis.SWORT_CONTINUUM = { enabled: false }
    assert.equal(run(next).route.mode, 'full')
  } finally {
    if (flag === undefined) delete globalThis.SWORT_CONTINUUM
    else globalThis.SWORT_CONTINUUM = flag
  }
  session.reset()
  assert.equal(run(d).audit.captured93, 96)
})
test('Studio commits guard against in-place mutations and inconsistent ordering', async () => {
  const [s, d] = await fixture()
  const parts = M.build(s, d.edits)
  const editor = S.editor(s)
  const record = JSON.parse(M.stringify(d, s))
  const model = editor.prepare(parts, d)
  const r = editor.run(d, { parts, prepared: model })
  assert.equal(compare(r.data, XR.create().run(parts, record, { full: true }).data).numbers, 11320)
  assert.equal(editor.run(d, { parts }).audit.reused93, 96)
  const part = parts.find((g) => g.id === 'P26')
  part.pos[0] += 0.125
  const changed = editor.run(d, { parts })
  assert.ok(changed.audit.captured93 >= 1)
  compare(changed.data, XR.create().run(parts, record, { full: true }).data)
  assert.throws(() => editor.run(d, { parts: parts.slice().reverse() }), /transaction/)
  assert.throws(() => S.create([]))
  assert.equal(S.create(s).captured, false)
})
