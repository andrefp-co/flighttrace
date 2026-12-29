'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const A = require('../assembly')
const H = require('../hardware')
const C = require('../components')

test('XR density catalog updates solid and skin masses without a fallback density', () => {
  const shape = H.solid('Block', 100, 50, 10)
  const p = { ...A.make(7), uid: 'test', name: 'Panel', shape }
  assert.equal(Object.keys(C.densities).length, 145)
  assert.equal(C.mass(p, 'Standard:Default'), null)
  assert.equal(C.mass(p, '__proto__'), null)
  assert.equal(C.densities['LW-PLA · XR 500'], 500)
  assert.equal(C.densities['EPP · XR 60'], 60)
  for (const [name, density] of Object.entries(C.densities)) {
    const volume = C.plyMm[name] ? 0.013 * C.plyMm[name] * 0.001 : 0.00005
    const mass = C.mass(p, name)
    assert.ok(Math.abs(mass - density * volume) < 1e-10, name)
  }
})
