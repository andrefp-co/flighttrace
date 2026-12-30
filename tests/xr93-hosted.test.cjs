'use strict'
// Public XR fixture replay. Normal local npm test remains offline. See release93/HOSTED.md.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')

const base = path.resolve(__dirname, '..', 'release93')
const fixture = [
  [
    'data/article-14.json',
    81488,
    '954874990a41b9ed72969acd6d57592c68e3e77783bb34c7ff3a28afbea3ee17',
  ],
  [
    'data/article-14-source.zip',
    10237784,
    '67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f',
  ],
  [
    'static/xr92/mesh.js',
    28324,
    'd21c57cf88a0a9049131314dfb6f9d1b61d93b440f2693e2b5453d03bb8ef399',
  ],
  [
    'static/xr92/properties.js',
    389987,
    'c3abf59ee306ccfaefad876069a3185d3cba38a310396621e827583fd4f6b948',
  ],
  [
    'static/xr92/studio.js',
    1722302,
    '2f5625e08b3295e855a4455e7ba0db7c2a0377117329b0b6094d5946acc791e5',
  ],
  [
    'static/xr92/checks.js',
    343913,
    'e731bca7f42db5f35435f24143fb95ee24f8c31b67f502b95b46e447380f3fdc',
  ],
]
const env = process.env
const gha = env.GITHUB_ACTIONS === 'true'
const branch = 'release/flighttrace-93'
function enabled() {
  if (!gha) return Boolean(env.FT93_PAGES) || env.FT93_LIVE === '1'
  if (env.GITHUB_REPOSITORY !== 'andrefp-co/flighttrace') return false
  if (env.GITHUB_EVENT_NAME === 'push' && env.GITHUB_REF === 'refs/heads/' + branch) return true
  if (!['push', 'pull_request'].includes(env.GITHUB_EVENT_NAME)) return false
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'))
  if (env.GITHUB_EVENT_NAME === 'pull_request') {
    const { head, base } = event.pull_request
    return (
      head.repo?.full_name === env.GITHUB_REPOSITORY && head.ref === branch && base.ref === 'main'
    )
  }
  if (env.GITHUB_REF !== 'refs/heads/main') return false
  return (
    (event.commits || []).some((c) =>
      [...(c.added || []), ...(c.modified || []), ...(c.removed || [])].some(
        (p) => p.startsWith('release93/') || p === 'tests/xr93-hosted.test.cjs'
      )
    ) || /flighttrace[ -]?93\b|release93\//i.test(event.head_commit?.message || '')
  )
}
async function read(name, size) {
  if (!gha && env.FT93_PAGES) {
    const file = path.join(env.FT93_PAGES, name)
    assert.equal(fs.statSync(file).size, size, name + ' size')
    return fs.readFileSync(file)
  }
  const response = await fetch('https://swort.org/' + name, {
    method: 'GET',
    redirect: 'error',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(60000),
  })
  assert.equal(response.status, 200, name + ' HTTP ' + response.status)
  const output = Buffer.alloc(size)
  let n = 0
  for await (const block of response.body) {
    assert(n + block.length <= size, name + ' exceeded length')
    output.set(block, n)
    n += block.length
  }
  assert.equal(n, size, name + ' truncated')
  return output
}
let shared
const current = () => (shared ||= obtain())
const sha = (data) => createHash('sha256').update(data).digest('hex')
async function obtain(manifest = fixture) {
  const files = {}
  for (const [name, size, digest] of manifest) {
    const bytes = await read(name, size)
    assert.equal(sha(bytes), digest, 'Unexpected public asset ' + name)
    files[name] = bytes
  }
  return files
}
// Recover complete, standalone CommonJS-capable modules from these exact
// pinned builds. Do not load DOM scripts or insert hooks into physics code.
function stage(root, files, legacy = false) {
  const delta = JSON.parse(fs.readFileSync(path.join(base, 'public-capture.json'), 'utf8'))
  const write = (name, data) =>
    fs.writeFileSync(path.join(root, name), data, { flag: 'wx', mode: 0o600 })
  const put = (name, bytes) => {
    write(name, bytes)
    if (legacy) return
    if (Object.hasOwn(delta, name)) {
      const patch = delta[name]
      assert.equal(sha(bytes), patch.source, name + ' before capture')
      let text = bytes.toString('utf8')
      for (const [old, change] of patch.edits) {
        assert(old && text.includes(old) && text.indexOf(old) === text.lastIndexOf(old), name)
        text = text.replace(old, () => change)
      }
      assert.equal(sha(text), patch.target, name + ' after capture')
      bytes = text
    }
    write('capture/' + name, bytes)
  }
  fs.mkdirSync(path.join(root, 'capture', 'data'), { recursive: true, mode: 0o700 })
  fs.mkdirSync(path.join(root, 'data'), { mode: 0o700 })
  for (const name of ['data/article-14.json', 'data/article-14-source.zip']) put(name, files[name])
  const target = legacy ? 'static/xr90/' : 'static/xr92/'
  put('r14-mesh.js', files[target + 'mesh.js'])
  put('r14-properties.js', files[legacy ? 'r14-properties.js' : target + 'properties.js'])
  const groups = {
    studio: { R14Dynamics: 'r14-dynamics', R14Environment: 'r14-environment', XRLink: 'linked' },
    checks: {
      ContinuumTrace: 'continuum-trace',
      ContinuumFleet: 'continuum-fleet',
      ContinuumStructure: 'continuum-structure',
      FTReplay91: 'replay91',
      FTSection87: 'section87',
      FTRevision87: 'revision87',
      FTGeometry88: 'geometry88',
      FTXR87: 'xr87',
      FTRoute90: 'route90',
      FlightPower: 'flight-power',
    },
  }
  for (const [bundle, names] of Object.entries(groups)) {
    const text = files[target + bundle + '.js'].toString('utf8')
    for (const [id, name] of Object.entries(names)) {
      if (legacy && id === 'FTReplay91') continue
      const marker = (id === 'FlightPower' ? 'window.' : 'globalThis.') + id + '='
      const at = text.indexOf(marker)
      assert(at > 0 && at === text.lastIndexOf(marker), id)
      const begin = text.lastIndexOf('(()=>{', at),
        end = text.indexOf('})()', at)
      assert(begin > 0 && begin < at && end > at, id)
      put(name + '.js', "'use strict';" + text.slice(begin, end + 4) + ';\n')
    }
  }
  if (legacy) return
  write('check.cjs', fs.readFileSync(path.join(base, 'xr93-replay.cjs')))
  write('capture/design93.js', fs.readFileSync(path.join(base, 'additions/design93.js')))
}

