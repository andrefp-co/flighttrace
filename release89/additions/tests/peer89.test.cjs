'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const E = require('../evidence89'),
  M = require('../r14-mesh'),
  P = require('../r14-properties')
const X = require('../xr87'),
  R = require('../revision87')
test('Exact receipt encoding preserves types, signed zero and IEEE precision', async () => {
  const keys = await Promise.all(
    [0, -0, 1, 1 + Number.EPSILON, null, undefined, [], {}, '0', ['u']].map(E.digest)
  )
  assert.equal(new Set(keys).size, keys.length)
  await assert.rejects(E.digest({ a: Infinity }), /non-finite/)
})
test('Real XR revisions replay incrementally, fail closed and recover', async () => {
  const s = await M.load(),
    sender = E.create(s),
    receiver = E.create(s)
  const d = { name: 'XR-AHE-1', edits: M.repairedEdits(s), equipment: P.defaults() }
  const direct = X.create(),
    check = X.create()
  let raw, data
  for (const id of ['stock', 'P26', 'P33', 'load', 'restore']) {
    if (id === 'load') d.equipment[0].massG += 20
    else if (id === 'restore') delete d.edits.P26
    else if (id !== 'stock') d.edits[id] = { move: [0, 0, 1] }
    const manifest = JSON.parse(M.stringify(d, s))
    data = direct.run(M.build(s, d.edits), manifest, { full: true }).data
    const counts = R.compare(data, check.run(M.build(s, d.edits), manifest).data)
    raw = await sender.issue(d, data)
    const result = await receiver.verify(raw)
    assert.deepEqual(result.counts, counts)
    assert.deepEqual(result.design, d)
    assert.equal(result.status, 'match')
    assert.equal(result.scannedTriangles + result.reusedTriangles, 520842)
    if (id === 'P26') assert.equal(result.scannedTriangles, 19038)
    if (id === 'load') assert.equal(result.scannedTriangles, 0)
  }
  for (const bad of [
    raw + ' ',
    raw.replace('P33', 'P34'),
    raw.replace('"build":"', '"build":"0'),
    raw.replace('"source":"', '"source":"1'),
    raw.replace('"P33"', '"__proto__"'),
    'a'.repeat(65537),
    '{}',
    'null',
    raw.replace('{', '{"unknown":1,'),
  ]) {
    assert.notEqual(bad, raw)
    await assert.rejects(receiver.verify(bad))
  }
  data.dense[1].y = 123456
  await assert.rejects(receiver.verify(await sender.issue(d, data)), /results differ/)
  assert.equal((await receiver.verify(raw)).scannedTriangles, 520842)
})
test('One process sends only a P26 change and evidence to a second installation process', () => {
  const p = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ft-89-'))
  const file = path.join(p, 'proof.json')
  const run = (...args) =>
    require('node:child_process').execFileSync(
      process.execPath,
      [require.resolve('../tools/peer89.cjs'), ...args],
      { encoding: 'utf8' }
    )
  try {
    const raw = run('send', '--p26')
    assert.ok(raw.length < 512)
    fs.writeFileSync(file, raw)
    assert.equal(JSON.parse(run('verify', file)).status, 'match')
  } finally {
    fs.rmSync(p, { recursive: true, force: true })
  }
})
