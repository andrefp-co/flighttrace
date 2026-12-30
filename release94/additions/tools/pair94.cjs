'use strict'
// End-to-end opt-in rehearsal with two independent processes and stores.
// Both use the same read-only installation. Communication stays on loopback.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const { spawn, execFileSync } = require('node:child_process')
const { once } = require('node:events')
const { createInterface } = require('node:readline')
const cli = path.join(__dirname, 'peer94.cjs')
async function pair(profile = 'native', rounds = 3) {
  assert.ok(
    ['native', 'portable'].includes(profile) &&
      Number.isInteger(rounds) &&
      rounds >= 1 &&
      rounds <= 7
  )
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flighttrace-review94-'))
  const a = path.join(tmp, 'origin'),
    b = path.join(tmp, 'reviewer')
  const flags = ['--profile', profile]
  let listener
  const call = (cwd, action, ...args) => {
    const params = [cli, action, ...args, ...(action === 'init' ? [] : flags)]
    const start = performance.now()
    const answer = execFileSync(process.execPath, params, {
      cwd,
      timeout: 45000,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const ms = performance.now() - start
    return { ms, ...JSON.parse(answer) }
  }
  const edit = ['--base', 'base.json', '--store', 'private']
  const project = (cwd, name) => path.join(cwd, name)
  try {
    for (const cwd of [a, b]) {
      fs.mkdirSync(cwd, { mode: 0o700 })
      call(cwd, 'init', '--store', 'private')
      call(cwd, 'example', '--out', 'base.json')
    }
    assert.deepEqual(
      fs.readFileSync(project(a, 'base.json')),
      fs.readFileSync(project(b, 'base.json'))
    )
    assert.ok(
      !fs
        .readFileSync(project(a, 'private/local.key'))
        .equals(fs.readFileSync(project(b, 'private/local.key')))
    )
    const next = JSON.parse(fs.readFileSync(project(a, 'base.json')))
    next.edits.P26 = { move: [0, 0, 1] }
    fs.writeFileSync(project(a, 'project.json'), JSON.stringify(next, null, 2), {
      flag: 'wx',
      mode: 0o600,
    })
    const prepared = call(a, 'prepare', ...edit, '--file', 'project.json', '--out', 'pending.json')
    assert.equal(prepared.method, 'full-and-incremental')
    assert.equal(prepared.triangles, 520842)
    assert.equal(prepared.numbers, 11320)
    listener = spawn(
      process.execPath,
      [cli, 'receive', ...edit, '--out', 'received.json', '--invite', 'one.fti', ...flags],
      { cwd: b, stdio: ['ignore', 'pipe', 'pipe'] }
    )
    const closed = once(listener, 'close')
    const input = createInterface({ input: listener.stdout })[Symbol.asyncIterator]()
    const read = async () => JSON.parse((await input.next()).value)
    const ready = await read()
    assert.equal(ready.status, 'ready')
    assert.match(ready.target, /^127\.0\.0\.1:\d+$/)
    const invite = project(b, 'one.fti')
    const invitationBytes = fs.statSync(invite).size
    fs.copyFileSync(invite, project(a, 'one.fti'), fs.constants.COPYFILE_EXCL)
    const send = (pin) =>
      call(
        a,
        'send',
        ...edit,
        '--file',
        'pending.json',
        '--invite',
        'one.fti',
        '--to',
        ready.target,
        '--pin',
        pin
      )
    const altered = (ready.fingerprint[0] === '0' ? '1' : '0') + ready.fingerprint.slice(1)
    assert.throws(
      () => send(altered),
      (e) => e.status === 1 && /fingerprint/.test(String(e.stderr))
    )
    assert.equal(fs.existsSync(project(b, 'received.json')), false)
    const sent = send(ready.fingerprint)
    const received = await read()
    assert.equal((await closed)[0], 0)
    assert.equal(received.disposition, 'saved')
    assert.equal(sent.method, 'authenticated-local')
    assert.equal(sent.recipientMethod, 'full-and-incremental')
    assert.equal(received.method, sent.recipientMethod)
    assert.equal(sent.proof, prepared.proof)
    assert.equal(received.proof, prepared.proof)
    assert.deepEqual(
      fs.readFileSync(project(a, 'pending.json')),
      fs.readFileSync(project(b, 'received.json'))
    )
    const expansion = call(
      b,
      'expand',
      ...edit,
      '--file',
      'received.json',
      '--out',
      'reviewed.json'
    )
    assert.equal(expansion.method, 'authenticated-local')
    assert.deepEqual(JSON.parse(fs.readFileSync(project(b, 'reviewed.json'))), next)
    // New Node process for every arm, equal CLI path and same recipe.
    // A miss includes an incremental solve, a full solve and cache publication.
    const trials = []
    for (let round = 0; round < rounds; round++) {
      const fresh = 'empty-' + round
      call(b, 'init', '--store', fresh)
      const trial = {}
      for (const store of round % 2 ? ['private', fresh] : [fresh, 'private']) {
        const hit = store === 'private'
        const r = call(b, 'review', '--store', store, '--file', 'reviewed.json')
        assert.equal(r.method, hit ? 'authenticated-local' : 'full-and-incremental')
        assert.equal(r.proof, prepared.proof)
        trial[hit ? 'reopenMs' : 'admitMs'] = r.ms
      }
      trials.push(trial)
    }
    return {
      status: 'match',
      scope: 'One host, independent Node processes and stores over loopback TLS 1.3',
      profile,
      parts: prepared.parts,
      triangles: prepared.triangles,
      moveZmm: { P26: 1 },
      numbers: prepared.numbers,
      values: prepared.values,
      localEntryBytes: prepared.storedBytes,
      deltaBytes: prepared.bytes,
      invitationBytes,
      compactProjectBytes: Buffer.byteLength(JSON.stringify(next)),
      projectBytes: fs.statSync(project(a, 'project.json')).size,
      proof: prepared.proof,
      localPreflight: sent.method,
      peerCheck: received.method,
      wrongPinRejected: true,
      sendThroughAckMs: sent.ms,
      admitAndReopen: trials,
      flightRelease: 'hold',
    }
  } finally {
    if (listener?.exitCode === null) listener.kill()
    fs.rmSync(tmp, { force: true, recursive: true })
  }
}
if (require.main === module)
  pair(process.argv[2])
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch(() => {
      console.error(
        'Loopback review held. Check the installation, selected profile, local TLS and OpenSSL.'
      )
      process.exitCode = 1
    })
module.exports = { pair }