test(
  'XR93 reproducible design and flight comparison on public 92 kernels',
  { skip: enabled() ? false : 'offline by default', timeout: 600000 },
  async () => {
    const files = await current()
    const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'ft-xr93-'))
    try {
      stage(root, files)
      // Keep the original native replay and its reference intact. Explicit
      // portable jobs use the same scalar WebAssembly math implementation
      // for the independent rebuild and captured replay on every OS.
      const portable = env.FT93_REPLAY_PROFILE === 'portable'
      if (portable) {
        const math = require('../release93/math/stage.cjs')
        math.stage(root)
        math.stage(path.join(root, 'capture'))
      }
      const run = spawnSync(
        process.execPath,
        ['--permission', '--allow-fs-read=' + root, path.join(root, 'check.cjs')],
        {
          cwd: root,
          env: {},
          encoding: 'utf8',
          timeout: 150000,
          maxBuffer: 32768,
        }
      )
      if (run.error) throw run.error
      assert.equal(run.status, 0, run.stderr.slice(-2400) || 'Replay failed')
      const { measurement, ...actual } = JSON.parse(run.stdout)
      const truth = portable ? 'xr93-portable.json' : 'xr93-expected.json'
      const expected = JSON.parse(fs.readFileSync(path.join(base, truth), 'utf8'))
      assert.deepStrictEqual(actual, expected)
      console.log(
        'XR93 independent replay',
        JSON.stringify({
          profile: portable ? 'portable' : 'native',
          platform: process.platform,
          arch: process.arch,
          node: process.version,
          provenance: gha ? 'github-actions' : env.FT93_PAGES ? 'local-mirror' : 'local-https',
          revision: gha ? env.GITHUB_SHA : undefined,
          run: gha ? env.GITHUB_RUN_ID : undefined,
          fixture: sha(JSON.stringify(fixture)),
          designModule: sha(fs.readFileSync(path.join(root, 'capture/design93.js'))),
          candidateProperties: sha(fs.readFileSync(path.join(root, 'capture/r14-properties.js'))),
          candidateGeometry: sha(fs.readFileSync(path.join(root, 'capture/geometry88.js'))),
          measurement,
          ...actual,
        })
      )
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }
)

