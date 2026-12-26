'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const M = require('../r14-mesh'),
  P = require('../r14-properties'),
  R = require('../revision87'),
  X = require('../xr87')
const L = require('../linked')
test('87 compares the repaired XR and discards mutable results, failure and stale section state', async () => {
  const src = await M.load()
  const d = { name: 'XR', edits: M.repairedEdits(src), equipment: P.defaults() }
  const parts = M.build(src, d.edits)
  const t = X.create()
  const r = t.run(parts, d)
  assert.deepEqual(r.data.model.holdIds, [])
  assert.equal(r.data.model.parts.length, 96)
  assert.equal(r.data.beamCheck.outputs, 168)
  assert.equal(r.data.liftCheck.status, 'pass')
  const again = t.run(parts, d)
  assert.equal(again.audit.reused.length, 7)
  for (const k of ['wing', 'section', 'cruise', 'beam', 'lift'])
    assert.equal(again.audit[k], true, k)
  for (const row of [r, again]) {
    row.data.beam.rows[0][0][0] = 42
    row.data.linked.results.current.amps = 1000
    row.data.model.cgMm[0] = 123
    assert.throws(() => {
      row.data.section.segments[0][0][0] = 2
    })
  }
  const fresh = t.run(M.build(src, d.edits), d, { full: true })
  const count = R.compare(t.run(parts, d).data, fresh.data)
  assert.ok(count.numbers >= 11000)
  const more = { ...d, powerPack: { ...L.defaults(), wh: 121 } }
  const s = t.run(parts, more)
  assert.deepEqual(s.audit.recomputed, ['time', 'bom'])
  assert.equal(s.audit.cruise, false)
  assert.equal(s.audit.lift, true)
  R.compare(s.data, t.run(parts, more, { full: true }).data)
  const edited = structuredClone(d)
  edited.equipment[2].massG += 20
  const v = t.run(parts, edited)
  assert.equal(v.audit.beam, false)
  assert.equal(v.audit.lift, false)
  assert.equal(v.audit.section, true)
  R.compare(v.data, t.run(parts, edited, { full: true }).data)
  const bad = structuredClone(d)
  bad.equipment[0].massG = 0
  assert.throws(() => t.run(parts, bad))
  const restored = t.run(parts, d)
  assert.equal(restored.audit.section, false)
  assert.equal(restored.audit.reused.length, 0)
  R.compare(restored.data, fresh.data)
})
test('87 detects changed vertices with the same array identity and retains 86.6 repair holds', async () => {
  const src = await M.load(),
    v = M.build(src, M.repairedEdits(src))
  const i = v.findIndex((p) => p.id === 'P26')
  v[i] = { ...v[i], pos: v[i].pos.slice() }
  const prev = P.compute(v)
  v[i].pos[0] += 0.25
  const next = P.compute(v)
  assert.notDeepEqual(prev, next)
  assert.deepEqual(next, P.computeFresh(v))
  v.find((p) => p.id === 'P7').pos[0] += 0.25
  assert.throws(() => P.compute(v), /changed/)
})
