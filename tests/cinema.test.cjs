const test = require('node:test')
const assert = require('node:assert/strict')
const ports = require('../deck/ports.json')

test('Every scenario targets a real deck location and checks physical inputs', async () => {
  const { worlds, weatherInputs } = await import('../deck/cinema.mjs')
  for (const w of Object.values(worlds)) {
    assert.ok(w.site === 'city' || ports[w.site]?.strips?.length)
    assert.equal(weatherInputs(w).wind, w.wind)
  }
  for (const bad of [
    { wind: 16 },
    { from: -1 },
    { offset: NaN },
    { wind: '0' },
    { sky: 'unknown' },
  ]) {
    assert.throws(() => weatherInputs({ ...worlds.harbor, ...bad }))
  }
})

test('Replay clamps endpoints, wraps the dateline and interpolates without modifying telemetry', async () => {
  const { frameAt } = await import('../deck/cinema.mjs')
  const frames = Object.freeze([
    Object.freeze({ time: 0, alt: 120, lon: 179, heading: 359, bank: -170 }),
    Object.freeze({ time: 2, alt: 140, lon: -179, heading: 1, bank: 170 }),
    Object.freeze({ time: 3, alt: 141 }),
  ])
  assert.equal(frameAt(frames, -1), frames[0])
  assert.equal(frameAt(frames, 30), frames[2])
  assert.deepEqual(frameAt(frames, 1), { time: 1, alt: 130, lon: -180, heading: 0, bank: -180 })
  assert.equal(frameAt(frames, 2.5).alt, 140.5)
  assert.throws(() => frameAt([], 0))
})

test('Procedural flight models use metre scales and orbit is driven by simulation time', async () => {
  const { rig, airframe } = await import('../deck/cinema.mjs')
  for (const jet of [true, false]) {
    let left = -Infinity,
      right = Infinity
    for (const coords of airframe(jet).values()) {
      assert.equal(coords.length % 9, 0)
      assert.ok(coords.every(Number.isFinite))
      for (let j = 1; j < coords.length; j += 3) {
        left = Math.max(left, coords[j])
        right = Math.min(right, coords[j])
      }
    }
    assert.ok(Math.abs(left - right - (jet ? 60 : 11.14)) < 0.25)
    assert.ok(rig('follow', 0, jet).range > left - right)
    assert.equal(rig('orbit', 16, jet).yaw - rig('orbit', 0, jet).yaw, 360)
  }
})

test('Atmosphere adapter converts temperature and ramps the wind from east over five seconds', async () => {
  const { configure } = await import('../deck/flight.mjs')
  const properties = new Map()
  const sdk = {
    setDt() {},
    setPropertyValue: (k, v) => properties.set(k, v),
    getPropertyValue: (k) => properties.get(k) ?? 0,
    loadModel: () => true,
    doTrim() {},
    runIc: () => true,
    run: () => true,
  }
  const sim = configure(
    sdk,
    'c172p',
    {},
    { lat: 20, lon: 10, alt: 200, heading: 0, elevation: 0 },
    { wind: 8, from: 90, offset: -5 }
  )
  assert.equal(properties.get('atmosphere/delta-T'), -9)
  assert.equal(sim.sample().windE, 0)
  const control = { pitch: 0, roll: 0, yaw: 0, power: 0, flaps: 0 }
  for (let i = 0; i < 300; i++) sim.step(control)
  assert.ok(Math.abs(sim.sample().windE + 4) < 1e-9)
  for (let i = 0; i < 301; i++) sim.step(control)
  assert.ok(Math.abs(sim.sample().windE + 8) < 1e-9)
  assert.ok(Math.abs(sim.sample().windN) < 1e-9)
})
