'use strict'
// Never install an executable. Only compile the trusted bundled source
// after a user-initiated check, in a new owner-only temporary directory.
const cp = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const { promisify } = require('node:util')
const exec = promisify(cp.execFile)
const Sections = require('./sections90.cjs')
const source = path.resolve(__dirname, '../native/xr90.m')
const apple = process.platform === 'darwin' && process.arch === 'arm64' && os.endianness() === 'LE'
const system = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'C' }
function identity() {
  return crypto
    .createHash('sha256')
    .update(os.release())
    .update(fs.readFileSync(source))
    .digest('hex')
}
function marker() {
  return path.join(os.homedir(), '.flighttrace-metal90', identity() + '.ready')
}
function policy() {
  if (!apple || process.env.FLIGHTTRACE_NO_METAL === '1') return ''
  try {
    const p = marker(),
      m = fs.lstatSync(p)
    if (!m.isFile() || m.uid !== process.getuid() || m.size > 256) return ''
    const data = JSON.parse(fs.readFileSync(p, 'utf8'))
    return data.identity === identity() ? data.route : ''
  } catch {
    return ''
  }
}
function enabled() {
  return ['speed-metal', 'energy-metal'].includes(policy())
}
function select(criterion, faster) {
  if (!apple || !['speed', 'energy'].includes(criterion))
    throw Error('Requires a native Apple Silicon build of Node')
  // Previously observed device energy takes priority over a later speed check.
  if (criterion === 'speed' && ['energy-metal', 'energy-cpu'].includes(policy())) return
  const p = marker(),
    folder = path.dirname(p)
  fs.mkdirSync(folder, { mode: 0o700, recursive: true })
  const m = fs.lstatSync(folder)
  if (!m.isDirectory() || m.uid !== process.getuid() || m.mode & 0o077)
    throw Error('Metal approval folder must be private')
  const temp = p + '.' + crypto.randomUUID()
  const data = JSON.stringify({
    identity: identity(),
    route: criterion + (faster ? '-metal' : '-cpu'),
  })
  fs.writeFileSync(temp, data, { flag: 'wx', mode: 0o600 })
  try {
    fs.renameSync(temp, p)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}
async function open(signal) {
  if (!apple || process.env.FLIGHTTRACE_NO_METAL === '1')
    throw Error('Metal unavailable on this host')
  signal?.throwIfAborted()
  await exec('/usr/bin/xcode-select', ['-p'], { signal, timeout: 1500, env: system })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flighttrace-metal90-'))
  const target = path.join(dir, 'survey')
  const cleanup = () => fs.rmSync(dir, { force: true, recursive: true })
  const env = { ...system, TMPDIR: dir, HOME: dir }
  let child
  try {
    await exec(
      '/usr/bin/xcrun',
      [
        '--sdk',
        'macosx',
        'clang',
        '-O2',
        '-fobjc-arc',
        '-mmacosx-version-min=12.0',
        source,
        '-framework',
        'Foundation',
        '-framework',
        'Metal',
        '-o',
        target,
      ],
      { cwd: dir, env, timeout: 20000, maxBuffer: 128 * 1024, signal, killSignal: 'SIGKILL' }
    )
    signal?.throwIfAborted()
    child = cp.spawn(target, [], { cwd: dir, env, stdio: ['pipe', 'pipe', 'ignore'] })
  } catch (e) {
    cleanup()
    throw e
  }
  let waiting,
    resident,
    closed = false
  function close() {
    if (closed) return
    closed = true
    if (waiting) waiting.finish(Error('Metal unavailable or stopped for cooling'))
    child.stdin.destroy()
    child.kill('SIGKILL')
  }
  child.once('close', () => {
    close()
    cleanup()
  })
  child.on('error', close)
  child.stdin.on('error', close)
  child.stdout.on('error', close)
  child.stdout.on('data', (chunk) => {
    const w = waiting
    if (!w || chunk.length + w.offset > w.output.byteLength) {
      close()
      return
    }
    w.output.set(chunk, w.offset)
    w.offset += chunk.length
    if (w.offset === w.output.byteLength) w.finish()
  })
  async function classify(y, stations, stop) {
    if (closed || waiting) throw Error('Metal helper unavailable or busy')
    stop?.throwIfAborted()
    Sections.validate(stations)
    if (!(y instanceof Float32Array) || !y.length || y.length % 3 || y.length > 3000000)
      throw Error('Invalid span data')
    const n = y.length / 3,
      vertices = Buffer.from(y.buffer, y.byteOffset, y.byteLength)
    const transfer = !resident || !vertices.equals(resident)
    const frame = Buffer.alloc(132)
    frame.writeUInt32LE(transfer ? n : 0)
    Buffer.from(stations.buffer, stations.byteOffset, 128).copy(frame, 4)
    const output = new Uint8Array(2 * n)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(close, 12000)
      stop?.addEventListener('abort', close, { once: true })
      waiting = {
        output,
        offset: 0,
        finish(e) {
          clearTimeout(timer)
          stop?.removeEventListener('abort', close)
          waiting = undefined
          if (e) reject(e)
          else resolve()
        },
      }
      child.stdin.write(frame)
      if (transfer) {
        resident = Buffer.from(vertices)
        child.stdin.write(resident)
      }
    })
    return new Uint16Array(output.buffer)
  }
  return { classify, close }
}
module.exports = { apple, enabled, select, policy, open }
