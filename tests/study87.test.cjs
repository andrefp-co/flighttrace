'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
globalThis.FTSection87 = require('../section87')
require('../release87/study87')
const study = globalThis.FTStudy87

async function session(wing) {
  globalThis.R14Mesh = {
    load: async () => Array.from({ length: 96 }, (_, id) => ({ id })),
    parse: JSON.parse,
    build: (src) => src.slice(),
    apply: (p) => p,
  }
  globalThis.R14Properties = {
    compute: (_parts, _equipment, design) => design.model,
    denseStations: () => Array(81).fill(0),
  }
  globalThis.R14Dynamics = {
    properties: (m) => study.kernel('lattice', wing, [m, m.resolution]),
  }
  globalThis.XRLink = { plan: () => ({ calculate: () => ({ report: {} }) }) }
  const api = await study.create()
  return (model, edits = {}) => api.run(JSON.stringify({ edits, model }))
}

test('Wing trace follows branch changes, nested values and resolution', async () => {
  const run = await session((m, n) => ({ lift: n * (m.flap ? m.flap.x : m.area[0]) }))
  const model = { resolution: 2, area: [3], mass: 10 }
  const first = run(model)
  first.data.flight.lift = -1
  const second = run({ ...model, mass: 11 })
  assert.equal(second.hits.lattice, 1)
  assert.equal(second.data.flight.lift, 6)
  model.area[0] = 4
  assert.equal(run(model).data.flight.lift, 8)
  model.flap = { x: 5 }
  assert.equal(run(model).data.flight.lift, 10)
  model.area[0] = 6
  assert.equal(run(model).hits.lattice, 1)
  model.resolution = 3
  assert.equal(run(model).data.flight.lift, 15)
  const joined = run(model, { 1: { joint: true } })
  assert.equal(joined.hits.lattice, 0)
  assert.equal(joined.rebuilt, 96)
  assert.equal(run(model).rebuilt, 96)
})

test('Wing trace detects missing inputs, rejects enumeration and clears on error', async () => {
  const run = await session((m) => {
    if (m.fail) throw Error('held')
    if (m.count) return Object.keys(m).length
    return 'offset' in m ? m.offset : 1
  })
  assert.equal(run({}).data.flight, 1)
  assert.equal(run({ offset: null }).data.flight, null)
  assert.equal(run({ offset: null }).hits.lattice, 1)
  assert.throws(() => run({ fail: true }), /held/)
  assert.equal(run({ offset: null }).hits.lattice, 0)
  assert.equal(run({ count: true }).data.flight, 1)
  assert.equal(run({ count: true }).hits.lattice, 0)
})

test('Wing trace observes the CG axes consumed by the active model', async () => {
  const run = await session((m) => m.cgMm[m.axis])
  const m = { axis: 0, cgMm: [1, 2, 3] }
  assert.equal(run(m).data.flight, 1)
  m.cgMm[2]++
  assert.equal(run(m).hits.lattice, 1)
  m.axis = 2
  assert.equal(run(m).data.flight, 4)
  m.cgMm[2]++
  assert.equal(run(m).data.flight, 5)
})

test('Wing load vectors share one elimination and reject unsafe pivots', async () => {
  const run = await session((m) => {
    const solve = (a, b) => study.kernel('solve', () => 'fallback', [a, b])
    const singular = [
      [1, 2],
      [2, 4],
    ]
    return {
      first: solve(m.a, [6, 5]),
      second: solve(m.a, [4, 9]),
      third: solve(m.a, [0, 1]),
      held: solve(singular, [3, 6]),
    }
  })
  const swap = [
    [0, 2],
    [1, 1],
  ]
  const identity = [
    [1, 0],
    [0, 1],
  ]
  const result = run({ a: swap })
  assert.equal(result.hits.solve, 2)
  assert.deepEqual(result.data.flight.first, [2, 3])
  assert.deepEqual(result.data.flight.second, [7, 2])
  assert.deepEqual(result.data.flight.third, [1, 0])
  assert.equal(result.data.flight.held, 'fallback')
  assert.deepEqual(run({ a: identity }).data.flight.first, [6, 5])
})
