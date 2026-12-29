'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const S = require('../section87')
const G = require('../geometry88')
function part(id, y = 0) {
  return { id, pos: new Float64Array([0, y - 1, 0, 1, y + 1, 0, 3, y - 1, 2]) }
}
test('Changed section verification rejects tampering and retains a trusted snapshot', () => {
  const a = part('a'),
    b = part('b', 3),
    parts = [a, b]
  const audit = G.create()
  const full = S.full(parts, 0)
  assert.equal(audit.verify(parts, full, 0).scannedTriangles, 2)
  for (const mutate of [
    (x) => (x.ids[0] = 'b'),
    (x) => (x.chordMm += 1),
    (x) => (x.midZmm += 1),
    (x) => (x.x0 += 1),
    (x) => x.parts++,
    (x) => (x.sectionYmm = -0),
    (x) => x.segments.push(x.segments[0]),
    (x) => (x.segments[0][1][1] += Number.EPSILON),
    (x) => (x.segments[0][0][0] = -0),
    (x) => x.segments[0].reverse(),
    (x) => delete x.segments[0][1][0],
    (x) => (x.segments[0][1][1] = NaN),
  ]) {
    const wrong = structuredClone(full)
    mutate(wrong)
    assert.throws(() => audit.verify(parts, wrong, 0))
  }
  b.pos.set(a.pos)
  assert.throws(() => audit.verify(parts, full, 0))
  const now = S.full(parts, 0)
  const verified = audit.verify(parts, now, 0)
  assert.deepEqual(verified.changed, ['b'])
  assert.ok(verified.sectionChanged)
  assert.equal(verified.scannedTriangles, 1)
  assert.throws(() => audit.verify([b, a], now, 0))
  assert.equal(audit.verify([b, a], S.full([b, a], 0), 0).scannedTriangles, 0)
  assert.equal(audit.verify([a], S.full([a], 0), 0).sectionChanged, true)
  b.edit = { omit: true }
  assert.ok(audit.verify(parts, full, 0).sectionChanged)
  b.edit.omit = false
  assert.throws(() => audit.verify(parts, full, 0))
  b.pos[0] = Infinity
  assert.throws(() => audit.verify(parts, now, 0))
  assert.throws(() => audit.verify([a, a], full, 0))
  assert.throws(() =>
    audit.verify([a, { id: 'x', pos: new Float32Array(new SharedArrayBuffer(36)) }], full, 0)
  )
  audit.reset()
  assert.ok(audit.verify([a], S.full([a], 0), 0).baseline)
})
test('Block reuse does not hide mutation or a moved plane in the browser comparison path', () => {
  const sandbox = { Float32Array, Float64Array, ArrayBuffer }
  require('node:vm').runInNewContext(
    require('node:fs').readFileSync(require.resolve('../geometry88'), 'utf8'),
    sandbox
  )
  const v = new Float64Array(9 * 500 + 8)
  const a = { id: 'a', pos: v.subarray(2, -6) }
  for (let i = 0; i < 500; i++) a.pos.set(part('a').pos, i * 9)
  const g = sandbox.FTGeometry88.create()
  const base = S.full([a], 0)
  g.verify([a], base, 0)
  v[0] = 42
  assert.equal(g.verify([a], base, 0).scannedTriangles, 0)
  a.pos[9 * 200 + 2] = 3
  assert.throws(() => g.verify([a], base, 0))
  assert.equal(g.verify([a], S.full([a], 0), 0).scannedTriangles, 128)
  assert.equal(g.verify([a], S.full([a], 0.25), 0.25).scannedTriangles, 500)
  a.pos[0] = -0
  assert.equal(g.verify([a], S.full([a], 0.25), 0.25).scannedTriangles, 128)
})
test('All sign masks and vertices on the section plane follow the half-open edge convention', () => {
  const g = G.create()
  const a = part('a'),
    b = part('b')
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1])
      for (const z of [-1, 0, 1]) {
        b.pos[1] = x
        b.pos[4] = y
        b.pos[7] = z
        assert.equal(g.verify([a, b], S.full([a, b], 0), 0).status, 'pass')
      }
})
