'use strict'
// Only an operator-selected base and destination. The peer supplies a small
// set of XR edits and a claim, never model buffers, a path or a cache entry.
const transport = require('./direct90.cjs')
const { inbox } = require('./peer91.cjs')
const { check, parse, sha, readProject, json, init, example, context } = require('./reopen94.cjs')
const format = 'XR94/1',
  limit = 8192
const fields = ['name', 'densityGcm3', 'airfoil', 'powerPack']
const part = /^P(?:[1-9]|[1-8]\d|9[0-6])$/
function diff(base, next) {
  const edits = [],
    equipment = [],
    settings = []
  const same = (a, b) => (a === undefined || b === undefined ? a === b : json(a) === json(b))
  for (const id of [...new Set([...Object.keys(base.edits), ...Object.keys(next.edits)])].sort())
    if (!same(base.edits[id], next.edits[id])) edits.push([id, next.edits[id] ?? null])
  check(next.equipment.length === base.equipment.length, 'Different equipment lists')
  for (const [i, e] of next.equipment.entries())
    if (!same(e, base.equipment[i])) equipment.push([i, e.massG, e.centerMm])
  for (const k of fields) if (!same(next[k], base[k])) settings.push([k, next[k] ?? null])
  return { edits, equipment, settings }
}
function apply(base, d) {
  const { edits, equipment, settings } = d
  const out = structuredClone(base)
  for (const rows of [edits, equipment, settings])
    check(Array.isArray(rows) && rows.length <= 16, 'Change set too large')
  for (const [id, e] of edits) {
    check(typeof id === 'string' && part.test(id), 'Invalid part')
    if (e === null) delete out.edits[id]
    else {
      check(
        e &&
          typeof e === 'object' &&
          !Array.isArray(e) &&
          Object.keys(e).every((k) =>
            ['move', 'scale', 'rot', 'massG', 'recondition', 'checked866'].includes(k)
          ),
        'Unsupported feature'
      )
      out.edits[id] = e
    }
  }
  for (const [i, massG, centerMm] of equipment) {
    check(Number.isSafeInteger(i) && i >= 0 && i < out.equipment.length, 'Invalid equipment row')
    out.equipment[i] = { ...out.equipment[i], massG, centerMm }
  }
  for (const [k, value] of settings) {
    check(fields.includes(k), 'Unsupported setting')
    if (value === null) delete out[k]
    else out[k] = value
  }
  check(json(d) === json(diff(base, out)), 'Use a minimal canonical change')
  return out
}
function client(options) {
  const ctx = context(options),
    base = readProject(options.base)
  const head = { format, profile: ctx.profile, build: ctx.build, base: sha(json(base)) }
  // Both sides know the full context. Send a single, untruncated SHA-256
  // commitment to it. The fixed order eliminates redundant per-field labels.
  const compact = (hex) => Buffer.from(hex, 'hex').toString('base64url')
  const binding = compact(sha(json(head)))
  const encode = ({ edits, equipment, settings }, proof) =>
    Buffer.from(json([format, binding, edits, equipment, settings, compact(proof)]))
  function extract(bytes) {
    check(bytes.length > 0 && bytes.length <= limit, 'Change size outside limit')
    const wire = parse(bytes)
    check(
      Array.isArray(wire) && wire.length === 6 && wire[0] === format && wire[1] === binding,
      'Wrong profile, build, base or packet'
    )
    const [, , edits, equipment, settings, answer] = wire
    check(
      typeof answer === 'string' && /^[A-Za-z0-9_-]{43}$/.test(answer),
      'Expected an exact result fingerprint'
    )
    const delta = { edits, equipment, settings }
    const proof = Buffer.from(answer, 'base64url').toString('hex')
    check(proof.length === 64 && bytes.equals(encode(delta, proof)), 'Noncanonical packet')
    return { next: apply(base, delta), proof }
  }
  const report = (record, bytes) => ({ ...record, bytes: bytes.length, receiptSha256: sha(bytes) })
  async function prepare(next) {
    const delta = diff(base, next)
    check(json(apply(base, delta)) === json(next), 'Change requires a complete project')
    check(encode(delta, '0'.repeat(64)).length <= limit, 'Change too large')
    const checked = await ctx.review(next)
    const bytes = encode(delta, checked.report.proof)
    return { bytes, report: report(checked.report, bytes) }
  }
  async function replay(bytes) {
    const { next, proof } = extract(bytes)
    // Only a locally admitted prior comparison may replace the two solves.
    const checked = await ctx.review(next, proof)
    return report(checked.report, bytes)
  }
  const wire = {
    protocol: 'FT94-DESIGN/1',
    route: '/xr/94/review',
    inspect: inbox.inspect,
    commit: inbox.commit,
    preflight: replay,
    verify: replay,
    confirm(answer, bytes) {
      const { disposition, method } = answer
      check(
        ['saved', 'duplicate'].includes(disposition) &&
          answer.receiptSha256 === sha(bytes) &&
          ['full-and-incremental', 'authenticated-local'].includes(method) &&
          answer.build === head.build &&
          answer.profile === head.profile &&
          answer.parts === 96 &&
          answer.flightRelease === 'hold',
        'Recipient did not confirm local comparison'
      )
      return { disposition, recipientMethod: method }
    },
  }
  return { prepare, extract, replay, wire }
}
async function run(action, options) {
  const { store, out, file } = options
  if (action === 'init') return init(store)
  if (action === 'example') return example(options)
  if (action === 'review') {
    const { report } = await context(options).review(readProject(file))
    return report
  }
  const session = client(options)
  if (action === 'prepare') {
    inbox.inspect(out)
    const { bytes, report } = await session.prepare(readProject(file))
    return inbox.commit(out, bytes, report)
  }
  if (action === 'send') {
    check(
      typeof options.pin === 'string' && /^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(options.pin),
      'Confirm recipient fingerprint independently'
    )
    return transport.send(options, session.wire)
  }
  if (action === 'receive') return transport.receive(options, session.wire)
  check(action === 'import' || action === 'expand', 'Unknown action')
  inbox.inspect(out)
  const bytes = transport.localFile(file, limit)
  const report = await session.replay(bytes)
  if (action === 'import') return inbox.commit(out, bytes, report)
  const project = JSON.stringify(session.extract(bytes).next, null, 2)
  transport.publish(out, project)
  return { ...report, disposition: 'expanded' }
}
const usage = [
  'node tools/peer94.cjs init --store private-folder',
  'node tools/peer94.cjs example --out base.json',
  'node tools/peer94.cjs review --store private-folder --file project.json',
  'node tools/peer94.cjs prepare --store private-folder --base base.json --file project.json --out delta.json',
  'node tools/peer94.cjs receive --store private-folder --base base.json --out received.json --invite one.fti [--bind private-IP]',
  'node tools/peer94.cjs send --store private-folder --base base.json --file delta.json --invite one.fti --to IP:port --pin SHA256-FINGERPRINT',
  'node tools/peer94.cjs import --store private-folder --base base.json --file delta.json --out received.json',
  'node tools/peer94.cjs expand --store private-folder --base base.json --file received.json --out reviewed-project.json',
  'Use --profile portable on both ends for the packaged WebAssembly solver. Default is native.',
  'Never share stores. Share the one-use invite privately and check the target and fingerprint separately.',
].join('\n')
async function main([action, ...args]) {
  if (!action || action === '--help') return console.log(usage)
  const required = new Map([
    ['init', 'store'],
    ['example', 'out'],
    ['review', 'store file'],
    ['prepare', 'store base file out'],
    ['receive', 'store base out invite'],
    ['send', 'store base file invite to pin'],
    ['import', 'store base file out'],
    ['expand', 'store base file out'],
  ])
  const keys = required.get(action)?.split(' ')
  check(keys && args.length % 2 === 0, 'See --help')
  const opts = Object.create(null)
  for (let i = 0; i < args.length; i += 2) {
    const k = args[i].slice(2)
    check(
      args[i].startsWith('--') &&
        (keys.includes(k) ||
          (k === 'profile' && action !== 'init') ||
          (k === 'bind' && action === 'receive')) &&
        !Object.hasOwn(opts, k) &&
        args[i + 1] &&
        !args[i + 1].startsWith('--'),
      'See --help'
    )
    opts[k] = args[i + 1]
  }
  check(
    keys.every((k) => opts[k]),
    'See --help'
  )
  const result = await run(action, opts)
  if (action !== 'receive') return console.log(JSON.stringify(result))
  const { target, fingerprint, expires, finished, close } = result
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
  console.log(
    JSON.stringify({
      status: 'ready',
      target,
      fingerprint,
      expires: new Date(expires).toISOString(),
    })
  )
  const final = await finished
  console.log(JSON.stringify(final))
  if (final.status !== 'match') process.exitCode = 1
}
if (require.main === module)
  main(process.argv.slice(2)).catch((e) => {
    const safe =
      /^(See --help|Choose |Invalid inbox|Inbox entry|Different revision|Use identical|Workstation cooling|Confirm recipient|Only loopback|The invitation|Invitation expired|Untrusted local|Peer proof|Wrong profile|Recipient held|Change requires|Build changed|Store must|Store full|XR source|XR manifest)/
    console.error(
      safe.test(e.message)
        ? e.message
        : 'Review held. Check installation, profile, files, store and consent. Use a fresh invitation for any retry.'
    )
    process.exitCode = 1
  })
module.exports = { run, client, diff, apply }
