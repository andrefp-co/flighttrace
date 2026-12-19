// Integration checks for installed desktop engines. No fixture files required.
const { solve } = require('../api/studio.cjs')
const assert = require('node:assert/strict')
const H = require('../hardware')
const C = require('../components')
async function verify() {
  const q = {
    plane: 'XY',
    depth: 20,
    offset: 3,
    loops: [
      [
        [0, 0],
        [100, 0],
        [100, 60],
        [0, 60],
      ],
      Array.from({ length: 64 }, (_, i) => [
        50 + 10 * Math.cos((i * Math.PI) / 32),
        30 + 10 * Math.sin((i * Math.PI) / 32),
      ]),
    ],
    radius: 5,
  }
  for (const [edge, area] of [
    ['sharp', 6000],
    ['fillet', 6000 - 25 * (4 - Math.PI)],
    ['chamfer', 5950],
  ]) {
    const result = await solve('solid', { ...q, edge })
    assert.ok(Math.abs(result.volume - 20 * (area - 100 * Math.PI)) < 1e-5)
    const approx = C.volume(result.shape) * 1e9
    assert.ok(Math.abs(approx / result.volume - 1) < 0.002, 'Mesh volume ' + approx)
    const solid = C.properties({ shape: result.shape })
    assert.equal(solid.method, 'Solid kernel')
    assert.ok(Math.abs(solid.volume * 1e9 - result.volume) < 1e-6)
    solid.centroid.forEach((value, i) => assert.ok(Math.abs(value * 1000 - [50, 30, 13][i]) < 1e-6))
    console.log('FreeCAD', result.version, edge, result.volume, 'mm³')
  }
  for (const r of [1, 2]) {
    const p = { ...H.initial, net: H.initial.net.replace('out 1k', 'out ' + r + 'k') }
    const k = await solve('board', p)
    assert.deepEqual([...k.erc, ...k.drc], [])
    assert.match(k.schematic, /Eeschema-SVG/)
    assert.match(k.pcb, /PCBNEW/)
    const { nodes, rows } = await solve('spice', p)
    const sample = rows.reduce((a, b) => (Math.abs(a[0] - 0.005) < Math.abs(b[0] - 0.005) ? a : b))
    const actual = sample[nodes.indexOf('out') + 1]
    const expected =
      ((5 * 10) / (r + 10)) * (1 - Math.exp(-0.005 / (((r * 10) / (r + 10)) * 0.001)))
    assert.ok(Math.abs(actual - expected) < 0.001)
    console.log('KiCad', k.version, 'no reported violations. ngspice', r, 'kΩ at 5 ms', actual, 'V')
  }
}
verify().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
