'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { exact } = require('../tools/flight-replay87.cjs')

test('87 flight comparisons inspect nested values without rounding or JSON normalization', () => {
  const state = { quat: [1, 0, -0, 0], speed: 18, pack: { busV: 22.2 }, stop: '', touchdown: null }
  assert.equal(exact(state, structuredClone(state), 'flight'), 6)
  for (const edit of [
    (x) => {
      x.pack.busV += 4e-15
    },
    (x) => {
      x.quat[2] = 0
    },
    (x) => {
      x.stop = 'Ground contact'
    },
    (x) => {
      delete x.touchdown
    },
    (x) => {
      x.aux = undefined
    },
    (x) => {
      x.quat.pop()
    },
    (x) => {
      x.speed = NaN
    },
  ]) {
    const y = structuredClone(state)
    edit(y)
    assert.throws(() => exact(state, y, 'flight'))
  }
  assert.throws(() => exact({ v: NaN }, { v: NaN }, 'flight'), /non-finite/)
  assert.throws(() => exact({ v: Infinity }, { v: Infinity }, 'flight'), /non-finite/)
})

test('87 powered RK4 agrees at every allowed timestep, including depleted energy, low current and external wind', () => {
  const D = require('../r14-dynamics')
  const L = require('../linked')
  const model = {
    massKg: 2.5,
    cgMm: [300, 0, 0],
    areaM2: 0.75,
    spanM: 1.5,
    chordM: 0.5,
    acMm: 325,
    wingStations: Array.from({ length: 13 }, (_, i) => ({
      xLeadMm: 200,
      xTrailMm: 700,
      yMm: i * 125 - 750,
    })),
    inertia: [
      [0.13, 0.003, -0.002],
      [0.003, 0.07, 0.001],
      [-0.002, 0.001, 0.16],
    ],
    thrustMm: [530, 0, 0],
    motorPresent: true,
    elevons: [-1, 1].map((side) => ({ areaM2: 0.035, centerMm: [640, 560 * side, 0] })),
    fins: [-1, 1].map((side) => ({ areaM2: 0.025, centerMm: [680, 70 * side, 100] })),
  }
  const saved = globalThis.SWORT_CONTINUUM
  const present = Object.hasOwn(globalThis, 'SWORT_CONTINUUM')
  try {
    for (const [dt, patch, expected, windAt] of [
      [0.01, { wh: 1, reserve: 95 }, 'Reserve'],
      [0.005, { amps: 2 }, 'Current limit'],
      [0.0025, { ambient: 65, limit: 60 }, 'Thermal cutoff'],
      [0.01, {}, 'Estimated', (t) => [0, 0.2 * Math.sin(t), 0]],
    ]) {
      const config = { powerPack: { ...L.defaults(), ...patch }, batteryMassG: 720, dt, windAt }
      globalThis.SWORT_CONTINUUM = { enabled: false }
      const slow = D.create(model, config)
      globalThis.SWORT_CONTINUUM = { enabled: true }
      const fast = D.create(model, config)
      const initial = fast.state.pack
      const original = structuredClone(initial)
      for (let k = 0; k < 2 / dt; k++) {
        const controls = { roll: k < 8 ? 0.01 : 0 }
        const a = slow.step(controls),
          b = fast.step(controls)
        assert.deepStrictEqual(a, b)
        assert.notEqual(initial, b.pack)
      }
      assert.equal(fast.state.pack.status, expected)
      assert.deepEqual(initial, original)
    }
  } finally {
    if (present) globalThis.SWORT_CONTINUUM = saved
    else delete globalThis.SWORT_CONTINUUM
  }
})
