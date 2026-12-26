'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const T = require('../lift-path.js')
const wing = { massKg: 1, areaM2: 1 }
test('detect an interior violation with acceptable endpoint demand', () => {
  const x = {
    limit: 0.20201699,
    density: [1, 1],
    speedMps: [10, 10],
    massRatio: [1, 0.64],
    loadFactor: [1, 1.6],
  }
  const z = T.classify(wing, x)
  assert.deepEqual(
    z.regions.map((r) => r.state),
    ['within', 'unresolved', 'exceeds', 'unresolved', 'within']
  )
  assert.equal(T.verify(wing, x, z).status, 'pass')
  z.regions[2].state = 'within'
  assert.equal(T.verify(wing, x, z).status, 'hold')
})
test('boundary equality, gaps and unknown paths', () => {
  const x = {
    limit: 0.196133,
    density: [1, 1],
    speedMps: [10, 10],
    massRatio: [1, 1],
    loadFactor: [1, 1],
  }
  const z = T.classify(wing, x)
  assert.equal(z.regions[0].state, 'within')
  assert.equal(T.verify(wing, x, z).status, 'pass')
  assert.equal(T.verify(wing, { ...x, limit: 0.19 }, z).status, 'hold')
  assert.equal(T.verify(wing, x, { ...z, regions: [] }).status, 'hold')
  assert.throws(() => T.classify(wing, { ...x, unknown: true }))
})
test('100 deterministic correlated transitions with 25,700 sampled reference decisions', () => {
  for (let j = 0; j < 100; j++) {
    const x = {
      limit: 0.2 + 0.04 * (j % 5),
      density: [1 + 0.001 * j, 0.8],
      speedMps: [8 + j / 20, 7 + (j % 7)],
      massRatio: [1, 0.9],
      loadFactor: [1, 1.3],
    }
    const z = T.classify(wing, x)
    assert.equal(T.verify(wing, x, z).status, 'pass')
    for (let i = 0; i <= 256; i++) {
      const t = i / 256,
        y = (k) => x[k][0] * (1 - t) + x[k][1] * t
      const val =
        19.6133 * y('massRatio') * y('loadFactor') - y('density') * y('speedMps') ** 2 * x.limit
      const region = z.regions.find((p) => p.lo <= t && p.hi >= t)
      if (region.state === 'unresolved' || Math.abs(val) < 1e-12) continue
      assert.equal(region.state, val > 0 ? 'exceeds' : 'within')
    }
  }
})
