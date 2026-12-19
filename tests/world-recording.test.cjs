'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const Flight = require('../engine')
const Aero = require('../dynamics')
const Atmosphere = require('../atmosphere')
const Envelope = require('../envelope')

// Exercise the real recorder, controller and CSV serializer without a GPU.
// Inject only a clock entry point and instrument reads into the private closure.
function simulation(vehicle = 1, inputs = {}) {
  const elements = new Map()
  function $(id) {
    if (!elements.has(id))
      elements.set(id, {
        value: 0,
        get valueAsNumber() {
          return +this.value
        },
        min: -1e6,
        max: 1e6,
        add() {},
        selectedOptions: [{ text: 'Fixture' }],
      })
    return elements.get(id)
  }
  for (const [id, value] of Object.entries({ wAlt: 11000, wSpeed: 248, wHead: 310, ...inputs }))
    $(id).value = value
  const transfers = []
  const context = {
    $,
    window: {
      addEventListener() {},
      FlightRecording: {
        async storeCSV(csv, name) {
          transfers.push({ csv, name })
          return 'abc'
        },
      },
    },
    location: {
      assign(url) {
        transfers.push(url)
      },
    },
    document: { querySelectorAll: () => [] },
    add: () => ({}),
    matchMedia: () => ({}),
    ResizeObserver: class {
      observe() {}
    },
    Option: class {},
    Fleet: require('../fleet'),
    Trainer: require('../trainer'),
    Earth: { ground: () => 0, ready: () => true },
    Atmosphere,
    Envelope,
    Aero,
    rad: Aero.rad,
    clamp: Aero.clamp,
    Math,
    performance: { now: () => 0 },
    vehicle,
  }
  const code = fs.readFileSync(require.resolve('../world.js'), 'utf8')
  vm.runInNewContext(
    code.replace(
      /\}\)\(\)\s*$/,
      `
    geometry = {vehicle}
    reset()
    flying=true
    globalThis.run={
      get state(){return state},
      get frames(){return frames},
      get flying(){return flying},
      advance(dt,scale){controls(dt);fly(dt*scale)},
      // Fill only the prefix for the capacity test, avoiding 5.5 h of integration.
      nearFull(){frames.length=capacity-1;frames[capacity-2]=frames[0]},
      replayLast(){reading=frames.length-1;return displayedState()},
      exportRun
    }
  })()`
    ),
    context
  )
  return { run: context.run, $, transfers }
}

test('World uses the same simulation clock for bank, dynamics and samples at every rate', () => {
  for (const vehicle of [1, 3, 4, -1]) {
    const csv = (fps, scale) => {
      const { run, $ } = simulation(vehicle, {
        wAlt: vehicle === 1 ? 11000 : 3600,
        wSpeed: vehicle === 3 ? 55 : vehicle === 4 ? 38 : 248,
      })
      $('wBank').value = 30
      for (let i = 0; i < (20 * fps) / scale; i++) run.advance(1 / fps, scale)
      assert.equal(run.state.time, 20)
      assert.equal(run.frames.length, 101)
      return run.exportRun()
    }
    const reference = csv(60, 1)
    for (const scale of [5, 25, 100]) assert.equal(csv(30, scale), reference)
  }
})

test('World records a terminal failure with its warning and cumulative damage in CSV and scrub', () => {
  const { run } = simulation(1, { wAlt: 1500, wSpeed: 320 })
  run.advance(0.1, 100)
  assert.equal(run.flying, false)
  const pose = run.replayLast()
  assert.equal(pose.damage, 1)
  assert.equal(pose.failure, 'Overspeed failure')
  assert.equal(pose.stop, pose.failure)
  const log = Flight.csv(run.exportRun())
  assert.equal(log.duration, pose.time)
  assert.equal(log.events.at(-1).label, pose.failure)
  assert.equal(log.signals['CSV · stopped'].v.at(-1), 1)
  assert.equal(log.signals['CSV · failed'].v.at(-1), 1)
  assert.ok(log.events.some((e) => e.label === 'OVERSPEED'))
  assert.deepEqual(log.notes, [])
})

test('World clamps the atmosphere boundary and records a reason instead of throwing', () => {
  for (const vehicle of [0, 1, 2, 4, 5, 6]) {
    const { run } = simulation(vehicle, { wAlt: 18000, wSpeed: 3500, wPath: -30 })
    run.advance(0.02, 1)
    assert.ok(run.state.speed <= 3500)
    assert.doesNotThrow(() => Atmosphere.at(run.state.alt, run.state.speed))
    if (vehicle !== 4) {
      assert.equal(run.flying, false)
      assert.equal(run.replayLast().stop, 'Atmosphere speed limit')
    }
  }
  const { run } = simulation(6, { wAlt: 85998, wSpeed: 1200, wPath: 70 })
  run.advance(0.02, 1)
  assert.equal(run.state.alt, 85999)
  assert.equal(run.replayLast().stop, 'Atmosphere ceiling')
})

test('World stops at the recording limit and preserves the first frame', () => {
  const { run, $ } = simulation()
  const start = run.frames[0]
  run.nearFull()
  run.advance(0.1, 100)
  assert.equal(run.flying, false)
  assert.equal(run.frames[0], start)
  assert.equal(run.frames.length, 100000)
  assert.equal(run.replayLast().stop, 'Recorder full')
  assert.match($('worldNotice').textContent, /all samples retained/)
})

test('World falls back to durable transfer when session storage is unavailable', async () => {
  const { run, $, transfers } = simulation()
  run.advance(0.2, 1)
  $('worldLab').open = true
  await $('worldLogs').onclick()
  assert.equal(transfers[0].csv, run.exportRun())
  assert.equal(transfers[1], 'analyzer.html#recording=abc')
})

test('The unpowered glider never gains still-air mechanical energy from a target change', () => {
  const { run, $ } = simulation(4, { wSpeed: 38, wAlt: 3600 })
  $('wSpeed').value = 60
  const energy = () => 9.80665 * run.state.alt + run.state.speed ** 2 / 2
  for (const path of [0, -20, 15, 0]) {
    $('wPath').value = path
    for (let i = 0; i < 100; i++) {
      const before = energy()
      run.advance(0.02, 1)
      assert.ok(energy() <= before + 1e-8)
    }
  }
})
