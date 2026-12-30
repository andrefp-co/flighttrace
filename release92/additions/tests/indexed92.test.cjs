'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const M = require('../r14-mesh')
const G = require('../geometry88')
const S = require('../section87')

test('XR dictionary preserves all 105 meshes including normals, repairs and signed zeros', async () => {
  const s = await M.load()
  const direct = await M.load(null, { precompute: false })
  const all = (sources) => [...sources, ...M.build(sources, M.repairedEdits(sources)).filter(M.checked866)]
  const a = all(s), b = all(direct)
  assert.equal(a.length, 105)
  assert.ok(M.isIndexed89(s))
  for (let i = 0; i < a.length; i++) {
    const left = a[i], right = b[i]
    // Compare bytes, not approximate normals or even floating point equality.
    for (const key of ['normal', 'pos']) {
      const bytes = (arr) => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)
      assert.ok(bytes(left[key]).equals(bytes(right[key])), left.id + ' ' + key)
    }
    assert.deepEqual(left, right)
    assert.equal(Object.getOwnPropertyDescriptor(left, 'normal').get, undefined)
  }
})
test('Lazy normals use protected source positions even after mutation, and allow replacement', async () => {
  const s = await M.load()
  const g = s.find((p) => Object.getOwnPropertyDescriptor(p, 'normal').get)
  assert.ok(g)
  const other = (await M.load()).find((p) => p.id === g.id)
  g.pos.fill(NaN)
  assert.deepEqual(g.normal, other.normal)
  assert.strictEqual(g.normal, g.normal)
  const h = s.find((p) => Object.getOwnPropertyDescriptor(p, 'normal').get)
  const replacement = new Float32Array(9)
  h.normal = replacement
  assert.strictEqual(h.normal, replacement)
  assert.notStrictEqual(g.normal, other.normal)
})
test('Every nonfinite coordinate is rejected, even off station', () => {
  for (const Type of [Float32Array, Float64Array]) {
    const part = { id: 'a', pos: new Type([0, -1, 0, 2, 1, 0, 1, -1, 1, 0, 1, 0, 1, 1, 1, 2, 1, 0]) }
    const section = S.full([part], 0)
    const check = G.create()
    check.verify([part], section, 0)
    for (let i = 0; i < part.pos.length; i++) {
      for (const value of [NaN, Infinity, -Infinity]) {
        const old = part.pos[i]
        part.pos[i] = value
        assert.throws(() => check.verify([part], section, 0), /non-finite/)
        part.pos[i] = old
      }
    }
    assert.equal(check.verify([part], section, 0).scannedTriangles, 0)
  }
})
