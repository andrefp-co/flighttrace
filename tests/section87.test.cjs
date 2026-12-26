'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const S = require('../section87')
function plate(id, y = 0, z = 1) {
  return {
    id,
    pos: new Float32Array([
      0,
      y - 1,
      z,
      4,
      y - 1,
      z,
      0,
      y + 1,
      z + 2,
      0,
      y + 1,
      z + 2,
      4,
      y - 1,
      z,
      4,
      y + 1,
      z + 2,
    ]),
  }
}
test('section87 computes a known cut and returns a deeply immutable result', () => {
  const p = [plate('A')],
    index = S.create()
  const a = index.update(p, 0)
  assert.deepEqual(a.section, {
    sectionYmm: 0,
    parts: 1,
    ids: ['A'],
    x0: 0,
    chordMm: 4,
    midZmm: 2,
    segments: [
      [
        [0.5, 0],
        [0, 0],
      ],
      [
        [0.5, 0],
        [1, 0],
      ],
    ],
  })
  assert.throws(() => {
    a.section.segments[0][0][0] = 17
  }, TypeError)
  assert.equal(index.update(structuredClone(p), 0).section, a.section)
  index.reset()
  assert.equal(index.update(p, 0).reused, false)
})
test('section87 detects entrants, departures and in-place mutation despite stale part metadata', () => {
  const index = S.create(),
    a = plate('A'),
    b = plate('B', 10)
  b.minMm = [0, 9, 0]
  b.maxMm = [4, 11, 2]
  const p = [a, b]
  function compare(reused) {
    const r = index.update(p, 0)
    assert.equal(r.reused, reused)
    assert.deepEqual(r.section, S.full(p, 0))
    return r
  }
  assert.deepEqual(compare(false).scanned, ['A'])
  b.pos[0] += 1
  assert.deepEqual(compare(true).changed, ['B'])
  b.pos.set(plate('B', 0, 4).pos)
  assert.deepEqual(compare(false).scanned, ['B'])
  b.pos[0] += 1
  assert.deepEqual(compare(false).changed, ['B'])
  b.edit = { omit: true }
  assert.deepEqual(compare(false).section.ids, ['A'])
  b.edit.omit = false
  compare(false)
  p.reverse()
  assert.deepEqual(compare(false).section.ids, ['B', 'A'])
  b.pos.set(plate('B', -4).pos)
  assert.deepEqual(compare(false).scanned, [])
  p.shift()
  assert.equal(compare(false).section.parts, 1)
})
test('section87 honors the half-open boundary, differing station and a new contributor', () => {
  const index = S.create(),
    p = [plate('A', 0), plate('B', 2, 3)]
  assert.deepEqual(index.update(p, -1).section.ids, ['A'])
  const next = index.update(p, 1)
  assert.equal(next.reused, false)
  assert.deepEqual(next.section.ids, ['B'])
  assert.deepEqual(next.section, S.full(p, 1))
  p.push(plate('C', 2, 5))
  assert.deepEqual(index.update(p, 1).section.ids, ['B', 'C'])
  assert.throws(() => index.update(p, 3), /missing/)
  assert.equal(index.update(p, 1).reused, false)
})
test('section87 rejects malformed, ambiguous or invalid sections instead of returning stale geometry', () => {
  for (const parts of [
    [],
    [plate('A'), plate('A')],
    [{ id: 'A', pos: [1, 2] }],
    [{ id: 'A', pos: new Float64Array(9) }],
    [{ ...plate('A'), edit: { omit: 'false' } }],
    [{ id: 'A', pos: Array(9).fill(NaN) }],
    [{ ...plate('A'), edit: { omit: true } }],
  ]) {
    assert.throws(() => S.create().update(parts, 0))
    assert.throws(() => S.full(parts, 0))
  }
  const a = plate('A'),
    b = plate('B', -3),
    index = S.create()
  index.update([a, b], 0)
  b.pos[4] = Infinity
  assert.throws(() => index.update([a, b], 0), /non-finite/)
  assert.throws(() => index.update([a], NaN), /station/)
  assert.throws(() =>
    index.update([{ id: 'X', pos: new Float32Array(new SharedArrayBuffer(36)) }], 0)
  )
})
test('section87 browser path compares bytes on subarray views including same-object mutations', () => {
  const sandbox = { Float32Array, Float64Array, ArrayBuffer }
  const filename = require.resolve('../section87')
  require('node:vm').runInNewContext(require('node:fs').readFileSync(filename, 'utf8'), sandbox)
  const index = sandbox.FTSection87.create()
  const a = plate('A'),
    v = new Float32Array(30)
  v.set(a.pos, 5)
  a.pos = v.subarray(5, 23)
  assert.equal(index.update([a], 0).reused, false)
  v[0] = 123
  assert.equal(index.update([a], 0).reused, true)
  v[5] += 2
  const r = index.update([a], 0)
  assert.equal(r.reused, false)
  assert.deepEqual(structuredClone(r.section), S.full([a], 0))
})
test('section87 deterministic random edits match complete extraction at each step', () => {
  const index = S.create(),
    parts = Array.from({ length: 20 }, (_, i) => plate(String(i), i > 0 ? i - 10 : 0, i))
  let seed = 87
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 120; i++) {
    const p = parts[1 + Math.floor(rand() * 19)]
    p.edit = { omit: rand() < 0.05 }
    for (let j = 0; j < p.pos.length; j += 3) {
      p.pos[j] += rand()
      p.pos[j + 1] = rand() * 6 - 3
      p.pos[j + 2] -= rand()
    }
    const y = rand() * 1.5 - 0.75
    const r = index.update(parts, y)
    assert.deepEqual(r.section, S.full(parts, y))
  }
})
test('section87 snapshot tracks exactly the active bytes and never leaks the copy', () => {
  for (const T of [Float32Array, Float64Array]) {
    const raw = new T(15)
    const p = raw.subarray(3, 12)
    const initial = S.identity(p)
    assert.ok(Object.isFrozen(initial))
    assert.deepEqual(Object.keys(initial), [])
    raw[2] = 42
    assert.equal(initial, S.identity(p))
    raw[11] = -0
    assert.notEqual(initial, S.identity(p))
    const changed = S.identity(p)
    raw[3] = 1
    assert.notEqual(changed, S.identity(p))
  }
  assert.equal(S.identity([0, 1, 2]), null)
  assert.equal(S.identity(new Float32Array(new SharedArrayBuffer(36))), null)
})
test('projection reuse requires all ordered inputs including signed zero', () => {
  const a = [{ step: 1, hi: new Float64Array([1, 2, 0]) }, { start: -1 }]
  const b = structuredClone(a)
  assert.ok(S.sameStrip(a, b))
  b[0].hi[2] = -0
  assert.ok(!S.sameStrip(a, b))
  b[0].hi[2] = 0
  assert.ok(!S.sameStrip(a, b.slice().reverse()))
  b[1].start++
  assert.ok(!S.sameStrip(a, b))
  delete b[1].start
  assert.ok(!S.sameStrip(a, b))
  assert.ok(!S.sameStrip(new Map(), new Map()))
})
test('fixed-base variants own their snapshots, isolate edits and reject bad overrides', () => {
  const a = plate('a'),
    b = plate('b', 5)
  const parts = [a, b]
  const index = S.create()
  const study = index.prepare(parts, 0)
  const saved = S.full(parts, 0)
  b.pos.set(a.pos)
  index.reset()
  const entered = study.variant([b])
  assert.deepEqual(entered.section, S.full(parts, 0))
  assert.deepEqual(entered.changed, ['b'])
  assert.deepEqual(entered.scanned, ['b'])
  a.pos[0] += 5
  assert.deepEqual(study.variant([a, b]).section, S.full(parts, 0))
  assert.deepEqual(study.variant([]).section, saved)
  assert.deepEqual(study.variant([{ id: 'b', edit: { omit: true } }]).section, saved)
  assert.throws(() => study.variant([a, a]), /duplicate/)
  assert.throws(() => study.variant([plate('new')]), /unknown/)
  b.pos[0] = NaN
  assert.throws(() => study.variant([b]), /non-finite/)
  assert.deepEqual(study.variant([]).section, saved)
})
