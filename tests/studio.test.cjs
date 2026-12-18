const { test } = require('node:test'),
  assert = require('node:assert/strict')
const { create, solve } = require('../api/studio.cjs')
test('every native caller pairs once and gets an expiring origin-bound capability', async () => {
  let code,
    now = 0
  const server = create({
    onPairingKey: (value) => {
      code = value
    },
    now: () => now,
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const origin = 'http://127.0.0.1:' + server.address().port
  const hosted = 'https://swort.org'
  try {
    const call = (from, key, name = 'hello', data = {}) =>
      fetch(origin + '/engine/' + name, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-flighttrace': key, origin: from },
        body: JSON.stringify(data),
      })
    const index = await (await fetch(origin)).text()
    assert.match(index, /name="local-engine"/)
    assert.ok(!index.includes(code))
    assert.equal((await fetch(origin + '/package.json')).status, 404)
    assert.equal((await fetch(origin + '/api/studio.cjs')).status, 404)
    assert.equal((await fetch(origin + '/node_modules/local/app.js')).status, 404)
    assert.equal((await fetch(origin + '/hub.html')).status, 200)
    assert.equal((await call(origin, 'studio')).status, 403)
    assert.equal((await call('https://andrefp-co.github.io', 'studio')).status, 403)
    assert.equal((await call('https://example.com', code)).status, 403)
    const initial = code
    const a = await call(origin, initial)
    assert.equal(a.status, 200)
    assert.equal(a.headers.get('cache-control'), 'no-store')
    const { session } = await a.json()
    assert.match(session, /^[a-f0-9]{64}$/)
    assert.notEqual(code, initial)
    assert.notEqual(session, initial)
    assert.equal((await call(origin, initial)).status, 403)
    assert.equal((await call(origin, session, 'other')).status, 403)
    assert.equal((await call(hosted, session, 'disconnect')).status, 403)
    const bad = await call(origin, session, 'solid', { edge: 'invalid' })
    assert.equal(bad.status, 422)
    const error = await bad.json()
    assert.equal(error.code, 'invalid_job')
    assert.ok(error.requestId)
    assert.equal((await call(origin, session, 'spice', { net: '.end' })).status, 422)
    assert.equal((await call(origin, session, 'disconnect')).status, 200)
    assert.equal((await call(origin, session, 'spice')).status, 403)
    const pair = code
    const parallel = await Promise.all([call(hosted, pair), call(hosted, pair)])
    assert.deepEqual(parallel.map((r) => r.status).sort(), [200, 403])
    const b = parallel.find((r) => r.ok)
    assert.equal(b.headers.get('access-control-allow-origin'), hosted)
    const { session: remote } = await b.json()
    now = 15 * 60 * 1000 + 1
    assert.equal((await call(hosted, remote, 'disconnect')).status, 403)
    assert.equal((await call('https://andrefp-co.github.io', code)).status, 200)
  } finally {
    server.close()
  }
})
test('native inputs reject unsupported geometry and arbitrary decks', async () => {
  await assert.rejects(solve('solid', { plane: 'XYZ', radius: 2 }), /plane/)
  await assert.rejects(
    solve('spice', { ...require('../hardware').initial, net: '.control\n.endc' }),
    /Line 1/
  )
})

test('native subprocess gets only allowlisted settings, temporary HOME and redacted errors', async (t) => {
  const cp = require('node:child_process')
  const fs = require('node:fs')
  const id = require.resolve('../api/studio.cjs')
  const cached = require.cache[id]
  const original = process.env.FLIGHTTRACE_TEST_PRIVATE
  let options
  try {
    process.env.FLIGHTTRACE_TEST_PRIVATE = 'private setting'
    t.mock.method(cp, 'execFile', (bin, args, opts, done) => {
      options = opts
      queueMicrotask(() => done(new Error('private child failure'), '', 'private tool output'))
      return { stdin: { on() {}, end() {} } }
    })
    delete require.cache[id]
    const fixture = require('../api/studio.cjs')
    await assert.rejects(fixture.solve('spice', require('../hardware').initial), (error) => {
      assert.equal(error.engineStatus, 'engine_failed')
      assert.doesNotMatch(error.message, /private/)
      return true
    })
    assert.equal(options.env.FLIGHTTRACE_TEST_PRIVATE, undefined)
    assert.equal(options.env.HOME, options.cwd)
    assert.equal(options.env.TMPDIR, options.cwd)
    assert.equal(fs.existsSync(options.cwd), false)
  } finally {
    require.cache[id] = cached
    if (original === undefined) delete process.env.FLIGHTTRACE_TEST_PRIVATE
    else process.env.FLIGHTTRACE_TEST_PRIVATE = original
  }
})

test('controller export creates an exclusive private board only when requested', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const { spawnSync } = require('node:child_process')
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ft-board-'))
  try {
    fs.mkdirSync(path.join(cwd, 'data'))
    // Run against a blank board to test the filesystem independently of routing cost.
    const script = `
      const root = process.argv[1]
      const layout = require(root + '/layout')
      layout.demo = layout.blank
      require(root + '/tools/route-controller.cjs')
    `
    const run = (...args) =>
      spawnSync(process.execPath, ['-e', script, path.join(__dirname, '..'), ...args], {
        cwd,
        encoding: 'utf8',
        timeout: 10000,
      })
    assert.equal(run().status, 0)
    assert.deepEqual(fs.readdirSync(cwd), ['data'])
    const file = path.join(cwd, 'private.kicad_pcb')
    assert.equal(run(file).status, 0)
    assert.match(fs.readFileSync(file, 'utf8'), /kicad_pcb/)
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o077, 0)
    fs.writeFileSync(file, 'user board')
    assert.match(run(file).stderr, /EEXIST/)
    assert.equal(fs.readFileSync(file, 'utf8'), 'user board')
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true })
  }
})
