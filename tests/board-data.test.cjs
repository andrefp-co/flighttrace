const test = require('node:test')
const assert = require('node:assert/strict')
const D = require('../board-data'),
  L = require('../layout')
test('logical identity survives a reference change and follows through netlist and CAD', () => {
  const b = D.identify(L.example()),
    a = structuredClone(b)
  b.parts[0].ref = 'U80'
  D.rename(b, '3V3', 'VDD')
  const m = D.netlist(b, L.library)
  assert.equal(m.components[0].uid, a.parts[0].uid)
  assert(m.nets.find((n) => n.name === 'VDD').nodes.some((n) => n.ref === 'U80'))
  assert(!JSON.stringify(b).includes('3V3'))
  assert(D.compare(a, b).some((r) => r.field === 'ref' && r.before === 'U1' && r.after === 'U80'))
  assert(!D.compare(a, b).some((r) => r.field === 'Removed'))
  assert.throws(() => D.rename(b, 'VDD', 'GND'))
  assert.deepEqual(L.inspect(b).errors, [])
  assert.deepEqual(JSON.parse(L.files(b)['netlist.json']), m)
  assert.equal(L.mesh(b).componentCount, 34)
  b.parts[1].uid = b.parts[0].uid
  assert.throws(() => L.validate(b), /identity/)
})
test('wires cannot silently merge two assigned nets or change unrelated copper', () => {
  const b = L.blank()
  L.place(b, 'C 0603', 5, 10, { 1: 'VDD' })
  L.place(b, 'R 0603', 10, 10, { 2: 'GND' })
  assert.throws(() => D.wire(b, [0, '1'], [1, '2']))
  assert.equal(D.wire(b, [0, '2'], [1, '1']), 'N1')
  b.routes.push({
    net: 'OLD',
    layer: 'F.Cu',
    path: [
      [5, 20],
      [10, 20],
    ],
    width: 0.2,
  })
  assert.ok(L.inspect(b).errors.some((s) => s.includes('OLD')))
})
test('intentional opens remain electrically disconnected and appear in the pin report', () => {
  const b = L.example(),
    pins = D.netlist(b, L.library).components.flatMap((p) => p.pins)
  assert.equal(pins.filter((p) => p.intent && !p.net).length, 30)
  assert.equal(pins.filter((p) => p.intent === 'Unused I/O').length, 28)
  assert.equal(pins.filter((p) => p.intent === 'Reserved')[0].pin, '7')
})
test('trace follow adjusts free pad endpoints, keeps a junction and rolls back on clearance failure', () => {
  const b = L.blank()
  L.place(b, 'R 0603', 10, 10, { 2: 'TEST' })
  L.place(b, 'R 0603', 20, 10, { 1: 'TEST' })
  b.routes.push({
    layer: 'F.Cu',
    net: 'TEST',
    width: 0.15,
    path: [
      [10.825, 10],
      [19.175, 10],
    ],
  })
  const move = () => {
    const q = structuredClone(b)
    q.parts[0].y = 11
    L.follow(b, q)
    return q.routes[0].path[0]
  }
  assert.deepEqual(move(), [10.825, 11])
  b.vias.push({ net: 'TEST', x: 10.825, y: 10 })
  assert.deepEqual(move(), [10.825, 10])
  b.vias[0] = { net: 'VDD', x: 10.825, y: 11 }
  assert.deepEqual(move(), [10.825, 10])
})
test('external KiCad changes preserve IDs and reject a different footprint without mutation', () => {
  const link = require('../board-link'),
    b = D.identify(L.example()),
    text = L.files(b)['controller.kicad_pcb']
  const next = link.refresh(b, text.replace('(at 17 29 ', '(at 17.25 29 '), L)
  assert.equal(next.parts[1].x, 17.25)
  assert.equal(next.parts[1].uid, b.parts[1].uid)
  assert.equal(next.vias.length, 95)
  assert.throws(() => link.refresh(b, text.replace('FlightTrace:', 'Other:'), L))
  assert.equal(b.parts[1].x, 17)
})
test('STEP mesh retains true dimensions in metres with placement and rotation', () => {
  const b = L.blank(),
    d = L.place(b, 'R 0603', 20, 20)
  d.model3d = D.packageMesh(
    [{ points: [0, 0, 0.01, 0.004, 0, 0.01, 0, 0.002, 0.013], index: [0, 1, 2] }],
    'sample.step'
  )
  d.r = 1
  L.validate(b)
  const m = L.mesh(b),
    at = m.index[3 * m.componentStart] * 3
  assert.ok(Math.abs(m.points[at + 8] - 0.0046) < 1e-8)
  assert.ok(Math.abs(m.points[at + 1] - m.points[at + 4] - 0.004) < 1e-8)
  d.model3d.index[2] = 99
  assert.throws(() => L.validate(b))
})
