'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const A = require('../power-review.js')
const F = require('../flight-power.js')
test('constant mass energy sweeps reuse one speed solve with the same results', () => {
  const cache = A.create()
  for (const stress of [false, true])
    for (let i = 0; i < 200; i++) {
      const x = { ...A.sample, usableWh: 30 + 0.8 * i }
      const r = cache.solve(x, stress),
        fresh = F.robust(x, A.weather(x, stress))
      assert.deepEqual(r.range, fresh.range)
      assert.deepEqual(r.endurance, fresh.endurance)
      assert.equal(r.stallMps, fresh.stallMps)
      assert.deepEqual(
        r.curve,
        fresh.curve.map(({ speedMps, whPerKm }) => ({ speedMps, whPerKm }))
      )
    }
  assert.deepEqual(cache.stats(), { solves: 2, hits: 398, scaled: 398 })
})
test('all physics inputs except capacity invalidate the speed solution and failures clear the result', () => {
  const c = A.create(),
    base = c.solve(A.sample)
  assert(Object.isFrozen(base.range))
  let solves = 1
  for (const k in A.sample) {
    if (k === 'usableWh') continue
    const x = { ...A.sample, [k]: A.sample[k] + 0.01 }
    c.solve(x)
    assert.equal(c.stats().solves, ++solves)
  }
  assert.equal(c.solve({ ...A.sample, availableW: 1 }).ok, false)
  for (const z of [NaN, null, undefined, 0, -1, Infinity, 1e11])
    assert.equal(c.solve({ ...A.sample, usableWh: z }).ok, false)
  assert.deepEqual(c.solve(A.sample), base)
  assert.throws(() => {
    base.range.speedMps = 99
  })
})
test('local power review binds every input and weather assumption and recomputes the outputs', () => {
  const r = A.record(A.sample, true)
  const s = JSON.stringify(r)
  assert(A.review(A.sample, true, s))
  for (const k in A.sample)
    assert.throws(() => A.review({ ...A.sample, [k]: A.sample[k] + 0.01 }, true, s))
  assert.throws(() => A.review(A.sample, false, s))
  for (const edit of [
    (x) => x.result.range.powerW++,
    (x) => x.weather.altitudeM[1]++,
    (x) => delete x.result.endurance,
    (x) => (x.v = 1),
    (x) => (x.result.range.note = 'fake'),
  ]) {
    const m = JSON.parse(s)
    edit(m)
    assert.throws(() => A.review(A.sample, true, JSON.stringify(m)))
  }
  assert.throws(() => A.review(A.sample, true, ' '.repeat(8193)))
})
test('the pilot exercise brackets its 60 km target', () => {
  const a = A.create()
  assert(a.solve(A.sample).range.rangeKm >= 60)
  assert(a.solve({ ...A.sample, headwindMps: 5 }).range.rangeKm < 60)
  assert(a.solve(A.sample, true).range.rangeKm < 60)
})
