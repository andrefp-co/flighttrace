'use strict'
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { frame, buildSolid } = require('../solid-worker')
const Assembly = require('../assembly')
const Profiles = require('../profiles')
const Components = require('../components')

const plate = () => ({
  profile: {
    plane: 'XY',
    loops: [
      [
        [0, 0],
        [40, 0],
        [40, 20],
        [0, 20],
      ],
    ],
    offset: 0,
    depth: 10,
    feature: 'extrude',
  },
  pivot: [20, 10, 5],
  pos: [0, 0, 0],
  scale: [1, 1, 1],
  rot: [0, 0, 0],
})
function close(actual, expected, tol = 1e-7) {
  assert.ok(Math.abs(actual - expected) < tol, actual + ' differs from ' + expected)
}
test('B-rep coordinate conversion respects the assembly pivot, rotation, scale and metre positions', () => {
  const body = plate()
  body.pos = [0.01, -0.02, 0.03]
  body.scale = [2, 1, 0.5]
  body.rot = [0, 0, 90]
  frame(body)
    .point(40, 20, 10)
    .forEach((x, i) => close(x, [20, 30, 37.5][i]))
  frame(body)
    .vector(10, 0, 0)
    .forEach((x, i) => close(x, [0, 20, 0][i]))
})
test('All sketch planes use the same axes as the CAD preview', () => {
  for (const plane of ['XY', 'XZ', 'YZ']) {
    const part = plate()
    part.profile.plane = plane
    part.profile.offset = 12
    part.profile.depth = -3
    const points = Profiles.extrude(part.profile).points
    const local = frame(part)
    for (const height of [12, 9]) {
      for (const p of part.profile.loops[0]) {
        const xyz = local.point(...p, height)
        assert.ok(
          points.some(
            (_, i) => i % 3 === 0 && xyz.every((v, j) => Math.abs(v / 1000 - points[i + j]) < 1e-9)
          )
        )
      }
    }
  }
})
let init
try {
  require.resolve('replicad-opencascadejs')
  init = require('replicad-opencascadejs')
} catch (e) {
  if (e.code !== 'MODULE_NOT_FOUND') throw e
}

test(
  'Open Cascade validates exact solids, computes volumes, writes STEP and produces CAD meshes',
  {
    skip: !init && 'Optional integration test requires replicad-opencascadejs@1.2.1',
  },
  async () => {
    const kernel = await init({ print() {} })
    const base = plate()
    const tool = { ...plate(), pos: [0.02, 0, 0] }
    function check(request, expected) {
      const r = buildSolid(kernel, request)
      close(r.mm3, expected)
      assert.ok(r.faces > 0)
      assert.equal(r.bodies, 1)
      const step = new TextDecoder().decode(r.step)
      assert.match(step, /^ISO-10303-21;/)
      assert.match(step, /MANIFOLD_SOLID_BREP/)
      assert.match(step, /END-ISO-10303-21;/)
      Assembly.check([{ ...Assembly.make(6), shape: r.shape }])
      const props = Components.properties({ shape: JSON.parse(JSON.stringify(r.shape)) })
      assert.equal(props.method, 'Solid kernel')
      close(props.volume * 1e9, expected)
      if (request.operation === 'bore' && request.bore.u === 10 && request.bore.v === 10) {
        close(props.centroid[0] * 1000, (8000 * 20 - 90 * Math.PI * 10) / expected)
        close(props.centroid[1] * 1000, 10)
      }
      return step
    }
    for (const [operation, volume] of Object.entries({
      build: 8000,
      cut: 4000,
      fuse: 12000,
      common: 4000,
    })) {
      check({ base, tool, operation }, volume)
    }
    const bore = { u: 10, v: 10, diameter: 6 }
    assert.match(
      check({ base, operation: 'bore', bore }, 8000 - 90 * Math.PI),
      /CYLINDRICAL_SURFACE/
    )
    assert.throws(
      () => buildSolid(kernel, { base, operation: 'bore', bore: { ...bore, u: 90 } }),
      /no volume/
    )
    assert.throws(() => buildSolid(kernel, { base, operation: 'cut', tool: base }), /No solid/)
    const hole = plate()
    hole.profile.loops.push([
      [1, 1],
      [3, 1],
      [3, 5],
      [1, 5],
    ])
    check({ base: hole, operation: 'build' }, 7920)
    for (const plane of ['XY', 'XZ', 'YZ']) {
      const part = plate()
      Object.assign(part.profile, { feature: 'revolve', axis: 1, angle: -180, line: 0, plane })
      check({ base: part, operation: 'build' }, 16000 * Math.PI)
      Object.assign(part.profile, { feature: 'oblique', du: 20, dv: 5, depth: -10 })
      part.rot = [10, 35, 15]
      part.scale = [1, 2, 3]
      check({ base: part, operation: 'build' }, 48000)
    }
  }
)
