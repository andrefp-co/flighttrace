'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const Forest = require('../forest')
const Review = require('../analysis')
const Atlas = require('../atlas')
const Flight = require('../engine')
const sample = vm.runInNewContext(fs.readFileSync('data/fixture.js', 'utf8') + ';px4Sample')
const names = ['Local height · m', 'Ground speed · m/s', 'Battery · V']
const result = Forest.rank(sample.signals, names, 0, sample.duration)
assert.deepEqual(result, Forest.rank(sample.signals, names, 0, sample.duration))
assert.ok(result.accepted < result.attempted)
assert.ok(result.scored.every((p) => p.times.every((t) => Math.abs(t - p.time) <= 0.125)))
assert.ok(result.scored.every((p) => p.score > 0 && p.score <= 1))
assert.deepEqual(Atlas.project(0, 0), [0.5, 0.5])
const geo = Flight.csv('time_s,lat,lon\n0,0,179.999\n1,0,-179.999')
assert.equal(geo.geoPath.length, 2)
assert.ok(Math.abs(geo.path[1].e - 222.39) < 0.01)
const known = Review.measure({ t: [0, 1, 2], v: [3, 4, 5], gap: 5 }, 0, 2)
assert.equal(known.rateHz, 1)
assert.equal(known.rms, Math.sqrt(50 / 3))
assert.equal(known.sigma, Math.sqrt(2 / 3))
const t = Array.from({ length: 240 }, (_, i) => i * 0.25)
const series = (v) => ({ t, v, gap: 1.25 })
const flat = series(t.map(() => 1))
assert.equal(Forest.rank({ a: flat, b: flat }, ['a', 'b'], 0, 60).picks.length, 0)
assert.throws(() => Forest.rank({ a: flat, b: flat }, ['a', 'b'], 0, 4), /aligned/)
for (const amplitude of [0, 0.05, 0.1, 0.2, 0.4, 0.6]) {
  let hits = 0,
    pairs = 0,
    simple = 0
  // Inject an artificial level shift into a copy of an unmodified PX4 channel.
  // Index by flight time. The labels apply only to the added offsets.
  for (const onset of [11, 14, 17, 20, 23, 26, 29]) {
    const orig = sample.signals[names[2]]
    const changed = {
      ...orig,
      v: orig.v.map((v, i) => v - (orig.t[i] >= onset && orig.t[i] < onset + 1 ? amplitude : 0)),
    }
    const test = Forest.rank({ ...sample.signals, [names[2]]: changed }, names, 0, sample.duration)
    if (test.picks.slice(0, 3).some((p) => p.times[2] >= onset && p.times[2] < onset + 1)) hits++
    const low = []
    for (const p of [...test.scored].sort((a, b) => a.values[2] - b.values[2])) {
      if (low.every((r) => Math.abs(p.time - r.time) >= 2)) low.push(p)
      if (low.length === 3) break
    }
    assert.deepEqual(test.lows.slice(0, 3), low)
    if (low.some((p) => p.times[2] >= onset && p.times[2] < onset + 1)) simple++
    pairs++
  }
  console.log({ amplitude, hits, simple, pairs })
}
console.log({ frames: result.accepted, attempted: result.attempted, top: result.picks[0] })
for (const key of names) {
  const s = sample.signals[key]
  console.log(key, Review.measure(s, 0, sample.duration))
}
