'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const { client, diff, apply, run } = require('../tools/peer94.cjs')
const { init, example, context, readProject, json } = require('../tools/reopen94.cjs')
const { pair } = require('../tools/pair94.cjs')
const { compare } = require('../revision87')
const { edits } = require('../tools/measure88.cjs')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const L = require('../linked')

function workspace(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xr94-integrity-'))
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }))
  const p = (name) => path.join(dir, name)
  const store = p('local')
  init(store)
  return { p, store }
}
test('94 · canonical bounded changes reconstruct all 110 XR revisions', async () => {
  const source = await M.load()
  const stock = { name: 'XR-AHE-1', edits: M.repairedEdits(source), equipment: P.defaults() }
  const baseline = JSON.parse(M.stringify(stock, source))
  const seq = edits(stock, source, L)
  assert.equal(seq.length, 110)
  let previous = baseline
  for (const { d } of seq) {
    const revision = JSON.parse(M.stringify(d, source))
    const delta = diff(previous, revision)
    assert.deepEqual(apply(previous, delta), revision)
    assert.deepEqual(apply(baseline, diff(baseline, revision)), revision)
    previous = revision
  }
  const one = diff(baseline, JSON.parse(M.stringify(seq[25].d, source)))
  assert.deepEqual(one, { edits: [['P26', { move: [0, 0, 1] }]], equipment: [], settings: [] })
  assert.throws(() => apply(baseline, { ...one, edits: [...one.edits, ...one.edits] }))
  assert.throws(() => apply(baseline, { ...one, edits: [['P97', {}]] }))
  assert.throws(() => apply(baseline, { ...one, settings: [['path', 'forbidden']] }))
  assert.throws(() => apply(baseline, { ...one, edits: [['P26', { native: {} }]] }))
})
test('94 · authenticated reopen preserves every field, rejects stale deltas, wrong keys and bad records', async (t) => {
  const { store, p } = workspace(t),
    base = p('base.json')
  await example({ out: base })
  const original = readProject(base)
  const next = structuredClone(original)
  next.edits.P26 = { move: [0, 0, 1] }
  const local = context({ store })
  const a = await local.review(next)
  assert.equal(a.report.method, 'full-and-incremental')
  assert.equal(a.report.numbers, 11320)
  assert.equal(a.report.triangles, 520842)
  const expected = structuredClone(a.data)
  a.data.model.massKg = 1e5
  const restored = await context({ store }).review(next)
  assert.equal(restored.report.method, 'authenticated-local')
  assert.equal(restored.report.proof, a.report.proof)
  assert.deepEqual(compare(restored.data, expected), { numbers: 11320, values: 12533 })
  const origin = client({ store, base })
  const { bytes } = await origin.prepare(next)
  assert.ok(bytes.length < 160)
  const inbox = p('inbox.json')
  const packet = p('packet.json')
  fs.writeFileSync(packet, bytes)
  const altered = JSON.parse(bytes)
  const receiver = p('receiver')
  init(receiver)
  const peer = client({ base, store: receiver })
  assert.throws(() => peer.extract(Buffer.concat([bytes, Buffer.from(' ')])))
  assert.throws(() => peer.extract(Buffer.from(json([...altered, 'x']))))
  altered[1] = 'A'.repeat(43)
  assert.throws(() => peer.extract(Buffer.from(json(altered))), /Wrong profile/)
  const other = p('new-base.json')
  fs.writeFileSync(other, JSON.stringify({ ...original, name: 'Different revision' }))
  assert.throws(() => client({ base: other, store: receiver }).extract(bytes))
  const changed = JSON.parse(bytes)
  changed[5] = Buffer.alloc(32).toString('base64url')
  await assert.rejects(peer.replay(Buffer.from(json(changed))), /proof mismatch/)
  assert.deepEqual(fs.readdirSync(receiver), ['local.key'])
  const opts = { store, base, file: packet, out: inbox }
  assert.equal((await run('import', opts)).disposition, 'saved')
  assert.equal((await run('import', opts)).disposition, 'duplicate')
  fs.writeFileSync(packet, json(changed))
  await assert.rejects(run('import', opts), /proof mismatch/)
  assert.deepEqual(fs.readFileSync(inbox), bytes)
  const entry = fs.readdirSync(store).find((n) => n.endsWith('.ft94'))
  const record = path.join(store, entry)
  fs.copyFileSync(record, path.join(receiver, entry))
  await assert.rejects(peer.replay(bytes), /Untrusted local record/)
  const broken = fs.readFileSync(record)
  broken[broken.length - 25] ^= 1
  fs.writeFileSync(record, broken)
  await assert.rejects(local.review(next), /Untrusted local record/)
  // A different recipe has its own key. A corrupt P26 entry is never reused.
  const stock = await local.review(original)
  assert.equal(stock.report.method, 'full-and-incremental')
  assert.notEqual(stock.report.proof, a.report.proof)
  fs.writeFileSync(path.join(store, 'local.key'), Buffer.alloc(32, 1))
  await assert.rejects(local.review(original), /changed/)
})
test(
  '94 · separate XR processes exchange a verified revision over pinned one-use TLS',
  { timeout: 120000 },
  async () => {
    const out = await pair('native', 1)
    assert.equal(out.status, 'match')
    assert.equal(out.wrongPinRejected, true)
    assert.equal(out.flightRelease, 'hold')
  }
)
if (fs.existsSync(path.resolve(__dirname, '../validation94/portable'))) {
  test(
    '94 · packaged WebAssembly replay crosses a fresh peer process and reopens exactly',
    { timeout: 120000 },
    async () => {
      const out = await pair('portable', 1)
      assert.equal(out.profile, 'portable')
      assert.equal(out.status, 'match')
    }
  )
}
