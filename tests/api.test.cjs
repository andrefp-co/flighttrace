'use strict'
const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const ft = require('../api/flighttrace.cjs')
const { create } = require('../api/server.cjs')
const root = path.join(__dirname, '..')

test('catalogue lists every command with inputs', () => {
  const d = ft.describe()
  assert.deepEqual(Object.keys(d.commands), ft.commands)
  for (const c of Object.values(d.commands)) assert.ok(c.summary && c.input)
  assert.throws(() => ft.run('nope'), /Unknown command/)
  assert.throws(() => ft.run('simulate', []), /must be an object/)
})

test('simulate matches the studio example flight', () => {
  const r = ft.run('simulate')
  assert.equal(r.samples, 601)
  assert.equal(r.duration_s, 60)
  assert.equal(r.ended, null)
  assert.ok(Math.abs(r.summary.height_change_m) < 1)
  assert.ok(r.summary.max_load_g > 1 && r.summary.max_load_g < 1.2)
  assert.equal(ft.run('simulate', { rows_out: false }).rows, undefined)
  assert.equal(ft.run('simulate', { maneuver: 'level', duration: 10 }).summary.max_bank_deg, 0)
  assert.throws(() => ft.run('simulate', { duration: 9999 }), /duration/)
  assert.throws(() => ft.run('simulate', { aircraft: { wings: 3 } }), /Unknown aircraft field/)
  assert.throws(() => ft.run('simulate', { maneuver: 'controls' }), /controls/)
})

test('bus reproduces the documented 2.2 A study', () => {
  const r = ft.run('bus', { bus: { limit: 2.2 }, rows_out: false })
  assert.equal(r.summary.frames, 601)
  assert.equal(r.summary.flagged_frames, 199)
  assert.equal(r.summary.first_flag_s, 13.2)
  assert.equal(r.rows, undefined)
  const relaxed = ft.run('bus', { bus: { limit: 2.4 }, rows_out: false })
  assert.equal(relaxed.summary.peak_current_a, r.summary.peak_current_a)
  assert.ok(relaxed.summary.flagged_frames < r.summary.flagged_frames)
})

