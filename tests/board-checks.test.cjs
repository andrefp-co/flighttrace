const test = require('node:test')
const assert = require('node:assert/strict')
const B = require('../board-checks')
const H = require('../hardware')
const S = require('../schematic-core')
const base = H.compile(H.initial)
test('review measures pad-to-track clearance and blocks strict limits', () => {
  const c = B.reconcile(base)
  const result = B.inspect(base)
  assert.deepEqual(result.errors, [])
  assert.equal(result.measures.ring.value, 0.4)
  assert.ok(Math.abs(result.measures.copper.value - (Math.sqrt(5) * 0.635 - 0.9 - 0.16)) < 1e-9)
  c.limits.copper = 0.36
  assert.throws(() => B.outputs(base, c), /Copper gap/)
  c.limits.copper = 0.35
  assert.ok(B.outputs(base, c)['board-checks.json'])
})
test('separate layers may cross, broken paths and same-layer shorts fail', () => {
  const cross = {
    errors: [],
    devices: [],
    tracks: [
      {
        net: 'a',
        layer: 'F.Cu',
        path: [
          [4, 5],
          [9, 5],
        ],
      },
      {
        net: 'b',
        layer: 'B.Cu',
        path: [
          [6, 4],
          [6, 9],
        ],
      },
    ],
  }
  assert.deepEqual(B.inspect(cross).errors, [])
  cross.tracks[1].layer = 'F.Cu'
  assert.ok(B.inspect(cross).measures.copper.fail)
  assert.match(B.inspect({ ...base, tracks: [] }).errors.join(), /disconnected/)
})
test('assembly sourcing follows the specification and fitting resets on movement or change', () => {
  const c = B.reconcile(base)
  Object.assign(c.parts[1], { maker: 'Factory', mpn: '=unsafe', fitted: true })
  assert.match(B.outputs(base, c)['purchasing.csv'], /'=unsafe/)
  const moved = structuredClone(base)
  moved.devices[1].x++
  const item = B.reconcile(moved, c).parts[1]
  assert.equal(item.fitted, false)
  assert.equal(item.maker, 'Factory')
  moved.devices[1].v++
  assert.equal(B.reconcile(moved, c).parts[1].mpn, '')
  assert.deepEqual(B.reconcile(base, c), c)
})
test('placement uses physical diode pin 1 as cathode and BOM groups identical devices', () => {
  const b = H.compile({
    ...H.initial,
    net: 'V1 in 0 5\nR1 in out 1k\nD1 out 0 IS=1p\nR2 in out 1k',
  })
  const rows = B.rows(b, B.reconcile(b))
  assert.equal(rows[2].pins[0], '0')
  assert.equal(rows[2].angle, ((b.devices[2].r + 2) % 4) * 90)
  assert.deepEqual(B.groups(rows).find((d) => d.ref === 'R1').refs, ['R1', 'R2'])
})
test('electrical checks identify open pins, isolated networks and conflicting drivers', () => {
  const s = S.fromNet('V1 v 0 5\nV2 v 0 5\nR1 a b 1k\nD1 b a IS=1p')
  s.parts.at(-1).a = ''
  const list = B.erc(s).flat().join(' ')
  assert.match(list, /also driven/)
  assert.match(list, /Pin 2 is open/)
  assert.match(list, /No connection path/)
})
