const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { gunzipSync } = require('node:zlib')
const B = require('../document-bridge')
test('browser data contains KiCad diode and microcontroller pins, package spacing and FreeCAD materials', () => {
  const read = (name) => JSON.parse(gunzipSync(fs.readFileSync('data/' + name + '.gz')))
  const symbols = read('symbols'),
    pads = read('footprints'),
    materials = read('materials')
  assert.equal(symbols.length, 22911)
  assert.equal(pads.length, 15468)
  assert.equal(materials.length, 119)
  assert.equal(symbols.find((s) => s[0] === 'MCU_ST_STM32H7:STM32H743VITx')[2].length, 100)
  assert.equal(symbols.find((s) => s[0] === 'Device:D')[2].find((r) => r[0] === '1')[1], 'K')
  const pair = pads.find((s) => s[0] === 'Resistor_SMD:R_0603_1608Metric')[1]
  assert.equal(pair[1][2] - pair[0][2], 1.65)
})
test('FreeCAD bridge uses local coordinates, mm and reversed winding on XZ', () => {
  const shape = B.stl(
    new TextEncoder().encode('vertex 0 0 0\nvertex 100 0 0\nvertex 0 100 0\n').buffer,
    'XZ',
    20
  )
  assert.deepEqual(shape.points, [0, 0.02, 0, 0.1, 0.02, 0, 0, 0.02, 0.1])
  assert.deepEqual(shape.index, [0, 2, 1])
  assert.throws(() => B.stl(new ArrayBuffer(3)))
  const bytes = B.make(
    {
      loops: [
        [
          [0, 0],
          [80, 0],
          [0, 20],
        ],
      ],
      depth: 10,
      offset: 0,
      plane: 'XY',
    },
    fs.readFileSync('data/feature.xml', 'utf8')
  )
  assert.equal(new DataView(bytes).getUint16(0), 0x504b)
  assert.doesNotMatch(new TextDecoder().decode(bytes), /_HERE/)
})
