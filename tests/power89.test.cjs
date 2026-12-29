'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { create } = require('../power89.js')
const probe = require('../api/thermal89.cjs')

test('Automatic starts at 20 fps for Mac or constrained clients, preserving manual controls', () => {
  const mac = create({ mac: true }),
    desktop = create()
  assert.equal(mac.fps(), 20)
  assert.equal(create({ small: true }).fps(), 20)
  assert.equal(desktop.fps(), 30)
  assert.equal(mac.fps('unknown'), 20)
  for (const preset of ['20', '30', '60']) assert.equal(mac.fps(preset), Number(preset))
  assert.ok(mac.cadPixels(true) < desktop.cadPixels(true))
  assert.ok(mac.cadPixels(false) < desktop.cadPixels(false))
  assert.equal(mac.status().level, 'unknown')
})
test('Adaptive pressure uses sustained windows and relaxes slowly', () => {
  const p = create()
  let t = 0
  const seconds = (n, delta, cpu) => {
    for (let i = 0; i < (n * 1000) / delta; i++) p.frame((t += delta), delta, cpu)
  }
  p.frame((t += 500), 500, 300)
  seconds(1, 20, 1)
  assert.equal(p.fps(), 30)
  p.idle()
  seconds(2, 50, 1)
  assert.equal(p.fps(), 20)
  seconds(2, 20, 8)
  assert.equal(p.fps(), 15)
  seconds(4, 50, 1)
  assert.equal(p.fps(), 12)
  assert.equal(p.fps('60'), 60)
  seconds(9, 20, 1)
  assert.equal(p.fps(), 12)
  seconds(1, 20, 1)
  assert.equal(p.fps(), 15)
  seconds(20, 20, 1)
  assert.equal(p.fps(), 30)
})
test('Low Power Mode caps manual selection and fair pressure reduces cadence', () => {
  const p = create()
  p.observe({ level: 'nominal', lowPower: true }, 0)
  assert.equal(p.fps('60'), 20)
  p.observe({ level: 'fair', lowPower: false }, 5000)
  assert.equal(p.fps('60'), 15)
  assert.equal(p.cadPixels(true), 240000)
  p.observe({ level: 'nominal', lowPower: false }, 10000)
  assert.equal(p.fps('60'), 60)
})
test('Thermal hold survives unavailable readings, clock gaps and pressure relapse', () => {
  for (const level of ['serious', 'critical']) {
    const p = create({ mac: true })
    p.observe({ level }, 0)
    assert.ok(p.blocked())
    assert.equal(p.fps('60'), 0)
    const normal = (t) => p.observe({ level: 'nominal' }, t)
    normal(5100)
    normal(18000)
    assert.ok(p.blocked())
    p.observe(null, 23000)
    normal(28000)
    p.observe({ level: 'fair' }, 33000)
    normal(38000)
    normal(43000)
    assert.ok(p.blocked())
    normal(48000)
    assert.equal(p.blocked(), false)
    assert.equal(p.fps(), 12)
  }
})
test('macOS probe accepts only known categories and booleans', () => {
  for (const [n, level] of ['nominal', 'fair', 'serious', 'critical'].entries())
    assert.deepEqual(probe.decode(JSON.stringify([n, true])), { level, lowPower: true })
  for (const bad of [
    '',
    'false',
    '[0,1]',
    '[4,true]',
    '[-1,true]',
    '["2",true]',
    '[null,true]',
    '[1,true,0]',
  ])
    assert.equal(probe.decode(bad).level, 'unknown')
})
test('macOS probe is bounded, coalesced and rate-limited', async () => {
  let stamp = 0,
    calls = 0,
    done
  const run = (cmd, args, options, cb) => {
    calls++
    assert.equal(cmd, '/usr/bin/osascript')
    assert.deepEqual(args.slice(0, 3), ['-l', 'JavaScript', '-e'])
    assert.match(args[3], /NSProcessInfo/)
    assert.equal(options.timeout, 1200)
    assert.equal(options.shell, false)
    assert.equal(options.killSignal, 'SIGKILL')
    assert.equal(options.maxBuffer, 1024)
    done = cb
  }
  const p = probe.create({ platform: 'darwin', disabled: false, run, clock: () => stamp })
  const first = p.read()
  assert.equal(first, p.read())
  assert.equal(calls, 1)
  done(null, '[2,false]\n')
  assert.equal((await first).level, 'serious')
  stamp = 3999
  assert.equal((await p.read()).level, 'serious')
  assert.equal(calls, 1)
  stamp = 4000
  const failure = p.read()
  assert.equal(calls, 2)
  done(new Error('timeout'))
  assert.equal((await failure).level, 'unknown')
})
test('Unsupported and disabled hosts launch no subprocess', async () => {
  let calls = 0
  for (const [platform, disabled] of [
    ['linux', false],
    ['darwin', true],
  ]) {
    const p = probe.create({
      platform,
      disabled,
      run() {
        calls++
        throw Error()
      },
    })
    assert.equal((await p.read()).level, 'unknown')
  }
  assert.equal(calls, 0)
})
