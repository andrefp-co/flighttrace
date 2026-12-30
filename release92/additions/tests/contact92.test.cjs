'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const kernel = require('../mesh-bound92')
const adapter = require('../api/mesh92.cjs')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const reference = require('../docs/contact92.json')
const fixture = async () => {
  const s = await M.load()
  const d = { name: 'XR-AHE-1', edits: M.repairedEdits(s), equipment: P.defaults() }
  const parts = M.build(s, d.edits)
  assert.equal(parts.length, 96)
  assert.equal(
    parts.reduce((n, p) => n + p.pos.length / 9, 0),
    520842
  )
  return { s, d, parts }
}
test('92 exact patch bound covers the independently integrated 3D P82 FEM diagnostics', async () => {
  const { parts } = await fixture()
  const r = await kernel.review(parts)
  assert.equal(r.status, 'pass', r.reason)
  assert.deepEqual([r.lowerMillionths, r.upperMillionths], [356384, 469424])
  assert.equal(r.stressStatus, 'hold')
  assert.equal(r.designRelease, 'hold')
  assert.equal(
    r.lowerExact,
    '295770099573113683477766554706952172678115441/829919082476647320846149281261554632160000000'
  )
  assert.equal(r.upperExact, '1138967592407193706726979/2426311305120543750000000')
  assert.ok(kernel.certify(r))
  for (const row of [...reference.levels, reference.fullDomain32]) {
    assert.ok(row.patchMeanMm >= r.lowerMm && row.patchMeanMm <= r.upperMm)
    assert.ok(row.independentResidualN < 1e-8 && Math.abs(row.reactionN - 1) < 1e-7)
  }
  const n = Math.round(reference.levels.at(-1).patchMeanMm * 1e6)
  assert.equal(n, 381661)
  assert.equal(kernel.errorMillionths(n), 87763)
  assert.throws(() => kernel.errorMillionths(NaN))
  assert.throws(() => kernel.errorMillionths(0.38))
})
test('92 P82 rejects altered intervals, units, materials, geometry and cancelled work', async () => {
  const { parts } = await fixture()
  const r = await kernel.review(parts)
  const original = parts.find((p) => p.id === 'P82')
  for (const change of [
    { designRelease: 'pass' },
    { units: 'in' },
    { flightRelease: 'pass' },
    { stressStatus: 'pass' },
    { quantity: 'peak' },
    { upperMm: r.upperMm - 0.000001 },
    { patchMm: [2, 3] },
    { lowerExact: r.lowerExact + '0' },
    { pressureMPa: 0.26 },
    { source: 'wrong' },
    { surface: 'changed' },
    { patchMm: Array(2) },
  ])
    assert.throws(() => kernel.certify({ ...r, ...change }))
  const assess = async () => assert.equal((await kernel.review(parts)).status, 'hold')
  assert.equal((await kernel.review(parts, { signal: AbortSignal.abort() })).status, 'hold')
  original.part.material = 'PLA'
  await assess()
  original.part.material = 'PETG'
  const prior = original.pos.at(-1)
  original.pos[original.pos.length - 1] = prior + 0.125
  await assess()
  original.pos[original.pos.length - 1] = prior
  original.edit.omit = true
  await assess()
})
test('92 local P82 raw recipe guard, one reservation and scope of changes', async () => {
  const { s, d } = await fixture()
  const raw = M.stringify(d, s)
  assert.equal((await adapter.review('{}')).status, 'hold')
  assert.equal((await adapter.review('a'.repeat(524289))).status, 'hold')
  assert.equal((await adapter.review(raw, { signal: AbortSignal.abort() })).status, 'hold')
  const pending = adapter.review(raw)
  assert.equal((await adapter.review(raw)).status, 'hold')
  const r = await pending
  assert.equal(r.status, 'pass', r.reason)
  d.edits.P26 = { move: [0, 0, 1] }
  assert.deepEqual(await adapter.review(M.stringify(d, s)), r)
  d.edits.P82 = { move: [0, 0, 1] }
  assert.equal((await adapter.review(M.stringify(d, s))).status, 'hold')
})

test('92 rejects a change of material, ID or bar membership during the async digest', async () => {
  const { parts } = await fixture()
  for (const change of [
    (s, i) => { s[i].part.material = 'PLA' },
    (s, i) => { s[i].id = 'P83' },
    (s, i) => { s[i] = { ...s[i] } },
    (s, i) => { s[(i + 1) % s.length] = s[i] },
  ]) {
    const s = parts.slice()
    const i = s.findIndex((p) => p.id === 'P82')
    s[i] = structuredClone(s[i])
    const result = kernel.review(s)
    change(s, i)
    assert.equal((await result).status, 'hold')
  }
})
