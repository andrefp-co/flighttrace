'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const V = require('../volume89')
function cube(id = 'A', dx = 0) {
  const vertices = []
  // Each origin anchors a unit face with its outward normal.
  for (let axis = 0; axis < 3; axis++)
    for (let side = 0; side < 2; side++) {
      const a = [0, 0, 0]
      a[axis] = side
      const b = [...a],
        c = [...a],
        d = [...a]
      b[(axis + 1) % 3] = 1
      c[(axis + 1) % 3] = c[(axis + 2) % 3] = 1
      d[(axis + 2) % 3] = 1
      for (const t of side ? [a, b, c, a, c, d] : [a, c, b, a, d, c])
        vertices.push(dx + t[0] * 8, t[1] * 8, t[2] * 8)
    }
  return { id, pos: Float32Array.from(vertices) }
}
test('Grid envelope and exact oriented boundary volume agree on two aligned solid cubes', () => {
  const C = V.create({ gridMm: 4 })
  const a = cube(),
    b = cube('B', -8),
    r = C.check([a, b])
  assert.equal(r.volumeMm3, 1024)
  assert.equal(r.envelopeMm3, 1024)
  assert.equal(r.cells, 96)
  assert.equal(r.checkedTriangles, 24)
  assert.equal(BigInt('0x' + r.claim.parts[0].sixVolume447), 3072n << 447n)
  const w = JSON.parse(JSON.stringify(r.claim))
  assert.equal(C.check([a, b], w).reusedCells, 96)
  const mesh = V.indexed(r, 'A')
  const direct = V.createTetra().check(mesh)
  assert.equal(direct.volumeMm3, 512)
  assert.equal(direct.nodes, 27)
  assert.equal(direct.boundaryFaces, 48)
  for (const change of [
    (p) => (p.parts[1].hex = '00'),
    (p) => (p.parts[0].sixVolume447 = '31'),
    (p) => (p.parts[0].id = 'B'),
    (p) => p.parts.reverse(),
    (p) => p.parts[0].voxels--,
    (p) => (p.gridMm = 8),
    (p) => p.parts[0].base[1]++,
  ]) {
    const wrong = structuredClone(w)
    change(wrong)
    assert.throws(() => C.check([a, b], wrong), /witness mismatch/)
  }
  assert.equal(C.check([a, b], w).checkedCells, 0)
  assert.throws(() => V.indexed({ ...r }, 'A'), /checked receipt/)
  b.edit = { omit: true }
  assert.deepEqual(C.check([a, b]).changed, ['B'])
  b.edit = { omit: false }
  assert.equal(C.check([a, b]).checkedCells, 48)
  C.reset()
  assert.ok(C.check([a, b]).baseline)
})
test('A stale volume is rejected after moving the same underlying buffer. Open, flipped and invalid surfaces fail', () => {
  const v = V.create(),
    a = cube(),
    b = cube('B', 16)
  const r = v.check([a, b])
  for (let i = 0; i < a.pos.length; i += 3) a.pos[i] += 1
  assert.throws(() => v.check([a, b], r.claim), /witness/)
  const moved = v.check([a, b])
  assert.deepEqual(moved.changed, ['A'])
  assert.equal(moved.reusedTriangles, 12)
  assert.equal(moved.checkedCells, 12)
  assert.equal(moved.volumeMm3, 1024)
  for (const mutate of [
    (p) => (p.pos[0] = NaN),
    (p) => (p.pos[3] = Infinity),
    (p) => (p.pos = p.pos.slice(0, -9)),
    (p) => p.pos.copyWithin(3, 0, 3),
    (p) => p.pos.fill(0),
    (p) => (p.pos[0] += 0.01),
    (p) => {
      for (let k = 0; k < p.pos.length; k += 9)
        for (let i = 0; i < 3; i++) {
          const j = k + i
          ;[p.pos[j], p.pos[j + 3]] = [p.pos[j + 3], p.pos[j]]
        }
    },
  ]) {
    const p = cube()
    mutate(p)
    assert.throws(() => v.check([p]))
  }
  assert.throws(() => v.check([a, a]), /duplicate/)
  assert.throws(() => V.create({ gridMm: 5 }), /pitch/)
})
test('Indexed tetrahedra retain only unaffected elements and verify boundary flux', () => {
  const C = V.createTetra()
  const m = {
    pos: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, -1]),
    cells: new Uint32Array([0, 1, 2, 3, 0, 2, 1, 4]),
  }
  const r = C.check(m)
  assert.equal(r.volumeMm3, 1 / 3)
  assert.equal(r.boundaryFaces, 6)
  m.pos[11] = 2
  assert.throws(() => C.check(m, r.claim), /witness/)
  const next = C.check(m)
  assert.equal(next.checkedCells, 1)
  assert.equal(next.reusedCells, 1)
  assert.equal(next.volumeMm3, 0.5)
  assert.deepEqual(V.createTetra().check(m).claim, next.claim)
  const bad = structuredClone(next.claim)
  bad.determinants447[0] = '9'
  assert.throws(() => C.check(m, bad), /witness/)
  m.pos[11] = 0
  assert.throws(() => C.check(m), /collapsed/)
  m.pos[11] = -2
  assert.throws(() => C.check(m), /inverted/)
  m.pos[11] = 2
  assert.equal(C.check(m).checkedCells, 0)
  assert.throws(
    () => C.check({ ...m, cells: new Uint32Array([0, 1, 2, 3, 0, 1, 2, 4]) }),
    /shared face/
  )
  assert.throws(() => C.check({ ...m, cells: new Uint32Array([0, 1, 2, 99]) }), /index/)
})
test('Async review supports cancellation and rejects mixed revisions without publishing a partial result', async () => {
  const C = V.create(),
    p = cube(),
    stop = new AbortController()
  await assert.rejects(
    C.checkAsync([p], {
      signal: stop.signal,
      onProgress() {
        stop.abort()
      },
    }),
    /cancelled/
  )
  const first = await C.checkAsync([p])
  assert.equal(first.baseline, true)
  await assert.rejects(
    C.checkAsync([p], {
      onProgress() {
        p.pos[1]++
      },
    }),
    /inputs changed/
  )
  p.pos[1]--
  assert.equal((await C.checkAsync([p], { claim: first.claim })).checkedCells, 0)
  await assert.rejects(
    C.checkAsync([p], {
      onProgress() {
        C.reset()
      },
    }),
    /superseded/
  )
  assert.equal(C.check([p]).baseline, true)
})
