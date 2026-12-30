'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn, execFileSync } = require('node:child_process')
const { createInterface } = require('node:readline')
const { once } = require('node:events')
const F = require('../tools/flight92.cjs')
const Peer = require('../tools/peer92.cjs')
const root = path.resolve(__dirname, '..')
const stock = { scenario: 'gust', steps: 1200, changes: [] }
const late = { ...stock, changes: [{ at: 1029, length: 20, pitch: 0.04, roll: 0.12 }] }
const json = (x) => Buffer.from(JSON.stringify(x))
const write = (file, data) => fs.writeFileSync(file, data, { flag: 'wx', mode: 0o600 })
const copy = (src, dst) => fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL)
function folder(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ft92-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  return base
}
function run(cwd, ...args) {
  return execFileSync(process.execPath, args, {
    cwd,
    timeout: 45000,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}
function cmd(cwd, ...args) {
  return JSON.parse(run(cwd, 'tools/peer92.cjs', ...args))
}
function install(base, name, sourceIndex) {
  const dir = path.join(base, name)
  const files = [
    ...fs.readdirSync(root).filter((n) => n.endsWith('.js')),
    'tools/direct90.cjs',
    'tools/peer89.cjs',
    'tools/peer91.cjs',
    'tools/flight92.cjs',
    'tools/peer92.cjs',
    'api/thermal89.cjs',
    'data/article-14.json',
    'data/article-14-source.zip',
    ...(sourceIndex ? ['data/xr89.bin'] : []),
  ]
  for (const file of files) {
    const dest = path.join(dir, file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    copy(path.join(root, file), dest)
  }
  return dir
}
function installs(t) {
  const base = folder(t),
    a = install(base, 'sender', true),
    b = install(base, 'receiver', false)
  const receipt = run(a, 'tools/peer89.cjs', 'send', '--p26')
  write(path.join(a, 'design.json'), receipt)
  write(path.join(a, 'plans.json'), json([stock, late]))
  write(path.join(b, 'design.json'), receipt)
  assert.equal(fs.existsSync(path.join(b, 'data', 'xr89.bin')), false)
  return { a, b, receipt }
}
function start(t, dir, exe, args) {
  const worker = spawn(exe, args, { cwd: dir, stdio: ['pipe', 'pipe', 'inherit'] })
  t.after(() => {
    if (worker.exitCode === null) worker.kill()
  })
  const exit = once(worker, 'close')
  const lines = createInterface({ input: worker.stdout })[Symbol.asyncIterator]()
  const read = async () => JSON.parse((await lines.next()).value)
  return { worker, exit, read }
}
test('92 control input is a closed, bounded, non-overlapping schema', async () => {
  const edit = late.changes[0]
  for (const unsupported of [
    null,
    { scenario: 'ridge' },
    { environment: 'flat' },
    { steps: -1 },
    { steps: 3001 },
    { steps: 1.5 },
    { changes: null },
    { changes: new Array(33).fill(edit) },
    { changes: [edit, edit] },
    { changes: [{ ...edit, length: 200 }] },
    ...[
      { at: -0 },
      { length: 0 },
      { throttle: 1.1 },
      { roll: NaN },
      { pitch: '0.1' },
      { assist: true },
      { source: 'other' },
      { pitch: 0, roll: 0 },
    ].map((patch) => ({ changes: [{ ...edit, ...patch }] })),
  ]) {
    const plan = unsupported === null ? null : { ...late, ...unsupported }
    assert.throws(() => F.normalize(plan))
  }
  assert.throws(() => F.normalize({}))
  assert.deepEqual(F.normalize(late), late)
  assert.deepEqual(F.normalize(stock), stock)
  assert.throws(() => F.packet(Buffer.alloc(F.limit + 1), Buffer.alloc(0)), /size/)
  await assert.rejects(Peer.send({}), /fingerprint/)
})
test(
  '92 output digests bind every field of full P26 flight, controls and exact design',
  { timeout: 90000 },
  async (t) => {
    const design = run(root, 'tools/peer89.cjs', 'send', '--p26')
    const sender = F.createSender(design)
    const initial = sender.prepare(json(stock))
    await assert.rejects(sender.prepare(json(late)), /Wait/)
    const first = await initial
    assert.equal(first.report.integrated, 1200)
    const edited = await sender.prepare(json(late))
    const repeated = await sender.prepare(json(late))
    assert.equal(edited.report.integrated, 200)
    assert.equal(edited.report.reusedFrames, 1000)
    assert.equal(repeated.report.integrated, 0)
    assert.equal(repeated.report.reusedFrames, 1201)
    assert.deepEqual(edited.bytes, repeated.bytes)
    assert.notEqual(first.report.proof, edited.report.proof)
    const original = await F.verify(design, first.bytes, { expand: true })
    const localDesign = Buffer.from(design)
    const localPacket = Buffer.from(edited.bytes)
    const pending = F.verify(localDesign, localPacket, { expand: true })
    localDesign.fill(0)
    localPacket.fill(0)
    const check = await pending
    assert.equal(check.report.receiptSha256, edited.report.receiptSha256)
    assert.deepEqual(check.history.frames.slice(0, 1030), original.history.frames.slice(0, 1030))
    assert.notDeepEqual(check.history.frames[1030], original.history.frames[1030])
    assert.equal(check.report.method, 'full-source')
    assert.equal(check.report.proof, edited.report.proof)
    assert.equal(check.report.reusedFrames, 0)
    assert.equal(check.report.integrated, 1200)
    assert.equal(check.report.designNumbers, 11320)
    assert.equal(check.report.triangles, 520842)
    assert.equal(check.report.numbers, 63734)
    assert.equal(check.report.frames, 1201)
    // A transient error in one nonterminal receiver output must fail, even
    // if the entire subsequent trajectory and final state remain correct.
    const dynamics = require('../r14-dynamics')
    const create = dynamics.create
    let perturbed = false
    try {
      dynamics.create = (...args) => {
        const sim = create(...args),
          step = sim.step
        let index = 0
        sim.step = (cmd) => {
          const state = step(cmd)
          if (++index !== 73) return state
          perturbed = true
          return { ...state, east: state.east + 1e-12 }
        }
        return sim
      }
      await assert.rejects(F.verify(design, edited.bytes), /Independent flight replay differs/)
      assert.ok(perturbed)
    } finally {
      dynamics.create = create
    }
    sender.forgetFlight()
    const rebuilt = await sender.prepare(json(late))
    assert.equal(rebuilt.report.integrated, 1200)
    assert.equal(rebuilt.report.reusedFrames, 0)
    assert.deepEqual(rebuilt.bytes, edited.bytes)
    const d = JSON.parse(edited.bytes)
    for (const invalid of [
      json({ ...d, proof: '0'.repeat(64) }),
      json({ ...d, plan: stock }),
      json({ ...d, extra: 1 }),
      Buffer.from(' ' + edited.bytes.toString()),
      Buffer.from(edited.bytes.toString().replace('"format":', '"format":"other","format":')),
      json({ ...d, plan: { ...late, steps: 3001 } }),
      Buffer.from([0xff]),
    ])
      await assert.rejects(F.verify(design, invalid))
    await assert.rejects(F.verify(run(root, 'tools/peer89.cjs', 'send'), edited.bytes), /agreed/)
    const stale = json({ ...JSON.parse(design), build: '0'.repeat(64) })
    await assert.rejects(F.createSender(stale).prepare(json(stock)), /same verified/)
    const earlier = { ...late, changes: [{ at: 0, length: 12, throttle: 0.3 }, ...late.changes] }
    const restart = await sender.prepare(json(earlier))
    assert.equal(restart.report.integrated, 1200)
    assert.equal(restart.report.reusedFrames, 0)
    assert.equal((await F.verify(design, restart.bytes)).report.proof, restart.report.proof)
    const changedSetup = await sender.prepare(json({ ...earlier, scenario: 'crosswind' }))
    assert.equal(changedSetup.report.integrated, 1200)
    assert.equal(changedSetup.report.reusedFrames, 0)
    assert.equal(
      (await F.verify(design, changedSetup.bytes)).report.proof,
      changedSetup.report.proof
    )
    const out = install(folder(t), 'comparison', true)
    write(path.join(out, 'design.json'), design)
    write(path.join(out, 'plan.json'), json(late))
    const fromFile = cmd(
      out,
      'prepare',
      '--file',
      'design.json',
      '--plan',
      'plan.json',
      '--out',
      'one.json'
    )
    assert.equal(fromFile.integrated, 1200)
    assert.deepEqual(fs.readFileSync(path.join(out, 'one.json')), edited.bytes)
    write(path.join(out, 'baseline.json'), first.bytes)
    const batch = cmd(out, 'check', '--design', 'design.json', 'baseline.json', 'one.json')
    assert.equal(batch.designChecks, 1)
    assert.deepEqual(
      batch.flights.map((r) => r.proof),
      [first.report.proof, edited.report.proof]
    )
    assert.ok(batch.flights.every((r) => r.integrated === 1200 && r.reusedFrames === 0))
    await assert.rejects(
      F.verifyBatch(design, [first.bytes, json({ ...d, proof: '0'.repeat(64) })]),
      /replay differs/
    )
    await assert.rejects(F.verifyBatch(design, new Array(17).fill(first.bytes)), /16 packets/)
    const args = ['expand', '--design', 'design.json', '--file', 'one.json', '--out', 'flight.json']
    const exported = cmd(out, ...args)
    assert.throws(() => cmd(out, ...args))
    const exportBytes = fs.readFileSync(path.join(out, 'flight.json'))
    assert.equal(exported.expandedBytes, exportBytes.length)
    const content = JSON.parse(exportBytes)
    assert.deepEqual(content.frames, JSON.parse(JSON.stringify(check.history.frames)))
    assert.equal(content.flightRelease, 'hold')
    console.log(
      '92 controls',
      JSON.stringify({
        parts: 96,
        designBytes: design.length,
        packetBytes: edited.bytes.length,
        expandedBytes: exportBytes.length,
        frames: check.report.frames,
        flightNumbers: check.report.numbers,
        designNumbers: check.report.designNumbers,
        first: first.report.integrated,
        branch: edited.report.integrated,
        repeat: repeated.report.integrated,
        verifiedSteps: check.report.integrated,
      })
    )
  }
)
const issue = ['batch', '--file', 'design.json', '--plan', 'plans.json', '--out', 'packets']
const incoming = [
  'import',
  '--design',
  'design.json',
  '--file',
  'change.json',
  '--out',
  'checked.json',
]
test(
  '92 two independent installs replay over one-use TLS and recover offline without overwriting',
  { timeout: 100000 },
  async (t) => {
    const { a, b } = installs(t)
    const reports = cmd(a, ...issue)
    assert.equal(reports[1].integrated, 200)
    const packet = path.join(a, 'packets', reports[1].name)
    const server = start(t, b, process.execPath, [
      'tools/peer92.cjs',
      'receive',
      '--design',
      'design.json',
      '--out',
      'checked.json',
      '--invite',
      'one.fti',
    ])
    const ready = await server.read()
    assert.equal(ready.status, 'ready')
    assert.match(ready.target, /^127\.0\.0\.1:\d+$/)
    const invite = path.join(b, 'one.fti')
    copy(invite, path.join(a, 'one.fti'))
    const send = (pin) =>
      cmd(
        a,
        'send',
        '--design',
        'design.json',
        '--file',
        packet,
        '--invite',
        'one.fti',
        '--to',
        ready.target,
        '--pin',
        pin
      )
    assert.throws(() => send(Array(32).fill('00').join(':')))
    const ack = send(ready.fingerprint)
    const received = await server.read()
    assert.equal((await server.exit)[0], 0)
    for (const report of [received, ack]) {
      assert.equal(report.status, 'match')
      assert.equal(report.receiptSha256, reports[1].receiptSha256)
      assert.equal(report.proof, reports[1].proof)
      assert.equal(report.method, 'full-source')
      assert.equal(report.disposition, 'saved')
      assert.equal(report.integrated, 1200)
      assert.equal(report.parts, 96)
    }
    assert.equal(ack.recipient, ready.fingerprint)
    assert.throws(() => send(ready.fingerprint))
    const accepted = path.join(b, 'checked.json')
    assert.deepEqual(fs.readFileSync(accepted), fs.readFileSync(packet))
    const before = fs.statSync(accepted, { bigint: true })
    copy(packet, path.join(b, 'change.json'))
    assert.equal(cmd(b, ...incoming).disposition, 'duplicate')
    copy(path.join(a, 'packets', reports[0].name), path.join(b, 'different.json'))
    assert.throws(() =>
      cmd(
        b,
        'import',
        '--design',
        'design.json',
        '--file',
        'different.json',
        '--out',
        'checked.json'
      )
    )
    const after = fs.statSync(accepted, { bigint: true })
    assert.equal(after.ino, before.ino)
    assert.equal(after.mtimeNs, before.mtimeNs)
    const source = path.join(b, 'data/article-14-source.zip')
    const damaged = fs.readFileSync(source)
    damaged[100] ^= 1
    fs.writeFileSync(source, damaged)
    assert.throws(() => cmd(b, ...incoming.slice(0, -1), 'other.json'))
    assert.equal(fs.existsSync(path.join(b, 'other.json')), false)
    console.log(
      '92 flight transfer',
      JSON.stringify({
        installations: 2,
        hosts: 1,
        invitationBytes: fs.statSync(invite).size,
        flightPacketBytes: received.bytes,
        receiverStartupIndex: false,
        steps: received.integrated,
        duplicate: 'unchanged',
        conflict: 'held',
      })
    )
  }
)
if (process.env.FT92_TEST_NETNS === '1')
  test(
    '92 isolated flight exchange passes one file between two separate network namespaces',
    { timeout: 85000 },
    async (t) => {
      assert.equal(process.platform, 'linux')
      assert.notEqual(process.getuid(), 0)
      const { a, b } = installs(t)
      const script = `
 const fs=require('node:fs')
 const run=(args)=>require('node:child_process').execFileSync(process.execPath,['tools/peer92.cjs',...args],{timeout:42000})
 console.log(JSON.stringify({net:fs.readlinkSync('/proc/self/ns/net'),dev:fs.readFileSync('/proc/net/dev','utf8').trim().split('\\n').slice(2).map(x=>x.split(':')[0].trim())}))
 process.stdin.once('data',()=>process.stdout.write(run(JSON.parse(process.argv[1]))))
 `
      async function isolated(cwd, args) {
        const job = start(t, cwd, '/usr/bin/unshare', [
          '--user',
          '--map-current-user',
          '--net',
          '--',
          process.execPath,
          '-e',
          script,
          JSON.stringify(args),
        ])
        const ready = await job.read()
        assert.deepEqual(ready.dev, ['lo'])
        assert.notEqual(ready.net, fs.readlinkSync('/proc/self/ns/net'))
        return {
          net: ready.net,
          go: async () => {
            job.worker.stdin.end('go')
            const result = await job.read()
            assert.equal((await job.exit)[0], 0)
            return result
          },
        }
      }
      const left = await isolated(a, issue),
        right = await isolated(b, incoming)
      assert.notEqual(left.net, right.net)
      const [, sent] = await left.go()
      copy(path.join(a, 'packets', sent.name), path.join(b, 'change.json'))
      const checked = await right.go()
      assert.equal(checked.status, 'match')
      assert.equal(checked.proof, sent.proof)
      assert.equal(checked.receiptSha256, sent.receiptSha256)
      assert.equal(checked.reusedFrames, 0)
      assert.equal(checked.integrated, 1200)
      console.log(
        '92 isolated transfer',
        JSON.stringify({
          namespaces: 2,
          nonLoopbackInterfaces: 0,
          hosts: 1,
          packetBytes: checked.bytes,
          flightNumbers: checked.numbers,
          designNumbers: checked.designNumbers,
        })
      )
    }
  )
