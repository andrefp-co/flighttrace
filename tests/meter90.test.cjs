'use strict'
const assert = require('node:assert/strict')
const { test } = require('node:test')
const E = require('../tools/energy90.cjs')
function sample({ cpu = '1 W', gpu = '500 mW', omit = false, double = false, lag = 0 } = {}) {
  const meter = E.reader()
  meter.line('Machine identity is not recorded')
  for (let i = 1; i <= 20; i++) {
    const t = 200 * i + (i === 6 ? lag : 0)
    assert.equal(meter.line('*** Sampled system activity (clock) (200.00ms elapsed) ***', t), i)
    meter.line('CPU Power: ' + cpu, t)
    if (double) meter.line('CPU Power: ' + cpu, t)
    if (!omit) meter.line('GPU Power: ' + gpu, t)
    meter.line('Combined Power (CPU + GPU + ANE): 1500 mW', t)
  }
  return meter.finish()
}
test('Meter integrates units and clips boundary bins to complete verified work', () => {
  const v = E.integrate(sample(), { start: 420, end: 2420, operations: 10, mode: 'cpu' })
  assert.equal(v.ms, 2000)
  assert.equal(v.rows.length, 11)
  assert.equal(v.rows[0].ms, 180)
  assert.equal(v.rows.at(-1).ms, 20)
  assert.ok(Math.abs(v.joulesPerResult - 0.3) < 1e-10)
  assert.ok(Math.abs(v.cpuJ - 2) < 1e-10 && Math.abs(v.gpuJ - 1) < 1e-10)
})
test('No energy credit for missing, duplicate, late, zero or ambiguous telemetry', () => {
  for (const options of [
    { omit: true },
    { double: true },
    { lag: 155 },
    { cpu: '12 %' },
    { gpu: 'n/a' },
  ])
    assert.throws(() => sample(options))
  const work = { start: 420, end: 2420, operations: 10, mode: 'metal' }
  assert.throws(() => E.integrate(sample({ cpu: '0 mW' }), work))
  assert.throws(() => E.integrate(sample({ gpu: '0 mW' }), work))
  for (const invalid of [
    { operations: 0 },
    { operations: 1.5 },
    { start: 0 },
    { end: 3900 },
    { end: 1020 },
  ]) {
    assert.throws(() => E.integrate(sample(), { ...work, ...invalid }))
  }
  assert.throws(() => E.reader().finish())
})
test('Bidirectional measurement reports slower paths or conflicting pairs honestly', () => {
  const trials = [
    ['base', 1],
    ['candidate', 0.8],
    ['candidate', 1.5],
    ['base', 1],
  ].map(([mode, joulesPerResult]) => ({ mode, joulesPerResult }))
  const c = E.compare(trials, 'base', 'candidate')
  assert.equal(c.direction, 'mixed')
  assert.ok(Math.abs(c.savingsPct + 15) < 1e-10)
  assert.throws(() => E.compare(trials.slice(1), 'base', 'candidate'))
})
test('Sampler can launch only the bounded Apple utility and waits for two headers before retaining telemetry', async (t) => {
  const cp = require('node:child_process')
  const { EventEmitter } = require('node:events')
  const { PassThrough } = require('node:stream')
  const meter = new EventEmitter()
  meter.stdout = new PassThrough()
  let clock = 0,
    launches = 0
  t.mock.method(process.hrtime, 'bigint', () => BigInt(clock) * 1000000n)
  t.mock.method(cp, 'spawn', (binary, args, options) => {
    assert.equal(binary, '/usr/bin/sudo')
    assert.equal(args[0], '/usr/bin/powermetrics')
    assert.equal(args[args.indexOf('-n') + 1], '20')
    assert.deepEqual(options.stdio, ['inherit', 'pipe', 'inherit'])
    return meter
  })
  delete require.cache[require.resolve('../tools/energy90.cjs')]
  const sampled = require('../tools/energy90.cjs').sample
  const reading = sampled(async () => {
    launches++
    assert.equal(clock, 400)
    return { mode: 'metal', start: 500, end: 2500, operations: 10 }
  })
  for (let i = 1; i <= 20; i++) {
    clock = i * 200
    meter.stdout.write(
      '*** Sampled system activity (local clock) (200.00ms elapsed) ***\nCPU Power: 2 W\nGPU Power: 100 mW\n'
    )
  }
  meter.stdout.end()
  meter.emit('close', 0)
  const out = await reading
  assert.equal(launches, 1)
  assert.ok(Math.abs(out.joulesPerResult - 0.42) < 1e-10)
})
