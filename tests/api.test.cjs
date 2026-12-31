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

test('controls enforce the Studio limits and a strictly increasing clock', () => {
  const command = { t: 0, bank: 0, alpha: 3, throttle: 0.5 }
  const fly = (controls) => ft.run('simulate', { duration: 1, maneuver: 'controls', controls })
  for (const field of ['bank', 'alpha', 'throttle', 't'])
    assert.throws(() => fly([{ ...command, [field]: NaN }]), /numeric/)
  for (const invalid of [
    { bank: -65.1 },
    { bank: 95 },
    { alpha: -8 },
    { alpha: 24 },
    { throttle: -0.01 },
    { throttle: 2 },
    { t: -0.1 },
  ])
    assert.throws(() => fly([{ ...command, ...invalid }]), /Control/)
  for (const t of [0, 0.5])
    assert.throws(
      () =>
        fly([
          { ...command, t: 0.5 },
          { ...command, t },
        ]),
      /strictly increasing/
    )
  for (const invalid of [
    { duration: '2' },
    { ground_m: '0' },
    { bank_deg: 70 },
    { bank_deg: Infinity },
    { sample_hz: null },
  ])
    assert.throws(() => ft.run('simulate', invalid), /duration|ground_m|bank_deg|sample_hz/)
  assert.doesNotThrow(() =>
    fly([
      { t: 0, bank: -65, alpha: -7, throttle: 0 },
      { t: 0.25, bank: 65, alpha: 23, throttle: 1 },
    ])
  )
})

test('trim holds until the requested command time, including changes inside a tick', () => {
  const cmd = { bank: 25, alpha: 3, throttle: 0.5 }
  const run = (t) =>
    ft.run('simulate', {
      duration: 0.035,
      sample_hz: 50,
      maneuver: 'controls',
      controls: [{ t, ...cmd }],
    })
  assert.deepEqual(
    run(8),
    ft.run('simulate', { duration: 0.035, sample_hz: 50, maneuver: 'level' })
  )
  const r = run(0.025)
  assert.deepEqual(
    r.rows.map((x) => x.t),
    [0, 0.02, 0.035]
  )
  assert.equal(r.rows[1].bank, 0)
  // The 38 deg/s bank actuator moves for only the last 10 ms.
  assert.equal(r.rows[2].bank, 0.38)
  assert.equal(r.duration_s, 0.035)
  const small = ft.run('simulate', { duration: 0.001, sample_hz: 1 })
  assert.deepEqual(
    small.rows.map((x) => x.t),
    [0, 0.001]
  )
})

test('sample rate cannot alter extrema or lose the terminal state', () => {
  const controls = [
    { t: 0.125, bank: 15, alpha: 7, throttle: 0.7 },
    { t: 0.45, bank: 0, alpha: 3, throttle: 0.6 },
  ]
  const flight = { duration: 2.981, maneuver: 'controls', controls }
  const reference = ft.run('simulate', { ...flight, sample_hz: 50 })
  for (const sample_hz of [1, 2, 5, 10, 25, 50]) {
    const r = ft.run('simulate', { ...flight, sample_hz })
    assert.equal(r.samples, Math.ceil(flight.duration * sample_hz) + 1)
    assert.equal(r.duration_s, flight.duration)
    assert.deepEqual(r.summary, reference.summary)
    assert.deepEqual(r.rows.at(-1), reference.rows.at(-1))
    assert.ok(r.rows.every((row, i) => !i || row.t > r.rows[i - 1].t))
    assert.deepEqual(ft.run('simulate', { ...flight, sample_hz, rows_out: false }), {
      ...r,
      rows: undefined,
    })
  }
  const sparse = ft.run('simulate', { ...flight, sample_hz: 1 })
  assert.ok(sparse.summary.max_bank_deg > Math.max(...sparse.rows.map((r) => r.bank)))
  for (const name of ['simulate', 'bus', 'worksheet']) {
    const near = ft.run(name, { duration: 1.00000001, sample_hz: 1, script: 'twice = t * 2' })
    assert.deepEqual(
      near.rows.map((r) => r.t),
      [0, 1, 1.00000001]
    )
  }
})

test('ground contact records the crossing once, including a starting contact', () => {
  const controls = [{ t: 0, bank: 0, alpha: -3, throttle: 0.6 }]
  const opts = { maneuver: 'controls', controls, duration: 5, ground_m: 3129 }
  const slow = ft.run('simulate', { ...opts, sample_hz: 1 })
  const fast = ft.run('simulate', { ...opts, sample_hz: 50 })
  assert.equal(slow.ended, 'Ground contact')
  assert.equal(slow.samples, 2)
  assert.ok(slow.duration_s > 0 && slow.duration_s < 1)
  assert.equal(slow.duration_s, slow.rows.at(-1).t)
  assert.equal(slow.rows.at(-1).h, opts.ground_m)
  assert.deepEqual(slow.rows.at(-1), fast.rows.at(-1))
  assert.deepEqual(slow.summary, fast.summary)
  assert.equal(slow.summary.height_change_m, -1)
  const startup = ft.run('simulate', { ...opts, ground_m: 3130 })
  assert.equal(startup.samples, 1)
  assert.equal(startup.duration_s, 0)
  assert.equal(startup.ended, 'Ground contact')
})

