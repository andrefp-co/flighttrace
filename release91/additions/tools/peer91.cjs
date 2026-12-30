'use strict'
// Verified delivery to an operator-selected path. No remote path, no
// automatic project edits, no background listener, no stored private keys.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const transport = require('./direct90.cjs')
const { localFile, maxSize, publish } = transport
const protocol = 'FT91-TLS/1'
const route = '/xr/91/receipt'
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const need = (v, reason) => {
  if (!v) throw Error(reason)
}
function inspect(file) {
  need(typeof file === 'string' && file.endsWith('.json'), 'Choose a local .json file')
  const info = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!info) return
  need(info.isFile() && info.size > 0 && info.size <= maxSize, 'Invalid inbox entry')
  if (process.platform !== 'win32')
    need(info.uid === process.getuid() && !(info.mode & 0o077), 'Inbox entry must be private')
}
function accept(file, bytes) {
  inspect(file)
  let disposition = 'saved'
  try {
    // No overwrite, even if two offline imports race for an empty destination.
    publish(file, bytes)
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
    disposition = 'duplicate'
  }
  inspect(file)
  need(
    localFile(file, maxSize).equals(bytes),
    'Different revision already saved. Choose a new inbox file.'
  )
  // File data was flushed before publication. Sync the directory entry
  // before acknowledging persistence on supported local POSIX filesystems.
  if (process.platform !== 'win32') {
    const fd = fs.openSync(
      path.dirname(path.resolve(file)),
      fs.constants.O_RDONLY | fs.constants.O_DIRECTORY
    )
    try {
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
  }
  return disposition
}
async function verify(bytes) {
  need(bytes.length > 0 && bytes.length <= maxSize, 'Receipt size outside limits')
  const raw = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  const header = JSON.parse(raw)
  const M = require('../r14-mesh'),
    E = require('../evidence89')
  require('../continuum-build')
  need(
    header?.format === 'XR89/1' &&
      header.source === M.sourceHash &&
      header.build === globalThis.ContinuumBuild,
    'Use identical builds and the same XR source'
  )
  const pressure = require('../api/thermal89.cjs').create()
  async function cool() {
    need(
      !['serious', 'critical'].includes((await pressure.read()).level),
      'Workstation cooling hold'
    )
  }
  await cool()
  // Always reopen the source archive and skip staged moments, the startup
  // index and every incremental solver cache when accepting a revision.
  const source = await M.load(undefined, { precompute: false })
  need(source.length === 96 && !M.isIndexed89(source), 'Direct baseline unavailable')
  await cool()
  const report = await E.create(source).verify(raw, { full: true })
  need(
    report.status === 'match' &&
      report.proof === header.proof &&
      report.reusedTriangles === 0 &&
      report.linkedReused === 0 &&
      report.scannedTriangles > 0,
    'Direct replay failed'
  )
  await cool()
  return {
    status: 'match',
    proof: report.proof,
    bytes: bytes.length,
    numbers: report.counts.numbers,
    receiptSha256: digest(bytes),
    method: 'full-source',
    parts: source.length,
    triangles: report.scannedTriangles,
  }
}
function commit(file, bytes, report) {
  const disposition = accept(file, bytes)
  return { ...report, disposition }
}
function confirm(answer, bytes) {
  const { receiptSha256, method, disposition, parts, triangles } = answer
  need(
    answer.receiptSha256 === digest(bytes) &&
      method === 'full-source' &&
      ['saved', 'duplicate'].includes(disposition) &&
      parts === 96 &&
      Number.isSafeInteger(triangles) &&
      triangles > 0,
    'Recipient did not acknowledge these bytes'
  )
  return { receiptSha256, method, disposition, parts, triangles }
}
const wire = Object.freeze({ protocol, route, inspect, verify, commit, confirm })
async function prepare({ file, out }) {
  const bytes = localFile(file, maxSize)
  const report = await transport.verifyReceipt(bytes)
  return {
    ...report,
    method: 'local-replay',
    receiptSha256: digest(bytes),
    disposition: accept(out, bytes),
  }
}
async function offline({ file, out }) {
  const bytes = localFile(file, maxSize)
  return commit(out, bytes, await verify(bytes))
}
function receive(options) {
  return transport.receive(options, wire)
}
async function send(options) {
  need(
    typeof options.pin === 'string' && /^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(options.pin),
    'Confirm the receiver fingerprint independently'
  )
  return transport.send(options, wire)
}
const usage = [
  'node tools/peer91.cjs prepare --file receipt.json --out pending.json',
  'node tools/peer91.cjs import --file pending.json --out checked.json',
  'node tools/peer91.cjs receive --out checked.json --invite one.fti [--bind private-IP]',
  'node tools/peer91.cjs send --file pending.json --invite one.fti --to IP:port --pin SHA256-FINGERPRINT',
  'Only the sender and recipient may see the invitation. Use a separate authenticated channel to check endpoint and pin.',
  'Retry uncertain delivery with a fresh invitation, the same saved revision and the same destination.',
].join('\n')
async function main([action, ...args]) {
  if (!action || action === '--help') return console.log(usage)
  const required = new Map([
    ['prepare', ['file', 'out']],
    ['import', ['file', 'out']],
    ['receive', ['out', 'invite']],
    ['send', ['file', 'invite', 'to', 'pin']],
  ])
  const keys = required.get(action)
  need(keys && args.length % 2 === 0, 'See --help')
  const opts = Object.create(null)
  for (let i = 0; i < args.length; i += 2) {
    const k = args[i].slice(2)
    need(
      args[i].startsWith('--') &&
        (keys.includes(k) || (action === 'receive' && k === 'bind')) &&
        !Object.hasOwn(opts, k) &&
        args[i + 1] &&
        !args[i + 1].startsWith('--'),
      'See --help'
    )
    opts[k] = args[i + 1]
  }
  need(
    keys.every((k) => opts[k]),
    'See --help'
  )
  if (action !== 'receive') {
    const run = action === 'prepare' ? prepare : action === 'import' ? offline : send
    return console.log(JSON.stringify(await run(opts)))
  }
  const session = await receive(opts)
  const { target, fingerprint, expires } = session
  process.once('SIGINT', session.close)
  process.once('SIGTERM', session.close)
  console.log(
    JSON.stringify({
      status: 'ready',
      target,
      fingerprint,
      expires: new Date(expires).toISOString(),
    })
  )
  const result = await session.finished
  console.log(JSON.stringify(result))
  if (result.status !== 'match') process.exitCode = 1
}
if (require.main === module)
  main(process.argv.slice(2)).catch((err) => {
    const safe =
      /^(Choose |Invalid inbox|Inbox entry|Different revision|Use identical|Workstation cooling|Confirm the receiver|See --help|Only loopback|The invitation|Invitation expired)/
    console.error(
      safe.test(err.message)
        ? err.message
        : 'Transfer held or acknowledgement missing. Keep the revision. Check both builds and retry with a fresh invitation and the same output.'
    )
    process.exitCode = 1
  })
module.exports = Object.freeze({ prepare, offline, receive, send })