// Matrix runs separately. A slow sample is a measurement, never a failure.
const extra = [
  ['r14-properties.js', 389742, '47fce030499fb50b71c0a9cf9c9f7863f7b2cc38d9c93f3392e24e8b83d61356'],
  [
    'static/xr90/mesh.js',
    26291,
    '3ccb490ce12fdab8cd4a05189c40830834abfea1abaf4e7be427d42184a304d1',
  ],
  [
    'static/xr90/checks.js',
    308975,
    '3bb982e3e1da99e0a26c9663b7cd83db9d0a83a5009219274cde48732722487c',
  ],
  [
    'static/xr90/studio.js',
    1719760,
    'b9a61ea9a7f79b4e80e8d1ead78cf8172a4388d7a0c25bcbcc8bde8027aeb12a',
  ],
  [
    'static/xr90/points-b498996a.bin',
    7417908,
    'b498996ad8042ed52b3c5c198073f8709bcc5260ffb152151985505e1f432da7',
  ],
]
const compareHosts =
  enabled() &&
  (gha ? env.GITHUB_EVENT_NAME === 'pull_request' : ['1', 'smoke'].includes(env.FT93_MATRIX))
test(
  'XR93 edit matrix versus public FlightTrace 90',
  { skip: compareHosts ? false : 'same-repository release PR or local opt-in', timeout: 700000 },
  async () => {
    const files = { ...(await current()), ...(await obtain(extra)) }
    const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'ft-matrix93-'))
    try {
      stage(root, files)
      stage(path.join(root, 'v90'), files, true)
      const save = (relative, data) =>
        fs.writeFileSync(path.join(root, relative), data, { flag: 'wx', mode: 0o600 })
      for (const version of ['v90', 'capture'])
        save(version + '/data/xr89.bin', files['static/xr90/points-b498996a.bin'])
      save('matrix.cjs', fs.readFileSync(path.join(base, 'xr93-matrix.cjs')))
      const rounds = !gha && env.FT93_MATRIX === 'smoke' ? 1 : 11
      const run = spawnSync(
        process.execPath,
        ['--permission', '--allow-fs-read=' + root, path.join(root, 'matrix.cjs'), String(rounds)],
        {
          cwd: root,
          env: {},
          encoding: 'utf8',
          timeout: 320000,
          maxBuffer: 131072,
        }
      )
      if (run.error) throw run.error
      assert.equal(run.status, 0, run.stderr.slice(-2600) || 'Matrix failed')
      const { summary, edits } = JSON.parse(run.stdout)
      assert.equal(edits.length, 110)
      assert.equal(summary.rounds, rounds)
      console.log(
        'XR93 matrix milliseconds',
        JSON.stringify({
          fixture: sha(JSON.stringify([...fixture, ...extra])),
          node: process.version,
          run: gha ? env.GITHUB_RUN_ID : undefined,
          ...summary,
        })
      )
      for (const row of edits) console.log('XR93 median', JSON.stringify(row))
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  }
)
