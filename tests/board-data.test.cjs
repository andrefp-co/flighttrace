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
