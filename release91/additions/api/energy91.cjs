'use strict'
// The local marker only selects how to compute. It never supplies a result.
// Without two consistent paired measurements, keep exact CPU reuse enabled.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const apple = process.platform === 'darwin' && process.arch === 'arm64'
const folder = path.join(os.homedir(), '.flighttrace-energy91')
const marker = path.join(folder, 'cpu.json')
const order = Object.freeze(['fresh', 'cached', 'cached', 'fresh'])
let stamp, choice, identity
function fingerprint() {
  if (!identity) {
    const digest = crypto.createHash('sha256')
    digest.update(
      JSON.stringify([os.release(), os.cpus()[0]?.model, process.version, process.arch])
    )
    for (const file of [
      __filename,
      './survey90.cjs',
      './stock91.cjs',
      './sections90.cjs',
      './thermal89.cjs',
      '../r14-mesh.js',
      '../tools/energy90.cjs',
      '../tools/workload91.cjs',
      '../tools/mac91.cjs',
    ])
      digest.update(fs.readFileSync(path.resolve(__dirname, file)))
    identity = digest.digest('hex')
  }
  return identity
}
function valid(trials) {
  return (
    Array.isArray(trials) &&
    trials.length === 4 &&
    order.every((mode, i) => {
      const row = trials[i]
      return (
        row?.mode === mode &&
        Number.isFinite(row.joulesPerResult) &&
        row.joulesPerResult > 0 &&
        Number.isInteger(row.operations) &&
        row.operations >= 8 &&
        row.operations % 4 === 0 &&
        row.operations === trials[0].operations
      )
    })
  )
}
function preferReuse(trials) {
  if (!valid(trials)) return true
  return !(
    trials[0].joulesPerResult <= 0.95 * trials[1].joulesPerResult &&
    trials[3].joulesPerResult <= 0.95 * trials[2].joulesPerResult
  )
}
function readChoice(data, id, now) {
  if (
    data?.id !== id ||
    !Number.isSafeInteger(data?.at) ||
    now < data.at ||
    now - data.at >= 30 * 86400000
  )
    return true
  return preferReuse(data.trials)
}
function checkPrivate(file, directory) {
  const m = fs.lstatSync(file)
  if (
    m.uid !== process.getuid() ||
    m.mode & 0o077 ||
    (directory ? !m.isDirectory() : !m.isFile() || m.size > 4096)
  )
    throw Error('Energy preferences must be private to this user')
}
function shouldReuse() {
  if (!apple || process.env.FLIGHTTRACE_BENCH_91 === '1') return true
  const now = Date.now()
  if (now >= stamp && now - stamp < 60000) return choice
  stamp = now
  choice = true
  try {
    checkPrivate(folder, true)
    checkPrivate(marker, false)
    choice = readChoice(JSON.parse(fs.readFileSync(marker, 'utf8')), fingerprint(), now)
  } catch {}
  return choice
}
function select(trials) {
  if (!apple || process.getuid() === 0 || !valid(trials))
    throw Error('Requires two complete local Apple Silicon energy comparisons')
  const data = {
    id: fingerprint(),
    at: Date.now(),
    trials: trials.map(({ mode, operations, joulesPerResult }) => ({
      mode,
      operations,
      joulesPerResult,
    })),
  }
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  checkPrivate(folder, true)
  const temp = marker + '.' + crypto.randomUUID()
  fs.writeFileSync(temp, JSON.stringify(data), { flag: 'wx', mode: 0o600 })
  try {
    fs.renameSync(temp, marker)
  } finally {
    fs.rmSync(temp, { force: true })
  }
  stamp = undefined
  return preferReuse(data.trials)
}
module.exports = { shouldReuse, select, order, preferReuse, readChoice, fingerprint }
