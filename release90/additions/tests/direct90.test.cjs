'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const os = require('node:os')
const https = require('node:https')
const { once } = require('node:events')
const { execFileSync, spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const d = require('../tools/direct90.cjs')
const tool = require.resolve('../tools/direct90.cjs')
const xr = () => require.resolve('../tools/peer89.cjs')
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xr90-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'p26.json'),
    invite = path.join(dir, 'review.fti'),
    out = path.join(dir, 'checked.json')
  return { file, invite, out, dir }
}
function issue(file) {
  const data = execFileSync(process.execPath, [xr(), 'send', '--p26'])
  assert.equal(data.length, 301)
  fs.writeFileSync(file, data)
  return data
}
function app(t, ...args) {
  const child = spawn(process.execPath, [tool, ...args], { stdio: ['ignore', 'pipe', 'inherit'] })
  t.after(() => {
    if (child.exitCode === null) child.kill('SIGKILL')
  })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const next = async () => JSON.parse((await lines.next()).value)
  const closed = once(child, 'close')
  return { next, closed }
}
test('Restricted endpoint, receipt cap, and exclusive local names', async (t) => {
  for (const h of ['127.0.0.1', '10.1.2.3', '192.168.2.3', '172.16.99.10', '172.31.0.1'])
    assert.equal(d.address(h), h)
  for (const h of [
    '0.0.0.0',
    'localhost',
    '127.1',
    '172.15.0.1',
    '172.32.1.30',
    '192.0.2.35',
    '::1',
  ])
    assert.throws(() => d.address(h))
  const { invite, out } = fixture(t)
  await assert.rejects(d.verifyReceipt(Buffer.alloc(d.maxSize + 1)), /too large/)
  fs.writeFileSync(out, 'original')
  await assert.rejects(d.receive({ out, invite }), /unused/)
  assert.equal(fs.readFileSync(out, 'utf8'), 'original')
  assert.equal(fs.existsSync(invite), false)
})
test(
  'Pinned TLS 1.3 transfer of a real 96-part XR P26 edit between independent local processes',
  { timeout: 60000 },
  async (t) => {
    const { file, invite, out } = fixture(t)
    const raw = issue(file)
    const receiver = app(t, 'receive', '--out', out, '--invite', invite)
    const ready = await receiver.next()
    assert.equal(ready.status, 'ready')
    assert.match(ready.target, /^127\.0\.0\.1:\d+$/)
    if (process.platform !== 'win32') assert.equal(fs.statSync(invite).mode & 0o777, 0o600)
    const sender = app(
      t,
      'send',
      '--file',
      file,
      '--to',
      ready.target,
      '--invite',
      invite,
      '--pin',
      ready.fingerprint
    )
    const [ack, verified] = await Promise.all([sender.next(), receiver.next()])
    for (const result of [ack, verified]) {
      assert.equal(result.status, 'match')
      assert.equal(result.numbers, 11320)
      assert.equal(result.bytes, raw.length)
      assert.equal(result.proof, JSON.parse(raw).proof)
    }
    assert.equal(ack.recipient, ready.fingerprint)
    assert.equal((await receiver.closed)[0], 0)
    assert.equal((await sender.closed)[0], 0)
    assert.deepEqual(fs.readFileSync(out), raw)
    if (process.platform !== 'win32') assert.equal(fs.statSync(out).mode & 0o777, 0o600)
    const report = JSON.parse(execFileSync(process.execPath, [xr(), 'verify', out]))
    assert.equal(report.scannedTriangles, 520842)
    assert.deepEqual(report.changed, ['P26'])
    console.log(
      'Direct XR verification',
      JSON.stringify({
        bytes: raw.length,
        invitationBytes: fs.statSync(invite).size,
        numbers: report.counts.numbers,
        scannedTriangles: report.scannedTriangles,
        changed: report.changed,
      })
    )
  }
)
test(
  'Wrong endpoint, pin, stale invitation and mismatched data never publish an output',
  { timeout: 60000 },
  async (t) => {
    const { file, invite, out } = fixture(t)
    const raw = issue(file)
    const session = await d.receive({ out, invite })
    t.after(() => session.close())
    const to = session.target
    const encoded = fs.readFileSync(invite),
      valid = JSON.parse(encoded)
    assert.throws(() => d.invitation(encoded, '127.0.0.1:0'), /endpoint/)
    assert.throws(
      () => d.invitation(Buffer.from(JSON.stringify({ ...valid, expires: 0 })), to),
      /expired/
    )
    await assert.rejects(d.send({ file, invite, to, pin: 'different' }), /fingerprint/)
    const altered = Buffer.from(raw.toString().replace('"P26"', '"P33"'))
    assert.notDeepEqual(altered, raw)
    await assert.rejects(d.verifyReceipt(altered), /results differ/)
    const peer = d.invitation(encoded, to)
    // A valid recipient must also reject a stale calculation sent by an
    // authorized workstation. The local test bypasses the sender's preflight.
    const status = await new Promise((resolve, reject) => {
      const req = https.request(
        {
          host: peer.host,
          port: peer.port,
          servername: 'peer.flighttrace.invalid',
          ca: peer.cert.toString(),
          minVersion: 'TLSv1.3',
          agent: false,
          method: 'POST',
          path: '/xr/receipt',
          headers: {
            host: to,
            authorization: 'Bearer ' + peer.token,
            'content-type': 'application/json',
            'content-length': altered.length,
          },
        },
        (response) => {
          assert.equal(response.socket.getProtocol(), 'TLSv1.3')
          response.resume()
          resolve(response.statusCode)
        }
      )
      req.once('error', reject)
      req.end(altered)
    })
    assert.equal(status, 403)
    assert.deepEqual(await session.finished, { status: 'hold' })
    assert.equal(fs.existsSync(out), false)
  }
)
test(
  'One-time authorization is required in addition to the pinned certificate',
  { timeout: 60000 },
  async (t) => {
    const { file, invite, out } = fixture(t)
    issue(file)
    const session = await d.receive({ out, invite })
    t.after(() => session.close())
    const other = JSON.parse(fs.readFileSync(invite))
    other.token = '0'.repeat(64)
    fs.writeFileSync(invite, JSON.stringify(other))
    await assert.rejects(d.send({ to: session.target, file, invite }), /held/)
    assert.deepEqual(await session.finished, { status: 'hold' })
    assert.equal(fs.existsSync(out), false)
  }
)
