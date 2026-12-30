'use strict'
// The operator supplies a local design on both ends. The packet contains
// bounded control deltas only. Network requests cannot choose any local path.
const fs = require('node:fs')
const path = require('node:path')
const transport = require('./direct90.cjs')
const { localFile, maxSize, publish } = transport
const { inbox } = require('./peer91.cjs')
const F = require('./flight92.cjs')
const need = (ok, message) => {
  if (!ok) throw Error(message)
}
function wire(file) {
  const design = localFile(file, maxSize)
  async function replay(bytes) {
    return (await F.verify(design, bytes)).report
  }
  return Object.freeze({
    protocol: 'FT92-FLIGHT/1',
    route: '/xr/92/flight',
    inspect: inbox.inspect,
    commit: inbox.commit,
    verify: replay,
    preflight: replay,
    confirm(answer, bytes) {
      const report = inbox.confirm(answer, bytes)
      const { header } = F.packet(bytes, design)
      need(
        answer.frames === header.plan.steps + 1 &&
          answer.integrated === header.plan.steps &&
          answer.reusedFrames === 0 &&
          answer.flightRelease === 'hold',
        'Unexpected flight acknowledgement'
      )
      return report
    },
  })
}
async function prepare({ file, plan, out }) {
  inbox.inspect(out)
  const sender = F.createSender(localFile(file, maxSize))
  const { bytes, report } = await sender.prepare(localFile(plan, F.limit))
  return inbox.commit(out, bytes, report)
}
async function batch({ file, plan, out }) {
  const records = JSON.parse(
    new TextDecoder('utf-8', { fatal: true }).decode(localFile(plan, maxSize))
  )
  need(
    Array.isArray(records) && records.length > 0 && records.length <= 16,
    'Expected 1 to 16 flight plans'
  )
  const normalized = records.map(F.normalize)
  const sender = F.createSender(localFile(file, maxSize))
  const packets = []
  for (const row of normalized) {
    packets.push(await sender.prepare(Buffer.from(JSON.stringify(row))))
  }
  // Never merge into an existing path. No input controls the destination names.
  fs.mkdirSync(out, { mode: 0o700 })
  return packets.map(({ bytes, report }, i) => {
    const name = 'flight-' + String(i + 1).padStart(2, '0') + '.json'
    return { name, ...inbox.commit(path.join(out, name), bytes, report) }
  })
}
async function offline({ design, file, out }) {
  inbox.inspect(out)
  const bytes = localFile(file, F.limit)
  return inbox.commit(out, bytes, await wire(design).verify(bytes))
}
async function expand({ design, file, out }) {
  need(out?.endsWith('.json'), 'Choose a new .json path')
  const { report, history } = await F.verify(localFile(design, maxSize), localFile(file, F.limit), {
    expand: true,
  })
  // Human-readable trajectory export. The full-precision typed proof is
  // computed before JSON serialization can omit undefined or signed zeros.
  const text = JSON.stringify({
    flightRelease: 'hold',
    receiptSha256: report.receiptSha256,
    ...history,
  })
  publish(out, text)
  return { ...report, expandedBytes: Buffer.byteLength(text), disposition: 'exported' }
}
async function receive(options) {
  return transport.receive(options, wire(options.design))
}
async function send(options) {
  need(
    typeof options.pin === 'string' && /^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(options.pin),
    'Confirm the receiver fingerprint independently'
  )
  return transport.send(options, wire(options.design))
}
const actions = new Map([
  ['prepare', [prepare, 'file plan out']],
  ['batch', [batch, 'file plan out']],
  ['import', [offline, 'design file out']],
  ['expand', [expand, 'design file out']],
  ['send', [send, 'design file invite to pin']],
  ['receive', [receive, 'design out invite']],
])
const usage = [
  'node tools/peer92.cjs prepare --file design.json --plan plan.json --out pending.json',
  'node tools/peer92.cjs batch --file design.json --plan plans.json --out new-folder',
  'node tools/peer92.cjs check --design design.json flight-01.json flight-02.json',
  'node tools/peer92.cjs import --design design.json --file pending.json --out checked.json',
  'node tools/peer92.cjs expand --design design.json --file checked.json --out flight.json',
  'node tools/peer92.cjs receive --design design.json --out checked.json --invite one.fti [--bind private-IP]',
  'node tools/peer92.cjs send --design design.json --file pending.json --invite one.fti --to IP:port --pin SHA256-FINGERPRINT',
  'Both sides must approve the same design receipt and use matching builds.',
  'Keep the one-use invitation private. Confirm the fingerprint and target separately.',
].join('\n')
async function main([action, ...args]) {
  if (!action || action === '--help') return console.log(usage)
  if (action === 'check') {
    need(
      args.length >= 3 &&
        args.length <= 18 &&
        args[0] === '--design' &&
        args.slice(1).every((p) => p && !p.startsWith('--')),
      'See --help'
    )
    const report = await F.verifyBatch(
      localFile(args[1], maxSize),
      args.slice(2).map((p) => localFile(p, F.limit))
    )
    return console.log(JSON.stringify(report))
  }
  need(actions.has(action) && args.length % 2 === 0, 'See --help')
  const [run, required] = actions.get(action)
  const keys = required.split(' ')
  const options = Object.create(null)
  for (let i = 0; i < args.length; i += 2) {
    const k = args[i].slice(2)
    need(
      args[i].startsWith('--') &&
        (keys.includes(k) || (action === 'receive' && k === 'bind')) &&
        !Object.hasOwn(options, k) &&
        args[i + 1] &&
        !args[i + 1].startsWith('--'),
      'See --help'
    )
    options[k] = args[i + 1]
  }
  need(
    keys.every((k) => options[k]),
    'See --help'
  )
  const result = await run(options)
  if (action !== 'receive') return console.log(JSON.stringify(result))
  process.once('SIGINT', result.close)
  process.once('SIGTERM', result.close)
  console.log(
    JSON.stringify({
      status: 'ready',
      target: result.target,
      fingerprint: result.fingerprint,
      expires: new Date(result.expires).toISOString(),
    })
  )
  const report = await result.finished
  console.log(JSON.stringify(report))
  if (report.status !== 'match') process.exitCode = 1
}
if (require.main === module)
  main(process.argv.slice(2)).catch((err) => {
    const safe =
      /^(Choose |Unexpected file size|Use the same verified|Use the agreed|Expected 1 to|Unsupported flight|Check control |Workstation cooling|Flight ended|See --help|Different revision|Confirm the receiver|Independent flight|Invitation expired|Only loopback|Use 1 to|Use up to)/
    console.error(
      safe.test(err.message)
        ? err.message
        : 'Flight held. Check the approved receipt, control file, matching builds and output path. Retry network delivery with a new invitation.'
    )
    process.exitCode = 1
  })
module.exports = Object.freeze({ prepare, batch, offline, expand, receive, send })
