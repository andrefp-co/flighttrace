'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const os = require('node:os')
const fs = require('node:fs')
const path = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
const { once } = require('node:events')
const { createInterface } = require('node:readline')
const { createHash } = require('node:crypto')
const Peer = require('../tools/peer91.cjs')

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const root = path.resolve(__dirname, '..')
function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xr91-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
function install(base, sender) {
  const dir = path.join(base, sender ? 'sender' : 'receiver')
  // Separate ordinary file copies. No shared geometry arrays, symbolic links,
  // installed dependencies, or startup index on the receiving installation.
  const files = [
    ...fs.readdirSync(root).filter((n) => n.endsWith('.js')),
    'tools/direct90.cjs',
    'tools/peer91.cjs',
    'tools/peer89.cjs',
    'api/thermal89.cjs',
    'data/article-14-source.zip',
    'data/article-14.json',
    ...(sender ? ['data/xr89.bin'] : []),
  ]
  for (const key of files) {
    const dest = path.join(dir, key)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(path.join(root, key), dest, fs.constants.COPYFILE_EXCL)
  }
  return dir
}
function run(cwd, ...args) {
  return execFileSync(process.execPath, args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 45000,
  })
}
function command(cwd, ...args) {
  return JSON.parse(run(cwd, 'tools/peer91.cjs', ...args))
}
async function receiver(t, dir, invite, crash = false) {
  const args = ['tools/peer91.cjs', 'receive', '--out', 'checked.json', '--invite', invite]
  if (crash) {
    // Process-local fixture. Exit at the receiver's first successful reply,
    // after publication but before a single acknowledgement byte is written.
    // No fault switch is shipped in the actual transfer implementation.
    fs.writeFileSync(
      path.join(dir, 'interrupt.cjs'),
      `
      const http = require('node:http')
      const original = http.ServerResponse.prototype.writeHead
      http.ServerResponse.prototype.writeHead = function(...args) {
        if(args[0]===200 && require('node:fs').existsSync('checked.json')) process.exit(91)
        return original.apply(this,args)
      }
    `,
      { flag: 'wx' }
    )
    args.unshift('--require', './interrupt.cjs')
  }
  const p = spawn(process.execPath, args, { cwd: dir, stdio: ['ignore', 'pipe', 'inherit'] })
  t.after(() => {
    if (p.exitCode === null) p.kill()
  })
  const closed = once(p, 'close')
  const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]()
  const read = async () => JSON.parse((await lines.next()).value)
  const ready = await read()
  assert.equal(ready.status, 'ready')
  assert.match(ready.target, /^127\.0\.0\.1:\d+$/)
  return { read, closed, ready }
}
test(
  '91 XR · two installations recover a lost acknowledgement by verifying the same bytes again',
  { timeout: 125000 },
  async (t) => {
    const base = folder(t),
      a = install(base, true),
      b = install(base, false)
    assert.equal(fs.existsSync(path.join(b, 'data/xr89.bin')), false)
    const raw = run(a, 'tools/peer89.cjs', 'send', '--p26')
    const pending = path.join(a, 'pending.json'),
      checked = path.join(b, 'checked.json')
    fs.writeFileSync(path.join(a, 'p26.json'), raw)
    const queued = command(a, 'prepare', '--file', 'p26.json', '--out', 'pending.json')
    assert.equal(queued.disposition, 'saved')
    assert.equal(queued.numbers, 11320)
    assert.equal(queued.receiptSha256, digest(raw))
    fs.unlinkSync(path.join(a, 'p26.json'))
    let invitationBytes
    async function open(name, crash = false) {
      const app = await receiver(t, b, name, crash)
      const from = path.join(b, name)
      invitationBytes = fs.statSync(from).size
      fs.copyFileSync(from, path.join(a, name), fs.constants.COPYFILE_EXCL)
      const send = (file = 'pending.json', pin = app.ready.fingerprint) =>
        command(a, 'send', '--file', file, '--invite', name, '--to', app.ready.target, '--pin', pin)
      return { ...app, send }
    }
    const one = await open('first.fti', true)
    assert.throws(() => one.send())
    assert.equal((await one.closed)[0], 91)
    assert.deepEqual(fs.readFileSync(pending), raw)
    assert.deepEqual(fs.readFileSync(checked), raw)
    const before = fs.statSync(checked, { bigint: true })
    // A consumed invitation cannot be replayed. A new receiver explicitly
    // permits one delivery against the same existing local destination.
    assert.throws(() => one.send())
    const retry = await open('retry.fti')
    assert.notEqual(one.ready.fingerprint, retry.ready.fingerprint)
    assert.throws(() => retry.send('pending.json', one.ready.fingerprint))
    const answer = retry.send()
    const report = await retry.read()
    assert.equal((await retry.closed)[0], 0)
    for (const result of [report, answer]) {
      assert.equal(result.status, 'match')
      assert.equal(result.method, 'full-source')
      assert.equal(result.disposition, 'duplicate')
      assert.equal(result.parts, 96)
      assert.equal(result.numbers, 11320)
      assert.equal(result.triangles, 520842)
      assert.equal(result.receiptSha256, digest(raw))
      assert.equal(result.proof, queued.proof)
    }
    assert.equal(answer.recipient, retry.ready.fingerprint)
    const after = fs.statSync(checked, { bigint: true })
    assert.equal(before.ino, after.ino)
    assert.equal(before.mtimeNs, after.mtimeNs)
    if (process.platform !== 'win32') assert.equal(Number(before.mode) & 0o777, 0o600)
    const other = run(a, 'tools/peer89.cjs', 'send')
    fs.writeFileSync(path.join(a, 'other.json'), other)
    const conflict = await open('conflict.fti')
    assert.throws(() => conflict.send('other.json'))
    assert.equal((await conflict.read()).status, 'hold')
    assert.equal((await conflict.closed)[0], 1)
    assert.deepEqual(fs.readFileSync(checked), raw)
    assert.deepEqual(fs.readFileSync(pending), raw)
    console.log(
      '91 delivery',
      JSON.stringify({
        parts: report.parts,
        triangles: report.triangles,
        numbers: report.numbers,
        receiptBytes: raw.length,
        invitationBytes,
        installs: 2,
        hosts: 1,
        startupIndexAtReceiver: false,
        ackLost: true,
        second: answer.disposition,
        conflict: 'held',
      })
    )
  }
)
test(
  '91 XR · disconnected file verification holds bad inputs and damaged source archives',
  { timeout: 90000 },
  async (t) => {
    const base = folder(t),
      b = install(base, false)
    const raw = run(root, 'tools/peer89.cjs', 'send', '--p26')
    const file = path.join(b, 'offline.json'),
      out = path.join(b, 'checked.json')
    fs.writeFileSync(file, Buffer.from(raw.toString().replace('"P26"', '"P33"')))
    assert.throws(() => command(b, 'import', '--file', 'offline.json', '--out', 'checked.json'))
    assert.equal(fs.existsSync(out), false)
    fs.writeFileSync(file, raw)
    const zip = path.join(b, 'data/article-14-source.zip')
    const original = fs.readFileSync(zip)
    const damaged = Buffer.from(original)
    damaged[100] ^= 1
    fs.writeFileSync(zip, damaged)
    assert.throws(() => command(b, 'import', '--file', 'offline.json', '--out', 'checked.json'))
    assert.equal(fs.existsSync(out), false)
    fs.writeFileSync(zip, original)
    const verified = command(b, 'import', '--file', 'offline.json', '--out', 'checked.json')
    assert.equal(verified.status, 'match')
    assert.equal(verified.disposition, 'saved')
    assert.equal(verified.method, 'full-source')
    assert.equal(verified.numbers, 11320)
    assert.deepEqual(fs.readFileSync(out), raw)
    assert.equal(
      command(b, 'import', '--file', 'offline.json', '--out', 'checked.json').disposition,
      'duplicate'
    )
  }
)
test('91 inbox · a pin is compulsory and files remain local, private and bounded', async (t) => {
  const dir = folder(t),
    out = path.join(dir, 'checked.json'),
    invite = path.join(dir, 'invite.fti')
  await assert.rejects(Peer.send({}), /fingerprint/)
  await assert.rejects(Peer.send({ pin: ' ' }), /fingerprint/)
  await assert.rejects(Peer.receive({ invite, out, bind: '0.0.0.0' }), /private/)
  fs.writeFileSync(out, Buffer.alloc(65537))
  await assert.rejects(Peer.receive({ invite, out }), /Invalid inbox/)
  await assert.rejects(Peer.offline({ file: out, out }), /file size/)
  assert.equal(fs.existsSync(invite), false)
  if (process.platform !== 'win32') {
    fs.writeFileSync(out, 'small')
    fs.chmodSync(out, 0o644)
    await assert.rejects(Peer.receive({ invite, out }), /private/)
    fs.unlinkSync(out)
    fs.symlinkSync('other', out)
    await assert.rejects(Peer.receive({ invite, out }), /Invalid inbox/)
  }
})

