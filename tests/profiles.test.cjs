const test = require('node:test')
const assert = require('node:assert/strict')
const Profiles = require('../profiles'),
  A = require('../assembly'),
  C = require('../components'),
  D = require('../distribution'),
  Compute = require('../compute')
const sample = {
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
    [
      [10, 10],
      [30, 10],
      [30, 20],
      [10, 20],
    ],
  ],
  offset: 5,
  depth: 20,
}
const solid = (q) =>
  A.build([{ ...A.make(7), shape: Profiles.extrude(q) }], require('../dynamics').defaults)
    .components[0]
test('concave extrusion, hole and extracted profiles agree on all three planes', () => {
  for (const plane of ['XY', 'XZ', 'YZ'])
    for (const depth of [-20, 20]) {
      const q = { ...sample, plane, depth },
        body = solid(q)
      assert.equal(A.stl([body]).badEdges, 0)
      const loops = Profiles.section(body.mesh, plane, q.offset + depth / 2)
      assert.deepEqual(
        loops.map((r) => r.length),
        [6, 4]
      )
      assert.equal(A.stl([solid({ ...q, loops })]).badEdges, 0)
      assert.equal(Profiles.dxf(loops).match(/LWPOLYLINE/g).length, 2)
      assert.ok(Math.abs(C.volume(body.part.shape) - 0.000086) < 1e-12)
    }
})
test('reject invalid loops, crossing holes, and degenerate depth', () => {
  for (const patch of [
    { depth: 0 },
    {
      loops: [
        [
          [0, 0],
          [2, 2],
          [2, 0],
          [0, 2],
        ],
      ],
    },
    {
      loops: [
        sample.loops[0],
        [
          [0, 0],
          [1, 1],
          [1, 2],
        ],
      ],
    },
  ])
    assert.throws(() => Profiles.extrude({ ...sample, ...patch }))
})
test('offline UIUC profiles yield closed solids', () => {
  for (const list of Object.values(require('../data/sections')))
    assert.equal(A.stl([solid({ ...sample, loops: [list] })]).badEdges, 0)
})
test('OpenFOAM package carries actual part geometry and bounds', () => {
  const body = solid(sample),
    { files, re } = require('../external-flow')(A, body, 0.01, 1e-5, 6)
  assert.ok(Math.abs(re - 100) < 1e-10)
  assert.ok(files['constant/triSurface/part.stl'].includes('vertex 0.1 0.03 0.025'))
  assert.match(files['system/snappyHexMeshDict'], /part.stl/)
})
test('OpenFOAM package stays laminar by default and adds k-omega SST on request', () => {
  const flow = require('../external-flow'),
    body = solid(sample)
  const plain = flow(A, body, 10, 1.5e-5, 6)
  assert.equal(plain.model, 'laminar')
  assert.match(plain.files['constant/turbulenceProperties'], /simulationType laminar/)
  assert.equal(plain.files['0/k'], undefined)
  // The force report is a separate dictionary, so a failed report cannot stop the solve.
  assert.doesNotMatch(plain.files['system/controlDict'], /forces/)
  assert.match(plain.files['system/forces'], /type forces;[^}]*rhoInf 1\.225;/)
  const sst = flow(A, body, 10, 1.5e-5, 6, { turbulence: 'kOmegaSST', intensity: 0.02, rho: 1.1 })
  assert.equal(sst.model, 'kOmegaSST')
  assert.match(sst.files['constant/turbulenceProperties'], /RASModel kOmegaSST/)
  // k = 1.5 (I U)^2 = 0.06 and omega = k / (10 nu) = 400.
  assert.match(sst.files['0/k'], /internalField uniform 0\.06\d*;/)
  assert.match(sst.files['0/omega'], /internalField uniform 400(\.0\d*)?;/)
  assert.match(sst.files['0/nut'], /nutkWallFunction/)
  assert.match(sst.files['system/fvSchemes'], /div\(phi,omega\)/)
  assert.match(sst.files['system/forces'], /rhoInf 1\.1;/)
  assert.throws(() => flow(A, body, 10, 1.5e-5, 6, { turbulence: 'LES' }), /laminar or kOmegaSST/)
  assert.throws(
    () => flow(A, body, 10, 1.5e-5, 6, { turbulence: 'kOmegaSST', intensity: 0.5 }),
    /intensity/
  )
})
test('force report reader returns drag and drag area from force.dat', () => {
  const read = require('../external-flow').forces
  // Rows copied from a v2412 run of a 100 mm cube at 10 m/s, shortened to four significant figures.
  const text = [
    '# Force',
    '# CofR            : (5.0e-02 5.0e-02 5.0e-02)',
    '#',
    '# Time            \ttotal_x total_y total_z\tpressure_x pressure_y pressure_z\tviscous_x viscous_y viscous_z',
    '0     4.466e-02 0 0 0 0 0 4.466e-02 0 0',
    '250   5.3377e-01 -7.67e-03 -9.6e-04 5.3159e-01 -7.64e-03 -9.5e-04 2.185e-03 -3.0e-05 -7.3e-06',
    '300   5.3378e-01 -7.70e-03 -9.6e-04 5.3160e-01 -7.67e-03 -9.5e-04 2.185e-03 -3.0e-05 -7.3e-06',
  ].join('\n')
  const f = read(text, { speed: 10, rho: 1.225 })
  assert.equal(f.time, 300)
  assert.equal(f.dragN, 0.53378)
  assert.equal(f.pressureDragN, 0.5316)
  assert.ok(Math.abs(f.dragAreaM2 - (2 * 0.53378) / 122.5) < 1e-15)
  assert.ok(Math.abs(f.changePct - 100 * (0.00001 / 0.53378)) < 1e-9)
  assert.equal(read(text).dragAreaM2, undefined)
  // The older bracketed layout lists pressure, viscous and porous force in that order.
  const old =
    '# Time forces(pressure viscous porous) moment(pressure viscous porous)\n' +
    '100 (((1 0 0) (0.5 0 0) (0.25 0 0)) ((0 0 0) (0 0 0) (0 0 0)))\n'
  assert.equal(read(old, { speed: 1, rho: 2 }).dragN, 1.75)
  assert.equal(read(old).changePct, null)
  assert.throws(() => read('# Force\n0 1 2 3 4 5 6 7 8 9\n'), /after time 0/)
})
test('moving an installed board changes branch drop, heat loss and protection', () => {
  const c = { ...D.defaults, route: 'cad' }
  const a = D.solve(c, 6, [0, 0, 0]),
    b = D.solve(c, 6, [1, -1, 0])
  assert.ok(b.volts < a.volts && b.loss > a.loss)
  assert.ok(Math.abs(b.amps * c.rail - 6 - b.loss) < 1e-10)
  assert.equal(D.solve({ ...c, limit: 1 }, 6, [2, 0, 0]).cut, 6)
  assert.throws(() => D.solve(c, 6))
  const hot = D.thermal(
    require('../hardware').compile({
      ...require('../hardware').initial,
      net: 'V1 in 0 5\nR1 in 0 1k',
    }),
    c
  )
  assert.ok(Math.abs(hot[0].temperature - 26.25) < 1e-6)
})
test('transfer preserves separate charge counters and accounts for shed branches', () => {
  const settings = {
    ...Compute.defaults,
    boards_w: 7,
    branch_loss_w: 0.2,
    cut_w: 2,
    backup: { transfer: 30, ah: 2, resistance: 50, volts: 24 },
  }
  const [a, b, c] = Compute.circuit(
    settings,
    [0, 29.99999999999, 60].map((t) => ({ t, bank: 0 })),
    Compute.firmware
  ).data
  assert.equal(a.on_backup, 0)
  assert.equal(b.on_backup, 1)
  assert.equal(b.primary_ah, c.primary_ah)
  assert.ok(c.backup_ah < b.backup_ah)
  assert.equal(c.unserved_w, 2)
  assert.ok(
    Math.abs(
      c.ocv_v * c.current -
        c.pack_loss_w -
        c.harness_loss_w -
        c.converter_loss_w -
        c.branch_loss_w -
        c.delivered_w
    ) < 1e-10
  )
})
test('DAT coordinates support normalized outlines and paired surfaces', () => {
  const a = Profiles.dat('Demo\n1 0\n.5 .1\n0 0\n.5 -.1\n1 0', 100)
  assert.deepEqual(a, Profiles.dat('Demo\n3 3\n0 0\n.5 .1\n1 0\n0 0\n.5 -.1\n1 0', 100))
  assert.equal(Math.max(...a.map((p) => p[0])), 100)
  assert.throws(() => Profiles.dat('bad data', 100))
})
test('simpleFoam log reader keeps the first pressure correction', () => {
  const parse = require('../external-flow').residuals
  const lines = ['Ux', 'Uy', 'Uz', 'p', 'p'].map(
    (k, i) => 'GAMG: Solving for ' + k + ', Initial residual = ' + i + 'e-5, Final residual = 0'
  )
  assert.equal(parse(['Time = 7', ...lines].join('\n'))[0].p, 3e-5)
  assert.throws(() => parse('no log here'))
})
test('revolve joins poles, caps and full seams with correct volume', () => {
  for (const plane of ['XY', 'XZ', 'YZ'])
    for (const axis of [0, 1])
      for (const angle of [-360, 90, 360, -135])
        for (const line of [0, 20, -5]) {
          const q = {
            ...sample,
            plane,
            axis,
            line,
            angle,
            feature: 'revolve',
            loops: [
              [
                [0, 0],
                [20, 0],
                [20, 20],
                [0, 20],
              ],
            ],
          }
          const body = solid(q)
          assert.equal(A.stl([body]).badEdges, 0)
          const expected = (Math.PI * 20 * (line === -5 ? 600 : 400) * Math.abs(angle)) / 360
          assert.ok(Math.abs((C.volume(body.part.shape) * 1e9) / expected - 1) < 0.002)
        }
  for (const angle of [270, 360])
    assert.equal(A.stl([solid({ ...sample, feature: 'revolve', angle, axis: 1 })]).badEdges, 0)
  for (const patch of [{ line: 10 }, { angle: 0 }, { angle: 361 }, { axis: 2 }])
    assert.throws(() => solid({ ...sample, feature: 'revolve', angle: 360, ...patch }))
})
test('scaled, shifted and twisted solids retain internal loops', () => {
  for (const feature of ['taper', 'oblique', 'twist']) {
    const q = { ...sample, feature, endScale: 50, du: 15, dv: -30, angle: 60 }
    const body = solid(q)
    assert.equal(A.stl([body]).badEdges, 0)
    const ratio = C.volume(body.part.shape) / 0.000086
    assert.ok(Math.abs(ratio - (feature === 'taper' ? 7 / 12 : 1)) < 0.005, ratio)
  }
})
test('a feed at its maximum power point never loses more than it delivers', () => {
  const c = { ...D.defaults, route: 'manual', rail: 3.3, length: 0, contact: 90, limit: 50 }
  assert.ok(D.solve(c, 30.25, [0, 0, 0]).loss <= 30.25)
})
test('an airfoil name that starts with a digit is read as a header', () => {
  const body = '\n1 0\n.5 .1\n0 0\n.5 -.1\n1 0'
  assert.deepEqual(
    Profiles.dat('20-32C AIRFOIL' + body, 100),
    Profiles.dat('NACA TEST' + body, 100)
  )
  assert.deepEqual(Profiles.dat(body.trim(), 100), Profiles.dat('NACA TEST' + body, 100))
})
