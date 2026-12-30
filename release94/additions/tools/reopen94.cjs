'use strict'
// Local review evidence is trusted only after a field-for-field comparison with
// the full uncached source path. No peer ever receives or supplies a local key.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createHash, createHmac, randomBytes, timingSafeEqual } = require('node:crypto')
const { localFile, publish } = require('./direct90.cjs')
const { digest } = require('../evidence89')
const root = path.resolve(__dirname, '..')
const source = '67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f'
const register = '954874990a41b9ed72969acd6d57592c68e3e77783bb34c7ff3a28afbea3ee17'
const sha = (value) => createHash('sha256').update(value).digest('hex')
function check(ok, why) {
  if (!ok) throw Error(why)
}
function parse(bytes) {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes))
}
function readProject(file) {
  return parse(localFile(file, 512 * 1024))
}
// Canonical JSON for designs and bounded wire data. The mesh parser itself
// normalizes signed zeros to +0 when it passes through a project JSON file.
function json(value) {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    Number.isFinite(value)
  )
    return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map(json).join(',') + ']'
  check(
    value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype,
    'Invalid object'
  )
  return (
    '{' +
    Object.keys(value)
      .sort()
      .map((k) => JSON.stringify(k) + ':' + json(value[k]))
      .join(',') +
    '}'
  )
}
// Plain JSON loses -0 and undefined. Use tags for all containers and these
// scalars. No evaluation, native object deserialization or executable format.
function pack(x) {
  if (x === undefined) return ['u']
  if (Object.is(x, -0)) return ['-']
  if (x === null || ['string', 'boolean'].includes(typeof x) || Number.isFinite(x)) return x
  if (Array.isArray(x)) {
    check(Object.keys(x).length === x.length, 'Sparse result')
    return ['a', Array.from(x, pack)]
  }
  check(
    x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype,
    'Unsupported review output'
  )
  return ['o', Object.entries(x).map(([k, v]) => [k, pack(v)])]
}
function unpack(x) {
  if (!Array.isArray(x)) return x
  if (x[0] === 'u') return undefined
  if (x[0] === '-') return -0
  if (x[0] === 'a') return x[1].map(unpack)
  check(x[0] === 'o', 'Unsupported record')
  return Object.fromEntries(x[1].map(([k, v]) => [k, unpack(v)]))
}
function owned(file, dir = false) {
  const s = fs.lstatSync(file)
  check(dir ? s.isDirectory() : s.isFile() && s.nlink === 1, 'Private local path required')
  if (process.platform !== 'win32')
    check(s.uid === process.getuid() && !(s.mode & 0o077), 'Store must be private')
}
function init(store) {
  fs.mkdirSync(store, { mode: 0o700 })
  owned(store, true)
  fs.writeFileSync(path.join(store, 'local.key'), randomBytes(32), {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  })
  return { status: 'initialized' }
}
function secret(store) {
  owned(store, true)
  const file = path.join(store, 'local.key')
  owned(file)
  const key = localFile(file, 32)
  check(key.length === 32, 'Invalid key')
  return key
}
function folder(profile) {
  check(['portable', 'native'].includes(profile), 'Choose a known arithmetic profile')
  return profile === 'native' ? root : path.join(root, 'validation94', 'portable')
}
function manifest(profile) {
  const base = folder(profile)
  const list = fs
    .readdirSync(base)
    .filter((f) => f.endsWith('.js'))
    .sort()
    .map((f) => path.join(base, f))
  if (profile === 'portable')
    list.push(path.join(base, 'scalar.cjs'), path.join(base, 'kernel.wasm'))
  for (const f of [
    'tools/reopen94.cjs',
    'tools/peer94.cjs',
    'tools/peer91.cjs',
    'tools/direct90.cjs',
    'evidence89.js',
    'api/thermal89.cjs',
  ])
    list.push(path.join(root, f))
  const data = path.join(root, 'data')
  check(
    sha(fs.readFileSync(path.join(data, 'article-14-source.zip'))) === source,
    'XR source changed'
  )
  check(
    sha(fs.readFileSync(path.join(data, 'article-14.json'))) === register,
    'XR manifest changed'
  )
  const index = path.join(data, 'xr89.bin')
  const code = list.map((file) => [
    path.relative(root, file).split(path.sep).join('/'),
    sha(fs.readFileSync(file)),
  ])
  const host = [
    process.platform,
    process.arch,
    process.version,
    process.versions.v8,
    os.release(),
    os.cpus()[0]?.model || '',
    process.execArgv,
    process.env.NODE_OPTIONS || '',
  ]
  const build = sha(
    json([
      'XR94/1',
      profile,
      code,
      source,
      register,
      fs.existsSync(index) ? sha(fs.readFileSync(index)) : null,
      profile === 'native' ? host : null,
    ])
  )
  return { profile, build, local: sha(json([build, host])) }
}
// Node keeps CommonJS modules alive. Refuse a changed release until this
// process restarts, including a kernel swapped between two local requests.
const admitted = new Map()
function pin(profile, build) {
  check(!admitted.has(profile) || admitted.get(profile) === build, 'Build changed while open')
  admitted.set(profile, build)
}
function engine(profile) {
  const base = folder(profile)
  const load = (name) => require(path.join(base, name))
  return {
    M: load('r14-mesh'),
    P: load('r14-properties'),
    X: load('xr87'),
    R: load('revision87'),
    D: load('design94'),
  }
}
async function cool() {
  const state = await require('../api/thermal89.cjs').create().read()
  check(!['serious', 'critical'].includes(state.level), 'Workstation cooling hold')
}
async function example({ out, profile = 'native' }) {
  await cool()
  pin(profile, manifest(profile).build)
  const { M, P } = engine(profile)
  const src = await M.load()
  const d = { name: 'XR-AHE-1', edits: M.repairedEdits(src), equipment: P.defaults() }
  const file = M.stringify(d, src)
  publish(out, file)
  return { status: 'stock', parts: src.length, source, project: sha(json(JSON.parse(file))) }
}
async function solve(profile, raw) {
  await cool()
  const { M, X, R, D } = engine(profile)
  const src = await M.load(undefined, { precompute: false })
  check(src.length === 96 && !M.isIndexed89(src), 'Expected uncached XR')
  const d = M.parse(raw, src)
  check(json(JSON.parse(M.stringify(d, src))) === raw, 'Use a normalized Studio XR project')
  check(
    !Object.values(d.edits).some((e) => e.native || e.joint || e.bores),
    'Only stock mesh features are supported'
  )
  const parts = M.build(src, d.edits)
  const triangles = parts.reduce((n, g) => n + (g.edit.omit ? 0 : g.pos.length / 9), 0)
  check(Number.isSafeInteger(triangles) && triangles > 0, 'No active mesh')
  const fresh = X.create().run(parts, d, { full: true })
  await cool()
  const fast = (await D.open()).run(d)
  check(
    fast.receipt?.status === 'pass' &&
      fast.data.liftCheck.status === 'pass' &&
      fast.data.beamCheck.status === 'pass',
    'A review check is missing'
  )
  const counts = R.compare(fast.data, fresh.data)
  check(
    fresh.data.model.parts.length === 96 && Object.keys(fresh.data).length === 11,
    'Incomplete result'
  )
  const encoded = pack(fresh.data)
  // Make lossless round-trip a condition of the initial admission.
  R.compare(unpack(JSON.parse(JSON.stringify(encoded))), fresh.data)
  await cool()
  return { data: fresh.data, encoded, counts, triangles }
}
function context({ store, profile = 'native' }) {
  const key = secret(store)
  const { build, local } = manifest(profile)
  pin(profile, build)
  const stamp = (id, body) =>
    createHmac('sha256', key).update('XR94/cache/1\0').update(id).update(body).digest()
  async function review(design, expected) {
    // A listener might wait for an invitation. Never reuse an admission
    // after the release, numeric kernel or key changed while waiting.
    check(
      manifest(profile).local === local && timingSafeEqual(secret(store), key),
      'Build changed while open'
    )
    const raw = json(design)
    check(Buffer.byteLength(raw) <= 524288, 'Project too large')
    const project = sha(raw),
      id = sha(json([local, project]))
    const file = path.join(store, id + '.ft94')
    const proofFor = (data) => digest(['XR94/review/1', build, project, data])
    const report = (method, record, bytes) => ({
      status: 'match',
      method,
      profile,
      build,
      project,
      proof: record.proof,
      parts: 96,
      triangles: record.triangles,
      numbers: record.counts.numbers,
      values: record.counts.values,
      storedBytes: bytes,
      flightRelease: 'hold',
    })
    async function restore() {
      owned(file)
      const bytes = localFile(file, 4 * 1024 * 1024),
        body = bytes.subarray(32)
      check(
        bytes.length > 32 && timingSafeEqual(stamp(id, body), bytes.subarray(0, 32)),
        'Untrusted local record'
      )
      const record = parse(body)
      check(record.id === id, 'Wrong revision')
      const data = unpack(record.encoded)
      check(record.proof === (await proofFor(data)), 'Restored output mismatch')
      if (expected !== undefined) check(expected === record.proof, 'Peer proof mismatch')
      return { data, report: report('authenticated-local', record, bytes.length) }
    }
    if (fs.lstatSync(file, { throwIfNoEntry: false })) return restore()
    // Refuse further admissions into a full store. Do not silently evict
    // reviewed engineering records or touch unrelated user files.
    check(fs.readdirSync(store).filter((n) => n.endsWith('.ft94')).length < 128, 'Store full')
    const { data, encoded, counts, triangles } = await solve(profile, raw)
    const proof = await proofFor(data)
    if (expected !== undefined) check(expected === proof, 'Peer proof mismatch')
    const record = { id, proof, counts, triangles, encoded }
    const body = Buffer.from(JSON.stringify(record))
    const bytes = Buffer.concat([stamp(id, body), body])
    check(bytes.length <= 4 * 1024 * 1024, 'Local record too large')
    check(manifest(profile).local === local, 'Build changed during the solve')
    try {
      publish(file, bytes)
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
      // The winner of a concurrent publication must have the same answer.
      const current = await restore()
      check(current.report.proof === proof, 'Conflicting local calculation')
    }
    return { data, report: report('full-and-incremental', record, bytes.length) }
  }
  return { build, profile, review }
}
module.exports = { check, parse, sha, readProject, json, init, example, context }
