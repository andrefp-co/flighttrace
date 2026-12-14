const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs')
const Fleet = require('../fleet'),
  Assembly = require('../assembly'),
  C = require('../components'),
  Aero = require('../dynamics'),
  Air = require('../atmosphere'),
  Circuit = require('../circuit'),
  api = require('../api/flighttrace.cjs')
function near(a, b, tol = 1e-6) {
  assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b)
}
test('manufacturer envelope, intake and gear stations survive meshing and CAD serialization', () => {
  const dims = [
    [60.12, 56.72, 16.92, 17.76, 22.78],
    [60.12, 62.81, 17.02, 20.8, 25.83],
    [60.12, 68.3, 17.02, 23.85, 28.88],
    [11, 8.3, 2.7],
  ]
  for (const [id, m] of Fleet.models.entries()) {
    const parts = JSON.parse(JSON.stringify(Fleet.make(id)))
    C.resolve(parts)
    const b = Assembly.build(parts, Aero.defaults)
    assert.ok(b.faces.length)
    if (id > 3) continue
    const bounds = Assembly.bounds(b.faces)
    bounds.size.forEach((x, i) => near(x, dims[id][i]))
    if (id === 3) continue
    near(b.components[0].size[0], 5.77)
    near(b.components[0].size[2], 5.94)
    const nacelle = b.components.find((x) => x.part.name.includes('fan cowl'))
    near(bounds.hi[1] - nacelle.hi[1], dims[id][3])
    near(b.components.at(-2).size[1] - 0.31, dims[id][4])
    near(b.components.at(-2).size[0] - 0.4, 9.8)
    const stl = Assembly.stl([b.components[0]])
    assert.equal(stl.badEdges, 0)
    assert.ok(stl.count > 1000)
  }
})
test('laminate surface area, ply count and scaling', () => {
  const p = {
    shape: { points: [0, 0, 0, 2, 0, 0, 0, 1, 0], index: [0, 1, 2] },
    scale: [1, 1, 1],
    plies: 4,
  }
  near(C.mass(p, 'AS4/8552'), 4 * 0.00013 * 1580)
  p.scale[1] = -2
  near(C.mass(p, 'IM7/8552'), 8 * 0.000131 * 1570)
  p.plies = 1.1
  assert.throws(() => C.mass(p, 'IM7/8552'))
})
test('standard atmosphere layers, regime transitions and local API', () => {
  const sea = Air.at(0, 100)
  near(sea.pressurePa, 101325)
  near(sea.density, 1.225)
  near(sea.sound, 340.294, 0.001)
  near(sea.qPa, 6125, 0.001)
  for (const [km, pressure] of [
    [11, 22632.06],
    [20, 5474.89],
    [32, 868.02],
    [47, 110.91],
    [51, 66.94],
    [71, 3.956],
  ]) {
    const h = (6356766 * km * 1000) / (6356766 - km * 1000)
    near(Air.at(h).pressurePa, pressure, 0.05)
  }
  for (const [s, regime] of [
    [100, 'Subsonic'],
    [340, 'Transonic'],
    [600, 'Supersonic'],
    [1800, 'Hypersonic'],
  ])
    assert.equal(Air.at(0, s).regime, regime)
  assert.deepEqual(api.run('atmosphere', { altitude: 35000, speed: 1750 }), Air.at(35000, 1750))
  assert.throws(() => Air.at(86001))
  assert.throws(() => Air.at(NaN))
})
test('date line, gust-free wind triangle, vertical and high altitude motion', () => {
  const coords = Air.move(0, 179.999, 500, 0, 0)
  assert.ok(coords[1] < -179)
  const env = { wind: 10, from: 90, gust: 0 }
  const s = { lat: 0, lon: 0, alt: 85000, distance: 0, time: 0, speed: 2000, path: 90, heading: 90 }
  const step = Air.advance(s, env, 1)
  assert.equal(step.alt, 85999)
  assert.equal(step.path, 0)
  near(step.distance, 10)
  near(Air.vectors(step, env).groundSpeed, 1990)
})
test('steep profiles and a low-speed reversal stay finite', () => {
  for (const path of [80, 90, -80, -90]) {
    let s = { ...Aero.start(Aero.defaults), gamma: path * Aero.rad }
    for (let i = 0; i < 900; i++) {
      s = Aero.step(Aero.defaults, s, { alpha: 0, bank: 0, throttle: 0.05 })
      assert.equal(Aero.stop(s, 0), '')
      assert.ok(Object.values(s).every(Number.isFinite))
    }
  }
  const s = Aero.step(
    Aero.defaults,
    { ...Aero.start(Aero.defaults), v: 0.01, gamma: Math.PI / 2 },
    { alpha: 0, bank: 0, throttle: 0 }
  )
  assert.ok(s.v > 0 && s.gamma < 0)
})
test('NWS units are explicit and null readings rejected', () => {
  const p = {
    timestamp: '2026-01-01T10:00Z',
    windSpeed: { value: 36, unitCode: 'wmoUnit:km_h-1' },
    windDirection: { value: 180, unitCode: 'wmoUnit:degree_(angle)' },
    temperature: { value: 15, unitCode: 'wmoUnit:degC' },
    elevation: { value: 0, unitCode: 'wmoUnit:m' },
  }
  const w = Air.observation(p)
  near(w.offset, 0)
  near(w.wind, 10)
  p.windSpeed.value = null
  assert.throws(() => Air.observation(p))
})
test('global relief grid has the expected shape and orientation', () => {
  const data = fs.readFileSync('data/relief.js', 'utf8').split("'")[1],
    grid = require('node:zlib').gunzipSync(Buffer.from(data, 'base64'))
  assert.equal(grid.length, 1081 * 2161)
  assert.ok(grid[0] > 60)
  assert.equal(grid.at(-1), 0)
})
test('nonlinear diode satisfies KCL on both half cycles and exports a model', () => {
  const cfg = Circuit.presets.rectifier,
    r = Circuit.run(cfg)
  for (const x of r.rows) {
    near(x.i_D1, x.i_R2, 1e-9)
    near(x.i_D1, x.i_R1, 1e-9)
  }
  assert.ok(r.rows[249].v_out > 1.9)
  assert.ok(Math.abs(r.rows[749].v_out) < 1e-6)
  assert.match(Circuit.spice(cfg), /FT_D1 D\(IS=1e-12 N=1\)/)
  assert.throws(() => Circuit.run({ ...cfg, net: 'D1 a 0 0' }))
  assert.throws(() => Circuit.run({ ...cfg, net: 'V1 a 0 12\nD1 a 0 1p' }))
})
