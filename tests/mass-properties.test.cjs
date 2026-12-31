'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const A = require('../assembly')
const C = require('../components')
const P = require('../profiles')
const D = require('../dynamics')
const near = (actual, expected, tolerance = 1e-10) =>
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' vs ' + expected)
const triangle = {
  plane: 'XY',
  loops: [
    [
      [0, 0],
      [1000, 0],
      [0, 900],
    ],
  ],
  depth: 100,
  offset: 0,
}
const part = (profile) => ({
  ...A.make(7),
  shape: P.extrude(profile),
  material: 'Aluminum',
  profile,
})
const measure = (parts) => {
  C.resolve(parts)
  return A.measure(A.build(parts, D.defaults))
}
test('A material-linked prism uses volume moments, separate from its rotational pivot and mate bounds', () => {
  const p = part(triangle)
  const m = measure([p])
  near(m.mass, 121.5)
  near(m.cg, 0.3)
  const aircraft = measure(A.initial())
  const loaded = measure([...A.initial(), p])
  const expected = (aircraft.mass * aircraft.cg + 121.5 * 0.3) / (aircraft.mass + 121.5)
  near(loaded.cg, expected)
  const flight = A.solve(loaded, D.defaults)
  near(flight.share, (expected - loaded.wing.ac) / (loaded.tail.ac - loaded.wing.ac))
  p.scale = [-2, 1, 0.5]
  p.rot = [0, 0, 90]
  p.pos = [0, 0.2, 0]
  const moved = A.build([p], D.defaults)
  near(moved.components[0].center[1], 0.65)
  near(A.measure(moved).cg, 0.65 + 1 / 3)
  near(A.measure(moved).mass, 121.5)
  // An open-loop manual mass retains the original bounds-based convention.
  p.material = ''
  near(measure([p]).cg, 0.65)
})
test('Imported closed meshes use signed volume centroids and skins use scaled triangle area', () => {
  const p = JSON.parse(JSON.stringify(part(triangle)))
  delete p.profile
  near(measure([p]).cg, 0.3)
  assert.equal(C.properties(p).method, 'Mesh estimate')
  p.shape = { points: [0, 0, 0, 1, 0, 0, 0, 0.9, 0], index: [0, 1, 2] }
  p.material = 'AS4/8552'
  p.scale = [1, 2, 1]
  const skin = measure([p])
  near(skin.mass, 0.9 * 0.00013 * 1580)
  near(skin.cg, 0.45 + (0.3 - 0.45) * 2)
  p.scale[1] = -1
  near(measure([p]).mass, skin.mass / 2)
  near(measure([p]).cg, 0.6)
})
function denseRevolution() {
  const ring = (n, r) =>
    Array.from({ length: n }, (_, i) => [
      r * Math.cos((2 * Math.PI * i) / n),
      r * Math.sin((2 * Math.PI * i) / n),
    ])
  const area = (n, r) => (n * r * r * Math.sin((2 * Math.PI) / n)) / 2
  const profile = {
    ...triangle,
    loops: [ring(512, 40), ring(490, 20)],
    feature: 'revolve',
    line: -45,
    axis: 1,
    angle: 360,
  }
  const p = part(profile)
  const expected = (2 * Math.PI * 45 * (area(512, 40) - area(490, 20))) / 1e9
  return { p, expected }
}
test('Revolutions preserve volume across the angular mesh limit, holes and project reload', () => {
  const { p, expected } = denseRevolution()
  for (const item of [p, JSON.parse(JSON.stringify(p))]) {
    const solid = C.properties(item)
    assert.equal(solid.method, 'Profile sweep')
    near(solid.volume, expected, 1e-14)
    near(solid.centroid[0], -0.045)
    near(solid.centroid[1], 0)
    near(solid.centroid[2], 0)
    assert.ok(solid.meshVolume < 0.98 * expected)
    near(C.mass(item, 'Aluminum'), expected * 2700)
    // Printed filaments use the solid volume too. Foamed LW-ASA is the lightest stated case.
    near(C.mass(item, 'ASA'), expected * 1070)
    near(C.mass(item, 'LW-ASA'), expected * 430)
  }
})
test('Dense revolution STL refines the sweep in place, preserving mirrors, holes and the display pivot', () => {
  const { p, expected } = denseRevolution()
  p.scale = [-2, 1.25, 0.5]
  p.rot = [0, 0, 90]
  p.pos = [0.2, -0.1, 0.3]
  const [body] = A.build([p], D.defaults).components
  const stl = A.stl([body])
  assert.equal(body.mesh.length, 34068)
  assert.equal(stl.badEdges, 0)
  assert.equal(stl.count, 120240)
  // Integrate the actual exported ASCII triangles, independently of CAD.
  let a,
    b,
    count = 0,
    volume = 0
  const sums = [0, 0, 0]
  for (const m of stl.text.matchAll(/^vertex (\S+) (\S+) (\S+)$/gm)) {
    const c = [+m[1], +m[2], +m[3]]
    if (count % 3 === 0) a = c
    else if (count % 3 === 1) b = c
    else
      volume +=
        (a[0] * (b[1] * c[2] - b[2] * c[1]) +
          a[1] * (b[2] * c[0] - b[0] * c[2]) +
          a[2] * (b[0] * c[1] - b[1] * c[0])) /
        6
    for (let j = 0; j < 3; j++) sums[j] += c[j]
    count++
  }
  assert.equal(count, stl.count * 3)
  near(volume / (expected * 1.25), 1, 0.002)
  body.massCenter.forEach((x, j) => near(sums[j] / count, x))
  assert.equal(P.exportRevolution(p.shape, { ...p.profile, line: -50 }), undefined)
})
test('Analytic section moments track partial angular sweeps, taper, oblique and twist', () => {
  for (const angle of [-90, 90]) {
    const p = part({
      ...triangle,
      loops: [
        [
          [0, 0],
          [40, 0],
          [40, 20],
          [0, 20],
        ],
      ],
      feature: 'revolve',
      angle,
      axis: 1,
      line: 0,
    })
    const c = C.properties(p).centroid
    near(c[0], (4 * 0.04) / (3 * Math.PI))
    near(c[1], 0.01)
    near(c[2], (-Math.sign(angle) * 4 * 0.04) / (3 * Math.PI))
  }
  const center = (overrides) => C.properties(part({ ...triangle, ...overrides })).centroid
  near(center({ feature: 'taper', endScale: 50 })[2], (0.1 * 2.75) / 7)
  near(center({ feature: 'oblique', du: 20, dv: 120 })[1], 0.36)
  near(center({ feature: 'twist', angle: 360 })[1], 0.45)
})
test('Unrelated profile and invalid kernel metadata cannot silently replace mass properties', () => {
  const p = JSON.parse(JSON.stringify(part(triangle)))
  p.profile.depth = 50
  near(measure([p]).mass, 121.5)
  assert.equal(C.properties(p).method, 'Mesh estimate')
  const q = JSON.parse(JSON.stringify(p))
  q.shape.kernelMass = { volume: 0.045, centroid: [10, 20, 30] }
  assert.throws(() => measure([q]), /kernel mass properties/)
})