test('HTTP rejects invalid controls and can return a short flight immediately afterward', async () => {
  await withAPI({}, async (post) => {
    const control = { t: 0, bank: 0, alpha: 1, throttle: 2 }
    const bad = await post('simulate', { maneuver: 'controls', controls: [control] })
    assert.equal(bad.status, 400)
    const good = await post('simulate', { duration: 0.8, sample_hz: 1 })
    assert.equal(good.status, 200)
    assert.deepEqual(
      (await good.json()).rows.map((r) => r.t),
      [0, 0.8]
    )
  })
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

test('review checks run through the catalogue and refuse bad input as user errors', () => {
  const bay = ft.run('bay', {
    powerW: 10,
    ambientC: 25,
    wallAreaM2: 0.05,
    wallThicknessM: 0.002,
    wallConductivityWmK: 0.2,
    outsideH: 25,
  })
  assert.equal(bay.ok, undefined)
  assert.ok(Math.abs(bay.riseK - 50) < 1e-9)
  assert.throws(
    () => ft.run('bay', { powerW: 5, ambientC: 20 }),
    (e) => e.user && /No heat path/.test(e.message)
  )
  const radome = ft.run('radome', {
    frequencyHz: [24.0e9, 24.25e9],
    permittivity: [2.6, 3.0],
    lossTangent: 0.01,
    angleDeg: [0, 30],
    thicknessM: 0.0012,
    minPrintableM: 0.0012,
  })
  assert.equal(radome.within, false)
  assert.equal(radome.thinWallBuildable, false)
  const drag = ft.run('drag', {
    areaM2: 0.6,
    cd0: 0.03,
    massKg: 3,
    spanM: 2,
    speedMps: 18,
    items: [
      { name: 'fairing', frontalAreaM2: 0.003, cd: 0.1, covers: { frontalAreaM2: 0.002, cd: 1 } },
    ],
  })
  assert.ok(drag.deltaDragN < 0)
  const heights = ft.run('heights', {
    sources: [
      { name: 'lidar', causes: ['ground surface'] },
      { name: 'radar', causes: ['ground surface'] },
    ],
    gateM: 0.3,
    biasM: 0.1,
  })
  assert.deepEqual(heights.defeatedBy, ['ground surface'])
  const camera = ft.run('camera', {
    aglM: 60,
    focalMm: 16,
    sensorWidthMm: 23.5,
    sensorHeightMm: 15.6,
    widthPx: 6000,
    heightPx: 4000,
  })
  assert.ok(Math.abs(camera.acrossM - 88.125) < 1e-9)
  assert.throws(
    () => ft.run('camera', {}),
    (e) => e.user === true
  )
})
test('mask command reads STL parts and compares the view with and without an add-on', () => {
  const tri = (pts) =>
    'solid p\n' +
    pts
      .map(
        (t) =>
          'facet normal 0 0 0\nouter loop\n' +
          t.map((v) => 'vertex ' + v.join(' ')).join('\n') +
          '\nendloop\nendfacet'
      )
      .join('\n') +
    '\nendsolid p\n'
  // Rectangles in millimetres, one metre ahead of the sensor.
  const rect = (r0, r1) =>
    tri([
      [
        [1000, r0, -200],
        [1000, r1, -200],
        [1000, r1, 200],
      ],
      [
        [1000, r0, -200],
        [1000, r1, 200],
        [1000, r0, 200],
      ],
    ])
  const input = {
    originM: [0, 0, 0],
    forward: [1, 0, 0],
    right: [0, 1, 0],
    azDeg: [-35, 35, 0.5],
    elDeg: [-10, 10, 1],
    meshes: [
      { name: 'airframe', stl: rect(-1000, -600), scale: 0.001 },
      {
        name: 'pod',
        stl_base64: Buffer.from(rect(300, 500)).toString('base64'),
        scale: 0.001,
        added: true,
      },
    ],
  }
  const r = ft.run('mask', input)
  assert.equal(r.clearHalfAngleBeforeDeg, 30.5)
  assert.equal(r.clearHalfAngleAfterDeg, 16.5)
  assert.ok(r.newlyBlocked > 0)
  assert.equal(r.after.grid, undefined)
  const one = ft.run('mask', { ...input, meshes: [input.meshes[0]], grid_out: true })
  assert.equal(one.clearHalfAngleDeg, 30.5)
  assert.equal(one.grid.length, 21)
  assert.ok(Array.isArray(one.grid[0]))
  JSON.stringify(r)
  assert.throws(
    () => ft.run('mask', { ...input, meshes: [{ stl: 'not a mesh' }] }),
    /whole triangles/
  )
  assert.throws(() => ft.run('mask', { ...input, meshes: 3 }), /meshes must be a list/)
})
test('altimeter command compares a wide beam with a nadir source over a terrain step', () => {
  const track = Array.from({ length: 50 }, (_, i) => ({ t: i / 10, x: i, y: 0, z: 30 }))
  // Terrain rises 6 m between y = 4 m and y = 5 m, beside the track.
  const ground = {
    originM: [-100, 4],
    stepM: 1,
    heightsM: [
      [0, 0],
      [6, 6],
    ],
  }
  const r = ft.run('altimeter', {
    track,
    ground,
    halfAnglesDeg: [15, 21.5],
    rings: 12,
    other: { biasM: 0 },
    gateM: 0.5,
    rows_out: false,
  })
  assert.equal(r.readings, undefined)
  assert.ok(r.meanErrorM < -4.5)
  assert.equal(r.other.meanErrorM, 0)
  assert.equal(r.disagreement.overGatePct, 100)
  const flat = ft.run('altimeter', { track, ground: 2, halfAnglesDeg: [15, 21.5], mode: 'nadir' })
  assert.equal(flat.readings.length, 50)
  assert.equal(flat.readings[0].readingM, 28)
  assert.throws(() => ft.run('altimeter', { track, halfAnglesDeg: [15, 21.5], other: {} }), /gateM/)
  assert.throws(
    () => ft.run('altimeter', { track, ground: { stepM: 0 }, halfAnglesDeg: [15, 21.5] }),
    /stepM/
  )
})
