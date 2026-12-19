const test = require('node:test')
const assert = require('node:assert/strict')
const L = require('../layout')
test('controller example, local project and pad library agree', () => {
  const b = L.example(),
    p = L.pads(b),
    r = L.inspect(b),
    f = L.files(b)
  assert.equal(b.parts.length, 34)
  assert.equal(p.length, 179)
  assert.equal(b.vias.length, 95)
  assert.equal(r.unassigned, 30)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.air, [])
  assert.equal(f['connections.csv'].split('\n').length, 180)
  assert.deepEqual(JSON.parse(f['layout.json']), b)
  assert.equal((f['controller.kicad_pcb'].match(/\(zone /g) || []).length, 2)
  for (const [, k] of f['controller.kicad_pcb'].matchAll(/\(footprint "FlightTrace:([^"]+)"/g))
    assert.ok(f['FlightTrace.pretty/' + k + '.kicad_mod'])
  b.routes = []
  assert.ok(L.inspect(b).air.length > 10)
})
test('board outline, stack and component envelope propagate in mm', () => {
  const b = L.blank()
  for (let i = 0; i < 160; i++) L.place(b, 'R 0402', 2 + (i % 16) * 2, 6 + Math.floor(i / 16) * 2)
  for (const count of [2, 4, 6, 8]) {
    b.layers = count
    assert.equal(L.layers(b).length, count)
    assert.ok(L.file(b).includes('"B.Cu"'))
  }
  b.outline = [
    [0, 0],
    [60, 0],
    [60, 24],
    [47, 24],
    [47, 34],
    [0, 34],
  ]
  b.parts[0].height = 4
  b.thickness = 2
  b.holes.push({ x: 40, y: 18, diameter: 3 })
  const m = L.mesh(b)
  assert.equal(Math.max(...m.points.filter((v, i) => i % 3 === 0)), 0.03)
  assert.equal(Math.max(...m.points.filter((v, i) => i % 3 === 2)), 0.006)
  b.outline = [
    [0, 0],
    [40, 40],
    [40, 0],
    [0, 39],
  ]
  assert.throws(() => L.validate(b), /crossings/)
})
test('plane clearance, via connectivity, shifted footprints and rotation', () => {
  const b = L.blank()
  for (const x of [8, 30]) L.place(b, 'R 0603', x, 12, { 1: 'GND' }, '10k', 1)
  const [p, , q] = L.pads(b)
  assert.equal(p.x, 8)
  assert.ok(p.y < 12)
  b.zones = [{ net: 'GND', layer: 'In1.Cu' }]
  assert.equal(L.inspect(b).air.length, 1)
  for (const d of [p, q]) b.vias.push({ x: d.x, y: d.y, net: 'GND' })
  assert.equal(L.inspect(b).air.length, 0)
  b.parts[0].x += 3
  assert.equal(L.inspect(b).air.length, 1)
  b.vias.push({ x: 30, y: q.y, net: '3V3' })
  assert.ok(L.inspect(b).errors.some((s) => s.includes('overlap')))
  assert.ok(L.pour(b, b.zones[0]).length > 1)
  b.layers = 2
  assert.throws(() => L.validate(b), /pours/)
})
test('24 branch prototype no longer rejects part 13', () => {
  const H = require('../hardware')
  const b = H.compile({
    ...H.initial,
    returnLayer: 'B.Cu',
    net:
      '* FT-DC\nV1 v 0 5\n' + Array.from({ length: 23 }, (_, i) => 'R' + i + ' v 0 10k').join('\n'),
  })
  assert.equal(b.devices.length, 24)
})
test('mounting cutouts use edge clearance on both axes, including in the broad phase', () => {
  for (const vertical of [false, true]) {
    for (const clearance of [0.15, 0.65]) {
      const required = Math.max(0.5, clearance)
      for (const gap of [0.1, 0.15, 0.3, required - 0.001, required, required + 0.001]) {
        const b = L.blank()
        b.clearance = clearance
        const xy = (x, y) => (vertical ? [40 - y, x] : [x, y])
        L.place(b, 'R 0603', ...xy(8, 10), { 2: 'SIG' }, '1k', +vertical)
        L.place(b, 'R 0603', ...xy(32, 10), { 1: 'SIG' }, '1k', +vertical)
        b.routes.push({
          net: 'SIG',
          layer: 'F.Cu',
          width: 0.15,
          path: [xy(8.825, 10), xy(31.175, 10)],
        })
        const [x, y] = xy(20, 10 + 1 + 0.075 + gap)
        b.holes.push({ x, y, diameter: 2 })
        const check = L.inspect(b)
        assert.equal(check.air.length, 0)
        assert.equal(
          check.errors.some((s) => s.includes('Hole') && s.includes('SIG')),
          gap < required,
          JSON.stringify({ gap, clearance, vertical })
        )
      }
    }
  }
})
