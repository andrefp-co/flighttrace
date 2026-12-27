'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const X = require('../xr87')
const R = require('../revision87')

test('88 cold start verifies all 96 sources plus 9 repairs and still performs a full independent control', async () => {
  const src = await M.load()
  const d = { name: 'XR', edits: M.repairedEdits(src), equipment: P.defaults() }
  const parts = M.build(src, d.edits)
  assert.equal(parts.filter(M.checked866).length, 9)
  assert.equal(parts.reduce((n,p) => n+p.pos.length/9,0),520842)
  const engine = X.create()
  const initial = engine.run(parts, d)
  assert.deepEqual(P.cold88(), {staged:105,used:96,fresh:0})
  const direct = engine.run(M.build(src,d.edits),d,{full:true})
  assert.deepEqual(P.cold88(), {staged:105,used:96,fresh:0})
  assert.equal(initial.data.dense.length,81)
  assert.ok(R.compare(initial.data,direct.data).numbers>11000)
  const changed = parts[23]
  changed.pos[0] += 0.5
  const after = engine.run(parts,d)
  assert.ok(P.cold88().fresh>0)
  assert.notDeepEqual(initial.data.model,after.data.model)
  R.compare(after.data,engine.run(parts,d,{full:true}).data)
  parts.find(p=>p.id==='P7').pos[0]+=0.25
  assert.throws(()=>P.compute(parts),/checked mesh changed/)
})

test('88 browser path authenticates staged data and rejects corruption before use', async () => {
  const src = await M.load(undefined,{precompute:false})
  const code = fs.readFileSync(require.resolve('../r14-properties'),'utf8')
  const changed = code.replace('const seedData88 = \'{', 'const seedData88 = \' ')
  assert.notEqual(changed,code)
  for (const [js,expected] of [[code,1],[changed,0]]) {
    const ctx = { crypto, TextEncoder, Float32Array, Float64Array, R14Mesh:M }
    vm.runInNewContext(js,ctx)
    const api = ctx.R14Properties
    const part = src[0]
    await api.stage88([part],[],M.sourceHash)
    assert.equal(api.cold88().staged,expected)
    const mass = api.partMass(part)
    assert.equal(api.cold88().used,expected)
    assert.equal(mass.massG,P.partMass(part).massG)
    const mutated = {...part, part:{...part.part}, pos:part.pos.slice()}
    mutated.pos[0]+=0.25
    await api.stage88([mutated],[],M.sourceHash)
    assert.equal(api.cold88().staged,0)
    assert.equal(api.partMass(mutated).massG,P.partMass(mutated).massG)
    await api.stage88([part],[],'wrong-source')
    assert.equal(api.cold88().staged,0)
  }
})

test('A damaged or truncated local STL copy falls back to the authenticated archive', async () => {
  const read = file => fs.readFileSync(require('node:path').join(__dirname, '..', 'data', file))
  const meta = read('article-14.json'), archive = read('article-14-source.zip'), copy = read('xr88.bin')
  const source = await M.unpack(meta, archive)
  assert.equal(copy.length,26051714)
  // Affect vertex coordinates in the first part and in the last part.
  copy[100] ^= 0x40
  copy[copy.length-5] ^= 0x80
  for (const data of [copy, copy.subarray(1)]) {
    const repaired = await M.unpack(meta, archive, undefined, data)
    assert.equal(repaired.length, source.length)
    for (let i=0; i<source.length; i++) {
      assert.deepEqual(repaired[i].pos, source[i].pos)
      assert.deepEqual(repaired[i].normal, source[i].normal)
    }
  }
  archive[archive.length-1] ^= 1
  await assert.rejects(M.unpack(meta,archive,undefined,read('xr88.bin')), /archive/)
})
test('The optional local XR copy stays outside the public asset list and cross-site requests', async () => {
  const server = require('../api/studio.cjs').create({offline:true})
  assert.equal(require('../tools/public-assets.cjs').isPublic('data/xr88.bin'),false)
  await new Promise(done => server.listen(0,'127.0.0.1',done))
  try {
    const url = 'http://127.0.0.1:'+server.address().port+'/data/xr88.bin'
    const denied = await fetch(url,{headers:{'sec-fetch-site':'cross-site'}})
    assert.equal(denied.status,403)
    const response = await fetch(url,{headers:{'sec-fetch-site':'same-origin'}})
    assert.equal(response.status,200)
    assert.equal(response.headers.get('cache-control'),'private, no-store')
    assert.equal((await response.arrayBuffer()).byteLength,26051714)
  } finally { server.close() }
})
