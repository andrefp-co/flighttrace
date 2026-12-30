'use strict'
const assert = require('node:assert/strict')
const { test } = require('node:test')
const path = require('node:path')
const fs = require('node:fs')
const { createHash } = require('node:crypto')
const { withReference, reconstruct } = require('../tools/reference92.cjs')
const { requirePlatform, nominal, plan, summarize } = require('../tools/mac92.cjs')
const meter = require('../tools/energy90.cjs')
const work = require('../tools/workload92.cjs')

test('92 host, thermal and privilege gates fail closed before a power reading', () => {
  const apple = {
    platform: 'darwin',
    arch: 'arm64',
    getuid: () => 501,
    stdin: { isTTY: true },
    stderr: { isTTY: true },
  }
  requirePlatform(true, apple)
  requirePlatform(false, { platform: 'linux', arch: 'x64' })
  for (const change of [
    { platform: 'linux' },
    { arch: 'x64' },
    { getuid: () => 0 },
    { stdin: { isTTY: false } },
    { stderr: { isTTY: false } },
  ])
    assert.throws(() => requirePlatform(true, { ...apple, ...change }))
  assert.equal(nominal({ level: 'nominal', lowPower: false }), false)
  for (const level of ['fair', 'serious', 'critical', 'unknown', undefined])
    assert.throws(() => nominal({ level, lowPower: false }))
  assert.throws(() => nominal({ level: 'nominal' }))
  assert.throws(() => nominal({ level: 'nominal', lowPower: true }, false))
})

test('92 equal-work pilots size bounded blocks or decline to measure', () => {
  const sample = [
    { mode: 'v90', operations: 24, ms: 530 },
    { mode: 'v92', operations: 24, ms: 187 },
  ]
  const p = plan('edit', sample)
  assert.equal(p.operations % 2, 0)
  assert.ok((p.operations * 187) / 24 >= 2250)
  assert.ok((p.operations * 530) / 24 < p.intervals * 200 - 1550)
  assert.equal(meter.sampleArgs(p.intervals)[0], '/usr/bin/powermetrics')
  assert.throws(() => plan('edit', sample.slice().reverse()))
  for (const ms of [0, 1, NaN, 100000])
    assert.throws(() => plan('first', [sample[0], { ...sample[1], ms }]))
})

test('92 pair comparison separates timing-only evidence, mixed readings and lower measured pairs', () => {
  // Unit fixture only. No hardware claim.
  const trial = (mode, cpuJ) => ({
    mode,
    ms: 2200,
    numbers: 113200,
    operations: 10,
    cpuJ,
    gpuJ: 0,
    joulesPerResult: cpuJ / 10,
  })
  const rows = [trial('v90', 10), trial('v92', 7), trial('v92', 8), trial('v90', 10)]
  assert.equal(summarize('first', rows, false).joules, null)
  const r = summarize('first', rows, true)
  assert.equal(r.joules.savingsPct, 25)
  assert.match(r.joules.finding, /Lower/)
  rows[3] = trial('v90', 7.5)
  assert.match(summarize('first', rows, true).joules.finding, /Inconclusive/)
  for (const change of [
    { mode: 'v90' },
    { numbers: 0 },
    { operations: 5 },
    { joulesPerResult: 0 },
    { gpuJ: Infinity },
    { cpuJ: -1 },
  ]) {
    const bad = structuredClone(rows)
    Object.assign(bad[1], change)
    assert.throws(() => summarize('first', bad, true))
  }
})

test('92 reconstructed baseline rejects stale source, wrong ranges and changed output', () => {
  const b = Buffer.from('abc')
  const hash = (buf) => createHash('sha256').update(buf).digest('hex')
  const expected = Buffer.from('aB')
  const item = { source91: hash(b), ops: [[0, 1], 'B'], sha256: hash(expected) }
  assert.deepEqual(reconstruct(b, item), expected)
  assert.throws(() => reconstruct(expected, item))
  assert.throws(() => reconstruct(b, { ...item, ops: [[-1, 1], 'B'] }))
  assert.throws(() => reconstruct(b, { ...item, ops: [[0, 1], 'b'] }))
})

test('92 pinned 90 and current solver each reproduce every reviewed XR value and edited gust sample', async () => {
  const root = path.resolve(__dirname, '..')
  let temp
  await withReference(root, async (prior) => {
    temp = prior
    const oracle = await work.controls(prior)
    const ctl = new AbortController()
    const plain = (launch) => launch()
    for (const [mode, dir] of [
      ['v90', prior],
      ['v92', root],
    ]) {
      const review = await work.execute('first', dir, mode, oracle, 1, ctl.signal, plain)
      assert.equal(review.numbers, 11320)
      const edit = await work.execute('edit', dir, mode, oracle, 2, ctl.signal, plain)
      assert.equal(edit.numbers, 89036)
      assert.equal(edit.avoided, mode === 'v90' ? 0 : 2000)
    }
    oracle.review.dense[0].fixtureMismatch = true
    await assert.rejects(
      work.execute('first', root, 'v92', oracle, 1, ctl.signal, plain),
      /field count|field/
    )
    ctl.abort()
    await assert.rejects(work.execute('edit', root, 'v92', oracle, 2, ctl.signal, plain))
  })
  assert.ok(temp && !fs.existsSync(temp))
})
