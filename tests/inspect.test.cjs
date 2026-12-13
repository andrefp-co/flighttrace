'use strict'
const assert = require('node:assert/strict')
const Flight = require('../engine')
const Inspector = require('../inspect')
const Capture = require('../stream')

const input = new Capture()
for (const part of [
  'time_ms,bat',
  'tery_v,current_a\r\n0,16.1,4\n100,1',
  '6.2,4\n100,1,2\n99,2,1\nwrong\n200,16,4\n',
])
  input.push(part)
assert.equal(input.skipped, 3)
assert.equal(input.rows.length, 3)
assert.equal(Flight.csv(input.csv()).duration, 0.2)
assert.deepEqual(input.series(1).v, [16.1, 16.2, 16])
input.push('x'.repeat(2200))
input.push('300,16,4\n400,16,5\n')
assert.equal(input.skipped, 4)
assert.equal(input.rows.at(-1)[0], 400)
const json = new Capture()
json.push('{"x":4,"time_s":0}\n{"time_s":1,"x":7}\n{"x":null,"time_s":2}\n')
assert.deepEqual(json.series(0), { t: [0, 1], v: [4, 7] })
assert.equal(json.skipped, 1)
const bad = new Capture()
bad.push('time_s,=A1\nfoo,bar\n')
assert.equal(bad.header.length, 0)
const bounded = new Capture()
bounded.push('time_s,x\n')
bounded.rows = Array(50000).fill([0, 1])
assert.throws(() => bounded.push('1,1\n'), /full/)

const flat = { t: Array.from({ length: 200 }, (_, i) => i / 4), v: Array(200).fill(14), gap: 1.25 }
assert.equal(Inspector.scan(flat).total, 0)
const single = structuredClone(flat)
single.v[90] = 0
assert.equal(Inspector.scan(single).total, 0)
const learned = Inspector.learn(flat, 0, 10, 0.025)
const offset = { ...flat, v: flat.v.map((v) => v - 1) }
assert.equal(Inspector.scan(offset, { baseline: learned }).total, 1)
assert.equal(Inspector.scan(offset).total, 0)
assert.throws(() => Inspector.learn(flat, 0, 1), /12 populated/)
assert.throws(() => Inspector.scan(flat, { floor: -1 }), /Invalid/)
const gap = {
  ...flat,
  t: flat.t.map((t, i) => (i < 100 ? t : t + 20)),
  v: flat.v.map((v, i) => (i < 100 ? v : v + 1)),
}
assert.equal(Inspector.scan(gap).total, 0)

// Event-level one-to-one overlap on seeded synthetic voltage pulses.
// This is a smoke test, not an estimate of real flight performance.
let seed = 123
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
let tp = 0,
  fp = 0,
  fn = 0
for (let trial = 0; trial < 40; trial++) {
  const expected = [10, 30, 50].map((t) => [t + random(), t + 1.5 + random()])
  const s = { t: [], v: [], gap: 0.5 }
  for (let i = 0; i < 1400; i++) {
    const t = i / 20
    const drop = expected.some(([a, b]) => t >= a && t <= b)
    s.t.push(t)
    s.v.push(16 - t * 0.002 + (random() - 0.5) * 0.06 - (drop ? 0.65 : 0))
  }
  const results = Inspector.scan(s, { floor: 0.025 })
  for (const e of results.episodes) {
    const hit = expected.findIndex(([a, b]) => e.direction === 'low' && e.start <= b && e.end >= a)
    if (hit < 0) fp++
    else {
      tp++
      expected.splice(hit, 1)
    }
  }
  fn += expected.length
}
console.log({ tp, fp, fn })
assert.ok(tp >= 115 && fp <= 2)

// Exercise the UI controller's actual scan call with a minimal DOM adapter.
// A locally scoped capture handler previously shadowed the interval start.
const vm = require('node:vm')
const fs = require('node:fs')
const elements = new Map()
function $(key) {
  if (!elements.has(key)) elements.set(key, { replaceChildren() {} })
  return elements.get(key)
}
const context = {
  $,
  Capture,
  Inspector,
  start: 0,
  end: 45,
  data: { signals: { x: flat } },
  keys: ['x'],
  Option: class {},
  plotted: () => ['x'],
  modal() {},
  intervalLabel: () => '',
  fmt: String,
  stamp: String,
}
$('sensitivity').value = '5'
Object.defineProperty($('floor'), 'valueAsNumber', {
  get() {
    return Number(this.value)
  },
})
vm.runInNewContext(fs.readFileSync(require.resolve('../lab.js'), 'utf8'), context)
$('inspect').onclick()
assert.match($('result').textContent, /bins evaluated/)
assert.equal($('evidence').disabled, false)
$('learn').onclick()
assert.match($('model').textContent, /Fixed reference/)
