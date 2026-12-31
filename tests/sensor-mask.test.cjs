'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const M = require('../sensor-mask')
const rad = Math.PI / 180
// A rectangle in the plane one metre ahead of the sensor, spanning right and down.
const plate = (name, r0, r1, u0, u1, f = 1) => ({
  name,
  points: [f, r0, u0, f, r1, u0, f, r1, u1, f, r0, u1],
  index: [0, 1, 2, 0, 2, 3],
})
const view = {
  originM: [0, 0, 0],
  forward: [1, 0, 0],
  right: [0, 1, 0],
  azDeg: [-35, 35, 0.5],
  elDeg: [-10, 10, 0.5],
}

test('a plate blocks exactly the directions that geometry predicts', () => {
  const r = M.compute({ ...view, meshes: [plate('plate', -0.1, 0.1, -0.05, 0.05)] })
  assert.ok(r.ok)
  let expected = 0
  r.rows.forEach((row, j) => {
    for (let i = 0; i < 141; i++) {
      const az = (-35 + 0.5 * i) * rad,
        el = row.elDeg * rad
      // The ray meets the plane at right = tan(az) and down = tan(el) / cos(az).
      const inside = Math.abs(Math.tan(az)) <= 0.1 && Math.abs(Math.tan(el) / Math.cos(az)) <= 0.05
      // Skip directions within rounding of an edge.
      const edge =
        Math.abs(Math.abs(Math.tan(az)) - 0.1) < 1e-9 ||
        Math.abs(Math.abs(Math.tan(el) / Math.cos(az)) - 0.05) < 1e-9
      if (!edge)
        assert.equal(r.grid[j][i] > 0, inside, 'az ' + (-35 + 0.5 * i) + ' el ' + row.elDeg)
      if (inside) expected++
    }
  })
  assert.ok(Math.abs(r.blocked - expected) <= 4)
  assert.equal(r.byMesh.plate, r.blocked)
  assert.equal(r.clearHalfAngleDeg, null)
  // On the boresight row the blocked span is atan(0.1) = 5.71 degrees each side.
  const mid = r.rows.find((row) => row.elDeg === 0)
  assert.deepEqual(mid.blockedDeg, [[-5.5, 5.5]])
})
test('an added part to one side narrows the clear half angle and is counted on its own', () => {
  const base = plate('airframe', -1, -0.6, -0.2, 0.2)
  const before = M.compute({ ...view, meshes: [base] })
  // The airframe edge sits at atan(0.6) = 30.96 degrees, so 30.5 is the last clear sample.
  assert.equal(before.clearHalfAngleDeg, 30.5)
  const added = plate('add-on', 0.3, 0.5, -0.2, 0.2)
  const after = M.compute({ ...view, meshes: [base, added] })
  // atan(0.3) = 16.70 degrees.
  assert.equal(after.clearHalfAngleDeg, 16.5)
  assert.equal(after.byMesh.airframe, before.blocked)
  assert.ok(after.byMesh['add-on'] > 0)
  assert.equal(after.blocked, after.byMesh.airframe + after.byMesh['add-on'])
})
test('range limits ignore the sensor housing and far objects, and the nearest mesh wins', () => {
  const nearPlate = plate('housing', -1, 1, -1, 1, 0.02)
  const farPlate = plate('tail', -3, 3, -3, 3, 3)
  const both = M.compute({ ...view, meshes: [nearPlate, farPlate] })
  assert.equal(both.byMesh.housing, both.rays)
  assert.equal(both.byMesh.tail, 0)
  const skip = M.compute({ ...view, meshes: [nearPlate, farPlate], minRangeM: 0.1 })
  assert.equal(skip.byMesh.tail, skip.rays)
  const short = M.compute({ ...view, meshes: [nearPlate, farPlate], minRangeM: 0.1, maxRangeM: 2 })
  assert.equal(short.blocked, 0)
  assert.equal(short.clearHalfAngleDeg, 35)
})
test('the tree finds the same hits as testing every triangle', () => {
  // A deterministic cloud of small triangles ahead of the sensor.
  let seed = 7
  const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
  const points = [],
    index = []
  for (let i = 0; i < 600; i++) {
    const c = [1 + 2 * next(), 2 * next() - 1, 2 * next() - 1]
    for (let v = 0; v < 3; v++)
      points.push(c[0] + 0.2 * next(), c[1] + 0.2 * next(), c[2] + 0.2 * next())
    index.push(3 * i, 3 * i + 1, 3 * i + 2)
  }
  const whole = M.compute({
    ...view,
    azDeg: [-30, 30, 2],
    elDeg: [-30, 30, 2],
    meshes: [{ points, index }],
  })
  // One run per triangle needs no tree. The union of those runs is the reference.
  const union = new Set()
  for (let k = 0; k < 600; k++) {
    const one = { points: points.slice(9 * k, 9 * k + 9), index: [0, 1, 2] }
    const r = M.compute({ ...view, azDeg: [-30, 30, 2], elDeg: [-30, 30, 2], meshes: [one] })
    r.grid.forEach((cells, j) => cells.forEach((c, i) => c && union.add(j * 100 + i)))
  }
  assert.ok(union.size > 50)
  assert.equal(whole.blocked, union.size)
})
test('bad inputs are refused', () => {
  assert.match(M.compute({ ...view, meshes: [] }).reason, /at least one mesh/)
  assert.match(
    M.compute({ ...view, forward: [1, 0, 0], right: [1, 0, 0], meshes: [plate('p', 0, 1, 0, 1)] })
      .reason,
    /perpendicular/
  )
  assert.match(
    M.compute({ ...view, azDeg: [0, 10, 0], meshes: [plate('p', 0, 1, 0, 1)] }).reason,
    /azDeg/
  )
  assert.match(
    M.compute({ ...view, meshes: [{ points: [0, 0, 0], index: [0, 1, 2] }] }).reason,
    /out of range/
  )
})
test('comparison reports what an added part newly blocks', () => {
  const base = plate('airframe', -1, -0.6, -0.2, 0.2)
  const added = { ...plate('add-on', 0.3, 0.5, -0.2, 0.2), added: true }
  // A second add-on hidden behind the airframe blocks nothing new.
  const hidden = { ...plate('behind', -1.9, -1.3, -0.3, 0.3, 2), added: true }
  const r = M.compare({ ...view, meshes: [base, added, hidden] })
  assert.ok(r.ok)
  assert.equal(r.clearHalfAngleBeforeDeg, 30.5)
  assert.equal(r.clearHalfAngleAfterDeg, 16.5)
  assert.equal(r.newlyBlocked, r.after.byMesh['add-on'])
  assert.equal(r.blockedAfter - r.blockedBefore, r.newlyBlocked)
  assert.equal(r.after.byMesh.behind, 0)
  assert.match(M.compare({ ...view, meshes: [base] }).reason, /added: true/)
  assert.match(M.compare({ ...view, meshes: [added] }).reason, /added: true/)
})
test('STL text and binary files give the same triangles, scaled to metres', () => {
  const text =
    'solid p\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1000 0 0\nvertex 0 500 0\nendloop\nendfacet\nendsolid p\n'
  const a = M.fromStl(text, 0.001)
  assert.deepEqual(a.points, [0, 0, 0, 1, 0, 0, 0, 0.5, 0])
  assert.deepEqual(a.index, [0, 1, 2])
  const bin = new Uint8Array(84 + 50)
  const dv = new DataView(bin.buffer)
  dv.setUint32(80, 1, true)
  ;[0, 0, 0, 1000, 0, 0, 0, 500, 0].forEach((v, k) => dv.setFloat32(84 + 12 + 4 * k, v, true))
  assert.deepEqual(M.fromStl(bin, 0.001).points, a.points)
  assert.throws(() => M.fromStl('solid empty\nendsolid empty\n'), /whole triangles/)
  assert.throws(() => M.fromStl(text, 0), /scale/)
})
test('a solid exported from CAD as STL blocks the view its front face predicts', () => {
  const Profiles = require('../profiles'),
    A = require('../assembly')
  const q = {
    plane: 'XY',
    loops: [
      [
        [0, 0],
        [100, 0],
        [100, 30],
        [50, 30],
        [50, 60],
        [0, 60],
      ],
    ],
    offset: 5,
    depth: 20,
  }
  const body = A.build(
    [{ ...A.make(7), shape: Profiles.extrude(q) }],
    require('../dynamics').defaults
  ).components[0]
  // The export is in metres: x 0 to 0.1, y 0 to 0.06, z 0.005 to 0.025.
  const mesh = M.fromStl(A.stl([body]).text)
  assert.ok(mesh.index.length >= 36)
  // Sensor 0.2 m ahead of the face at x = 0, level with its centre.
  const r = M.compute({
    originM: [-0.2, 0.03, 0.015],
    forward: [1, 0, 0],
    right: [0, 1, 0],
    azDeg: [-20, 20, 0.5],
    elDeg: [-8, 8, 0.5],
    meshes: [{ name: 'part', ...mesh }],
  })
  let expected = 0
  r.rows.forEach((row, j) => {
    for (let i = 0; i < 81; i++) {
      const az = (-20 + 0.5 * i) * rad,
        el = row.elDeg * rad
      const y = 0.2 * Math.tan(az),
        z = (0.2 * Math.tan(el)) / Math.cos(az)
      const inside = Math.abs(y) < 0.03 && Math.abs(z) < 0.01
      const edge = Math.abs(Math.abs(y) - 0.03) < 1e-6 || Math.abs(Math.abs(z) - 0.01) < 1e-6
      if (!edge)
        assert.equal(r.grid[j][i] > 0, inside, 'az ' + (-20 + 0.5 * i) + ' el ' + row.elDeg)
      if (inside) expected++
    }
  })
  assert.equal(r.blocked, expected)
  // atan(0.03 / 0.2) = 8.53 degrees each side on the boresight row.
  assert.deepEqual(r.rows.find((row) => row.elDeg === 0).blockedDeg, [[-8.5, 8.5]])
})
