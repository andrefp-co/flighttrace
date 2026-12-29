'use strict'
const { test } = require('node:test'),
  assert = require('node:assert/strict')
const M = require('../r14-mesh'),
  P = require('../r14-properties'),
  X = require('../xr87'),
  L = require('../linked'),
  R = require('../revision87'),
  B = require('../continuum-structure')
test('90 reuses factorized operators across loads and certifies every witness on the actual XR', async () => {
  const src = await M.load()
  const d = { name: 'XR-AHE-1', edits: M.repairedEdits(src), equipment: P.defaults() }
  const p = M.build(src, d.edits)
  let verified = 0
  const engine = X.create({
    B: {
      ...B,
      certify: (...args) => {
        verified++
        return B.certify(...args)
      },
    },
  })
  const check = (design) => {
    const result = engine.run(p, design)
    assert.equal(result.data.model.parts.length, 96)
    const direct = X.create().run(M.build(src, design.edits), design, { full: true })
    assert.equal(R.compare(result.data, direct.data).numbers, 11320)
    assert.deepEqual(Object.keys(result.route.steps).sort(), Object.keys(result.data).sort())
    assert.equal(result.route.steps.beamCheck, 'verify')
    return result
  }
  const a = check(d)
  assert.equal(a.route.steps.beam, 'calculate')
  const changed = structuredClone(d)
  changed.equipment[2].massG += 20
  a.data.beam.rows[0][0][0] = 100
  a.data.cruise.ok = false
  const load = check(changed)
  assert.equal(load.route.steps.beam, 'reconstruct')
  assert.equal(load.route.factors, 2)
  const undo = check(d)
  assert.equal(undo.route.steps.beam, 'reuse')
  assert.equal(undo.route.steps.cruise, 'reuse')
  assert.equal(undo.route.steps.lift, 'reuse')
  const energy = check({ ...d, powerPack: { ...L.defaults(), wh: 121 } })
  assert.equal(energy.route.steps.cruise, 'calculate')
  assert.equal(energy.route.linked.mass, 'reuse')
  assert.equal(verified, 4)
  engine.reset()
  assert.equal(check(d).route.steps.beam, 'calculate')
  const fail = X.create({
    B: {
      ...B,
      solver: () => ({
        solve(model) {
          const witness = B.produce(model)
          witness.rows[1][5][0] += 1
          return { witness, hits: 2 }
        },
        reset() {},
      }),
    },
  })
  assert.throws(() => fail.run(p, d), /residual/i)
})
