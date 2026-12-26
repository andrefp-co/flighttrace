'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const api = require('../continuum-fleet.js')
const d = { massKg: 1, areaM2: 1, spanM: 2, speedMps: 10 }
test('exact equality is accepted and the next smaller decimal limit fails', () => {
  const q = { addedPct: 0, density: 1, limit: 0.196133 }
  for (const [l, decision] of [
    [0.196133, 'within'],
    [0.19613299999999997, 'exceeds'],
  ]) {
    const z = { ...q, limit: l }
    const p = api.run(d, z)
    assert.equal(p.result.decision, decision)
    assert.equal(api.verify(d, z, p).status, 'pass')
    assert.ok(p.result.peakCL[0] <= 0.196133 && 0.196133 <= p.result.peakCL[1])
  }
})
test('independently supplied model, assumptions and both bounds are required', () => {
  const p = api.run(d)
  assert.equal(api.verify(d, {}, JSON.parse(JSON.stringify(p))).status, 'pass')
  assert.equal(api.verify({ ...d, massKg: 1.001 }, {}, p).status, 'hold')
  assert.equal(api.verify(d, { loadFactor: 1.2 }, p).status, 'hold')
  for (const bad of [
    { peakCL: [0, 1] },
    { peakCL: [0, 0] },
    { minSpeedMps: [0, 0] },
    { decision: 'exceeds' },
    { unrecognized: false },
  ]) {
    assert.equal(api.verify(d, {}, { ...p, result: { ...p.result, ...bad } }).status, 'hold')
  }
  assert.throws(() => api.run(d, { density: 0 }))
  assert.throws(() => api.run(d, { mach: 0.1 }))
})
test('synthetic exact-rational box encloses sampled demands', () => {
  for (const addedPct of [0, 4.1, 21.2, 100])
    for (const density of [0.2, 1, 1.225])
      for (const speedMps of [4, 14, 120])
        for (const loadFactor of [1, 1.5]) {
          const opts = { addedPct, density, speedMps, loadFactor, limit: 1.25 }
          const p = api.run(d, opts)
          assert.equal(api.verify(d, opts, p).status, 'pass')
          const [lo, hi] = p.result.peakCL,
            [vl, vu] = p.result.minSpeedMps
          const worstMass = 1 + addedPct / 100
          const speed = Math.sqrt((2 * 9.80665 * loadFactor * worstMass) / density / 1.25)
          const reference = (9.80665 * loadFactor * worstMass) / (0.5 * density * speedMps ** 2)
          assert.ok(vl <= speed && speed <= vu && lo <= reference && reference <= hi)
          for (let i = 0; i <= 20; i++) {
            const ratio = i / 20
            const demand =
              (9.80665 * (1 + ratio * (loadFactor - 1)) * (1 + (addedPct * ratio) / 100)) /
              (0.5 * (density + (1 - ratio) * (1.225 - density)) * (speedMps * (2 - ratio)) ** 2)
            assert.ok(demand <= hi)
          }
        }
})