test('worksheet evaluates scripts and reports every bad line', () => {
  const r = ft.run('worksheet', { script: 'kmh = v * 3.6\nke = 0.5 * 930 * v * v', cpp: true })
  assert.deepEqual(r.outputs, ['kmh', 'ke'])
  assert.equal(r.statistics.kmh.final, 201.6)
  assert.match(r.cpp_header, /#pragma once|#include/)
  const rows = ft.run('worksheet', {
    script: 'double = a * 2',
    rows: [
      { t: 0, a: 2 },
      { t: 1, a: 5 },
    ],
  })
  assert.deepEqual(rows.rows, [
    { t: 0, double: 4 },
    { t: 1, double: 10 },
  ])
  assert.throws(
    () => ft.run('worksheet', { script: 'a = v *\nb = nothing + 1' }),
    /Line 1[^]*Line 2/
  )
})

test('circuit solves presets and custom netlists', () => {
  const dc = ft.run('circuit', { net: 'V1 in 0 10\nR1 in out 1k\nR2 out 0 1k', analysis: 'dc' })
  assert.ok(Math.abs(dc.final.v_out - 5) < 1e-6)
  const stage = ft.run('circuit', { rows_out: false })
  assert.equal(stage.analysis, 'transient')
  assert.ok(stage.final.x > 0)
  assert.throws(() => ft.run('circuit', { preset: 'warp' }), /preset must be/)
})

test('log and scan read recordings', () => {
  const csv = fs.readFileSync(path.join(root, 'example.csv'), 'utf8')
  const log = ft.run('log', { csv })
  assert.equal(log.duration_s, 10)
  assert.equal(log.channels['Battery · V'].samples, 11)
  const short = ft.run('scan', { csv, channel: 'Battery · V' })
  assert.equal(short.evaluated, 0)
  assert.match(short.note, /not a clean result/)
  let text = 'time_s,battery_v\n'
  for (let i = 0; i < 400; i++)
    text += i * 0.25 + ',' + (i > 300 && i < 310 ? 12 : 16 + 0.01 * Math.sin(i)) + '\n'
  const found = ft.run('scan', { csv: text, channel: 'Battery · V' })
  assert.equal(found.note, undefined)
  assert.equal(found.episodes[0].direction, 'low')
  assert.ok(found.episodes[0].time >= 75 && found.episodes[0].time <= 78)
  assert.throws(() => ft.run('scan', { csv, channel: 'x' }), /channel must be one of/)
  assert.throws(() => ft.run('log', {}), /Provide csv/)
})

test('command line prints JSON and fails with a message', () => {
  const cli = path.join(root, 'api/cli.cjs')
  const out = JSON.parse(execFileSync(process.execPath, [cli, 'aircraft'], { encoding: 'utf8' }))
  assert.ok(out.summary.stall_speed_mps > 20)
  assert.throws(() => execFileSync(process.execPath, [cli, 'nope'], { stdio: 'pipe' }))
})

test('server answers on loopback and rejects non JSON posts', async () => {
  let key
  const server = create({
    onKey: (value) => {
      key = value
    },
  })
  const authorization = 'Bearer ' + key
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const base = 'http://127.0.0.1:' + server.address().port
  try {
    assert.equal((await fetch(base + '/v1')).status, 401)
    const list = await (await fetch(base + '/v1', { headers: { authorization } })).json()
    assert.equal(list.version, ft.version)
    const post = (p, body, type = 'application/json') =>
      fetch(base + p, { method: 'POST', headers: { 'content-type': type, authorization }, body })
    const ok = await post('/v1/aircraft', '{"aircraft":{"mass":800}}')
    assert.equal(ok.status, 200)
    assert.match(ok.headers.get('content-security-policy'), /frame-ancestors/)
    assert.equal(
      (await fetch(base + '/v1', { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status,
      403
    )
    assert.equal((await ok.json()).aircraft.mass, 800)
    assert.equal(ok.headers.get('access-control-allow-origin'), null)
    assert.equal((await post('/v1/aircraft', '{}', 'text/plain')).status, 415)
    assert.equal((await post('/v1/aircraft', '{bad')).status, 400)
    assert.equal((await post('/v1/nope', '{}')).status, 404)
    assert.equal((await fetch(base + '/v1/aircraft', { headers: { authorization } })).status, 405)
  } finally {
    server.close()
  }
})

test('C++ export uses bounded identifiers and separate input metadata', () => {
  for (const name of [
    'line\nbreak',
    'name\rend',
    'too long '.repeat(9),
    '9first',
    'bad ',
    'x'.repeat(65),
    'a\u2028b',
  ]) {
    assert.throws(
      () => ft.run('worksheet', { script: 'out=t', rows: [{ t: 1, [name]: 1 }], cpp: true }),
      /channel identifiers/
    )
  }
  const wide = Object.fromEntries(Array.from({ length: 128 }, (_, i) => ['c' + i, i]))
  assert.throws(
    () => ft.run('worksheet', { script: 'out=t', rows: [{ t: 0, ...wide }], cpp: true }),
    /128/
  )
  const { cpp_header, cpp_inputs } = ft.run('worksheet', {
    script: 'result=raw_speed*2',
    rows: [{ t: 0, raw_speed: 1 }],
    cpp: true,
  })
  assert.deepEqual(cpp_inputs, [
    { id: 'v0', name: 't' },
    { id: 'v1', name: 'raw_speed' },
  ])
  assert.doesNotMatch(cpp_header, /raw_speed/)
  assert.match(cpp_header, /double v0, double v1/)
  const compiler = require('node:child_process').spawnSync(
    'g++',
    ['-std=c++17', '-x', 'c++', '-fsyntax-only', '-'],
    { input: cpp_header, timeout: 10000, encoding: 'utf8' }
  )
  if (compiler.error?.code !== 'ENOENT') assert.equal(compiler.status, 0, compiler.stderr)
})

async function withAPI(budget, run) {
  let key
  const server = create({
    onKey: (k) => {
      key = k
    },
    budget,
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const base = 'http://127.0.0.1:' + server.address().port + '/v1/'
  try {
    await run((name, data, credential = key) =>
      fetch(base + name, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + credential, 'content-type': 'application/json' },
        body: JSON.stringify(data),
      })
    )
  } finally {
    server.close()
  }
}

test('API rejects oversized work, redacts errors and releases worker capacity', async () => {
  await withAPI({ concurrency: 1, maxOutput: 4096 }, async (post) => {
    assert.equal((await post('aircraft', {}, 'invalid')).status, 401)
    const marker = 'Private aircraft name'
    const bad = await post('aircraft', { aircraft: { [marker]: 1 } })
    const msg = await bad.json()
    assert.equal(bad.status, 400)
    assert.equal(msg.code, 'invalid_input')
    assert.ok(msg.requestId)
    assert.ok(!JSON.stringify(msg).includes(marker))
    const output = await post('simulate', {})
    assert.equal(output.status, 413)
    assert.equal((await output.json()).code, 'output_limit')
    const heavy = await post('ecad', {
      steps: 10000,
      tolerance: 'v_out',
      net: 'V1 in 0 1\nR1 in a 2\nR2 a b 2\nR3 b c 2\nR4 c d 2\nR5 d 0 2',
    })
    assert.equal(heavy.status, 413)
    assert.equal((await heavy.json()).code, 'work_limit')
    const ok = await post('bus', { bus: { limit: 2.2 }, rows_out: false })
    assert.equal(ok.status, 200)
    assert.equal((await ok.json()).summary.flagged_frames, 199)
  })
})

test('API queue admission is bounded and the wall budget kills a job', async () => {
  await withAPI({ ms: 1, concurrency: 1, waiting: 1 }, async (post) => {
    const fail = await post('aircraft', {})
    assert.equal(fail.status, 504)
    assert.equal((await fail.json()).code, 'time_limit')
  })
  await withAPI({ concurrency: 1, waiting: 1 }, async (post) => {
    const statuses = await Promise.all(
      Array.from({ length: 5 }, () => post('bus', { rows_out: false }).then((r) => r.status))
    )
    assert.ok(statuses.includes(429))
    assert.ok(statuses.includes(200))
    assert.equal((await post('aircraft', {})).status, 200)
  })
})

test('launch credentials use private, per-run files and stay out of terminal output', () => {
  const home = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ft-home-'))
  try {
    const check = `
      const assert = require('node:assert/strict')
      const fs = require('node:fs')
      const path = require('node:path')
      const { token, privateFile } = require('./api/local.cjs')
      const a = privateFile('key.txt')
      const b = privateFile('key.txt')
      const first = token(), second = token()
      a.write(first)
      b.write(first)
      assert.notEqual(a.file,b.file)
      if (process.platform !== 'win32') {
        assert.equal(fs.statSync(a.file).mode & 0o077, 0)
        assert.equal(fs.statSync(path.dirname(a.file)).mode & 0o077, 0)
      }
      a.write(second)
      assert.ok(fs.readFileSync(a.file, 'utf8') === second)
      assert.ok(fs.readFileSync(b.file, 'utf8') === first)
      assert.equal(fs.readdirSync(path.dirname(a.file)).length, 1)
    `
    const stdout = execFileSync(process.execPath, ['-e', check], {
      cwd: root,
      env: { ...process.env, HOME: home, USERPROFILE: home },
      stdio: 'pipe',
      timeout: 10000,
    })
    assert.equal(stdout.length, 0)
    assert.deepEqual(fs.readdirSync(home), [])
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
})
