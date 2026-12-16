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
  const server = create()
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const base = 'http://127.0.0.1:' + server.address().port
  try {
    const list = await (await fetch(base + '/v1')).json()
    assert.equal(list.version, ft.version)
    const post = (p, body, type = 'application/json') =>
      fetch(base + p, { method: 'POST', headers: { 'content-type': type }, body })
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
    assert.equal((await fetch(base + '/v1/aircraft')).status, 405)
  } finally {
    server.close()
  }
})
