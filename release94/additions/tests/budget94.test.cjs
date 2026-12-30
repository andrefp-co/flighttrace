'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { create } = require('../budget94')
const legacy = require('../power89')
const fresh = () => legacy.create()
test('94 no sensor fallback keeps manual display rates, thermal holds and static resolution', () => {
  const base = fresh()
  const unavailable = () => {
    throw Error('unsupported')
  }
  const p = create(base, {
    battery: unavailable,
    inputPending: unavailable,
    dataSaver: unavailable,
  })
  for (const key of ['auto', '20', '30', '60']) {
    assert.equal(p.fps(key), base.fps(key))
    assert.deepEqual(p.status(key), base.status(key))
  }
  assert.equal(p.restMs(), 5)
  for (const level of ['fair', 'serious', 'critical']) {
    base.observe({ level }, 0)
    assert.equal(p.fps(), level === 'fair' ? 15 : 0)
    assert.equal(p.fps('60'), p.fps())
    assert.equal(p.cadPixels(false), base.cadPixels(false))
  }
  assert.equal(p.blocked(), true)
  assert.equal(p.paintGate()(0, true), false)
  p.idle()
  assert.equal(p.blocked(), true)
})
test('94 battery and queue hints are reversible and do not change resting pixels', () => {
  const base = fresh(),
    battery = { charging: false, level: 0.21 }
  let pending = false,
    saveData = false
  const p = create(base, {
    battery: () => battery,
    inputPending: () => pending,
    dataSaver: () => saveData,
  })
  assert.equal(p.status().fps, 20)
  assert.equal(p.restMs(), 18)
  battery.level = 0.2
  assert.equal(p.status().fps, 12)
  assert.equal(p.restMs(), 32)
  assert.equal(p.fps('60'), 60)
  assert.equal(p.cadPixels(false), base.cadPixels(false))
  battery.charging = true
  assert.equal(p.fps(), 30)
  pending = true
  assert.equal(p.restMs(), 25)
  pending = false
  saveData = true
  assert.equal(p.status().reason, 'Data saver')
  saveData = false
  assert.equal(p.status().fps, 30)
  assert.equal(create(legacy.create({ mac: true, economy: true })).fps(), 15)
})
test('94 consecutive loaded windows reduce paint frequency, with slower recovery', () => {
  const p = create(fresh())
  let t = 0
  const seconds = (n, cpu) => {
    for (let i = 0; i < n * 50; i++) p.frame((t += 20), 20, cpu)
  }
  seconds(1, 6)
  assert.equal(p.fps(), 30)
  seconds(1, 6)
  assert.equal(p.fps(), 12)
  seconds(3, 1)
  assert.equal(p.fps(), 12)
  seconds(3, 1)
  assert.equal(p.fps(), 30)
  p.frame((t += 5000), 5000, 4950)
  assert.equal(p.fps(), 30)
})
test('94 each CAD viewport merges moving draws, allows immediate final frames and has no catch-up burst', () => {
  for (const hz of [60, 120, 144]) {
    const p = create(fresh()),
      gate = p.paintGate()
    let paints = 0
    for (let i = 0; i < hz * 10; i++) if (gate((i * 1000) / hz, true)) paints++
    assert.ok(paints >= 299 && paints <= 301)
    assert.equal(gate(10000, false), true)
    assert.equal(gate(10000, true), true)
    assert.equal(gate(10001, true), false)
    assert.equal(gate(10001, false), true)
    assert.equal(gate(20000, true), true)
    assert.equal(gate(20001, true), false)
    assert.equal(p.paintGate()(20001, true), true)
  }
})
test('94 browser wrapper accepts rejected battery permission and refreshes existing power state', async () => {
  const vm = require('node:vm')
  const code = require('node:fs').readFileSync(require.resolve('../budget94.js'), 'utf8')
  const env = {
    FTPower89: { ...fresh(), refresh: async () => {} },
    navigator: {
      getBattery: async () => {
        throw Error('restricted')
      },
    },
  }
  vm.runInNewContext(code, env)
  assert.equal((await env.FTPower89.refresh()).fps, 30)
  const installed = env.FTBudget94
  vm.runInNewContext(code, env)
  assert.ok(installed && env.FTBudget94 === installed && env.FTPower89 === installed)
})
