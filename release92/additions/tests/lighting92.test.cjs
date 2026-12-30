'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs/promises')
const M = require('../r14-mesh')
const { displayNormals } = require('../r14-cadview')
const load = () => M.load(null, { lighting92: true })
const all = (src) => [...src, ...M.build(src, M.repairedEdits(src)).filter(M.checked866)]
const getter = (g) => Object.getOwnPropertyDescriptor(g, 'normal')?.get

test('Offline lighting matches all 105 original and repaired meshes byte for byte without computing float normals', async (t) => {
  const src = all(await load())
  const eager = all(await M.load(null, { precompute: false }))
  assert.equal(src.length, 105)
  t.after(() => {
    delete globalThis.R14Mesh
  })
  globalThis.R14Mesh = M
  for (const [i, g] of src.entries()) {
    const expected = displayNormals(eager[i])
    assert.ok(getter(g), g.id)
    const actual = displayNormals(g)
    assert.ok(actual instanceof Int8Array)
    assert.deepEqual(actual, expected, g.id)
    assert.ok(getter(g), g.id)
    actual.fill(-128)
    assert.deepEqual(M.displayLighting92(g), expected, g.id)
    assert.deepEqual(g.normal, eager[i].normal, g.id)
    assert.equal(M.displayLighting92(g), null)
  }
})
test('Edits, changed coordinates, touched normals and disabling Continuum force ordinary shading', async (t) => {
  const s = await load()
  const repaired = M.build(s, M.repairedEdits(s))
  const also = M.build(s, M.repairedEdits(s))
  const g = s[0]
  const words = new Uint32Array(g.pos.buffer)
  words[words.length - 1] ^= 1
  assert.equal(M.displayLighting92(g), null)
  words[words.length - 1] ^= 1
  assert.ok(M.displayLighting92(g))
  assert.equal(M.displayLighting92(M.apply(s[1], { move: [1, 0, 0] })), null)
  assert.equal(M.displayLighting92(M.apply(s[2], { omit: true })), null)
  s[3].normal = new Float32Array(s[3].pos.length)
  assert.equal(M.displayLighting92(s[3]), null)
  const i = repaired.findIndex(M.checked866)
  assert.ok(M.displayLighting92(repaired[i]))
  also[i].normal.fill(0)
  assert.ok(getter(repaired[i]))
  assert.equal(M.displayLighting92(repaired[i]), null)
  t.after(() => {
    delete globalThis.SWORT_CONTINUUM
  })
  globalThis.SWORT_CONTINUUM = { enabled: false }
  assert.equal(M.displayLighting92(g), null)
})
test('Missing, truncated, corrupt and disabled packets always fall back without partial hits', async (t) => {
  const read = fs.readFile
  let mode = 'missing',
    reads = 0
  t.mock.method(fs, 'readFile', async (file, ...args) => {
    if (!String(file).endsWith('/lighting92.bin')) return read(file, ...args)
    reads++
    if (mode === 'missing') throw Error('missing')
    const bytes = await read(file)
    if (mode === 'truncated') return bytes.subarray(1)
    bytes[bytes.length - 1] ^= 1
    return bytes
  })
  for (mode of ['missing', 'truncated', 'corrupt', 'disabled']) {
    const s = mode === 'disabled' ? await M.load(null, { lighting92: false }) : await load()
    assert.ok(M.isIndexed89(s))
    assert.ok(all(s).every((g) => M.displayLighting92(g) === null))
  }
  assert.equal(reads, 3)
})