// Optional Linux-only audit. Run with FT91_TEST_NETNS=1. Exits with an error
// when unprivileged user/network namespaces are unavailable. No interfaces,
// routes, packet rules, services or system settings are configured.
if (process.env.FT91_TEST_NETNS === '1')
  test(
    '91 disconnected audit · distinct isolated network namespaces, one file handoff',
    { timeout: 75000 },
    async (t) => {
      assert.equal(process.platform, 'linux')
      assert.notEqual(process.getuid(), 0)
      const base = folder(t),
        a = install(base, true),
        b = install(base, false)
      const script = `
   const fs=require('node:fs')
   const run=(...a)=>require('node:child_process').execFileSync(process.execPath,a,{timeout:30000})
   console.log(JSON.stringify({
      ns:fs.readlinkSync('/proc/self/ns/net'),
      interfaces:fs.readFileSync('/proc/net/dev','utf8').trim().split('\\n').slice(2).map(x=>x.split(':')[0].trim())
   }))
   process.stdin.once('data',()=>{
     if(process.argv[1]==='prepare'){
       fs.writeFileSync('raw.json',run('tools/peer89.cjs','send','--p26'),{flag:'wx',mode:0o600})
       process.stdout.write(run('tools/peer91.cjs','prepare','--file','raw.json','--out','pending.json'))
     } else {
       process.stdout.write(run('tools/peer91.cjs','import','--file','pending.json','--out','checked.json'))
     }
   })
  `
      async function disconnected(cwd, operation) {
        const child = spawn(
          '/usr/bin/unshare',
          [
            '--user',
            '--map-current-user',
            '--net',
            '--',
            process.execPath,
            '-e',
            script,
            operation,
          ],
          { cwd, stdio: ['pipe', 'pipe', 'inherit'] }
        )
        t.after(() => {
          if (child.exitCode === null) child.kill()
        })
        const exit = once(child, 'close')
        const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
        const next = async () => JSON.parse((await lines.next()).value)
        const ready = await next()
        assert.deepEqual(ready.interfaces, ['lo'])
        assert.notEqual(ready.ns, fs.readlinkSync('/proc/self/ns/net'))
        return {
          ns: ready.ns,
          run: async () => {
            child.stdin.end('begin')
            const result = await next()
            assert.equal((await exit)[0], 0)
            return result
          },
        }
      }
      const sender = await disconnected(a, 'prepare'),
        recipient = await disconnected(b, 'import')
      assert.notEqual(sender.ns, recipient.ns)
      const outgoing = await sender.run()
      fs.copyFileSync(
        path.join(a, 'pending.json'),
        path.join(b, 'pending.json'),
        fs.constants.COPYFILE_EXCL
      )
      const incoming = await recipient.run()
      assert.equal(incoming.disposition, 'saved')
      assert.equal(incoming.proof, outgoing.proof)
      assert.equal(incoming.receiptSha256, outgoing.receiptSha256)
      assert.equal(incoming.method, 'full-source')
      assert.equal(incoming.numbers, 11320)
      assert.equal(incoming.triangles, 520842)
      console.log(
        '91 offline audit',
        JSON.stringify({
          networkNamespaces: 2,
          nonLoopbackInterfaces: 0,
          physicalHosts: 1,
          fileBytes: incoming.bytes,
          parts: incoming.parts,
          numbers: incoming.numbers,
          triangles: incoming.triangles,
        })
      )
    }
  )
