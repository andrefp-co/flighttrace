const { test } = require('node:test'),
  a = require('node:assert/strict')
const M = require('../r14-mesh'),
  fs = require('node:fs'),
  path = require('node:path')
test('Compact XR index preserves all source and repaired triangles, normals and metadata', async () => {
  const slow = await M.load(undefined, { precompute: false }),
    fast = await M.load()
  a.ok(M.isIndexed89(fast))
  a.ok(!M.isIndexed89(slow))
  a.deepEqual(fast, slow)
  const f = M.build(fast, M.repairedEdits(fast)),
    s = M.build(slow, M.repairedEdits(slow))
  a.deepEqual(f, s)
  a.equal(f.filter(M.checked866).length, 9)
  const read = (n) => fs.readFileSync(path.join(__dirname, '../data', n))
  const zip = read('article-14-source.zip'),
    meta = read('article-14.json'),
    pkt = read('xr89.bin')
  pkt[5000] ^= 1
  const backup = await M.unpack(meta, zip, null, null, pkt)
  a.ok(!M.isIndexed89(backup))
  a.deepEqual(backup, slow)
  zip[42] ^= 1
  await a.rejects(M.unpack(meta, zip, null, null, read('xr89.bin')), /archive/)
})
