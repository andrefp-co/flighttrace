'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const F = require('../fem90')
// A 6 by 48 by 2 mm coupon with two convex octagonal through holes. Geometry
// is synthetic and independently tessellated into an oriented surface.
function sample() {
  const tri = []
  function cap(a, b, c) {
    tri.push([...a, 2], [...b, 2], [...c, 2])
    tri.push([...b, 0], [...a, 0], [...c, 0])
  }
  function wall(a, b) {
    tri.push([...a, 0], [...b, 0], [...a, 2], [...a, 2], [...b, 0], [...b, 2])
  }
  const outer = [
    [0, 0],
    [6, 0],
    [6, 48],
    [0, 48],
  ]
  for (let i = 0; i < 4; i++) wall(outer[i], outer[(i + 1) % 4])
  const bridged = []
  for (let k = 0; k < 2; k++) {
    const y = k ? 45 : 3
    const ring = [
      [5, y],
      [4.625, y + 1.625],
      [3, y + 2],
      [1.375, y + 1.625],
      [1, y],
      [1.375, y - 1.625],
      [3, y - 2],
      [4.625, y - 1.625],
    ]
    for (let j = 0; j < 8; j++) wall(ring[(j + 1) % 8], ring[j])
    if (!k) {
      cap(outer[1], ring[0], ring[7])
      cap(outer[1], ring[7], ring[6])
      cap(outer[0], outer[1], ring[6])
      cap(outer[0], ring[6], ring[5])
      cap(outer[0], ring[5], ring[4])
      cap(outer[1], ring[1], ring[0])
      cap(outer[0], ring[4], ring[3])
      bridged.push([outer[1], ring[1], ring[2], ring[3], outer[0]])
    } else {
      cap(outer[2], ring[1], ring[0])
      cap(outer[2], ring[2], ring[1])
      cap(outer[2], outer[3], ring[2])
      cap(outer[3], ring[3], ring[2])
      cap(outer[3], ring[4], ring[3])
      cap(outer[2], ring[0], ring[7])
      cap(outer[3], ring[5], ring[4])
      bridged.push([outer[2], ring[7], ring[6], ring[5], outer[3]])
    }
  }
  const [a, b] = bridged
  for (let i = 0; i < 4; i++) {
    cap(a[i], b[i], b[i + 1])
    cap(a[i], b[i + 1], a[i + 1])
  }
  return { id: 'P82', pos: Float32Array.from(tri.flat()) }
}
test('Conforming two-bore coupon has exact material volume, checked fields and bounded errors', () => {
  const seq = F.create(),
    parts = [sample()]
  const first = seq.review(parts, { bands: 4 })
  assert.equal(first.status, 'pass', first.reason)
  assert.equal(first.designRelease, 'hold')
  assert.equal(first.volumeMm3, 524)
  assert.ok(first.maxDisplacementMm > 0 && first.maxStressMPa > 0)
  assert.ok(
    first.contractionBound < 1 && first.displacementErrorMm <= 1e-9 && first.stressErrorMPa <= 1e-6
  )
  const second = seq.review(parts, { loadN: 2, bands: 4 })
  assert.equal(second.method, 'reconstruct')
  assert.equal(second.maxDisplacementMm, 2 * first.maxDisplacementMm)
  const packet = JSON.parse(JSON.stringify(second.claim))
  const verified = F.create().review(parts, { loadN: 2, bands: 4 }, packet)
  assert.equal(verified.status, 'pass', verified.reason)
  assert.equal(verified.method, 'verify')
  assert.equal(verified.setupReused, false)
})
test('Static checker rejects changed stiffness, stale loads and corrupted result fields', () => {
  const session = F.create(),
    parts = [sample()],
    opts = { bands: 4 }
  const r = session.review(parts, opts)
  assert.equal(r.status, 'pass', r.reason)
  for (const change of [
    (a) => {
      a.displacementMm[0] += 1e-6
    },
    (a) => {
      a.stressMPa[a.stressMPa.length - 1] += 1e-4
    },
    (a) => {
      a.stressMPa.pop()
    },
    (a) => {
      a.loadN = 2
    },
    (a) => {
      a.mesh = 'other'
    },
    (a) => {
      a.stressMPa[1] = Infinity
    },
  ]) {
    const packet = structuredClone(r.claim)
    change(packet)
    assert.equal(session.review(parts, opts, packet).status, 'hold')
  }
  const p = parts[0]
  for (let i = 2; i < p.pos.length; i += 3) p.pos[i] *= 2
  assert.equal(session.review(parts, opts, r.claim).status, 'hold')
  const now = session.review(parts, opts)
  assert.equal(now.volumeMm3, 1048)
  assert.equal(now.setupReused, false)
  assert.notEqual(now.maxDisplacementMm, r.maxDisplacementMm)
})
test('Holds on invalid topology, scales, body selection and boundary data', () => {
  const f = F.create(),
    g = sample()
  for (const parts of [
    [],
    [g, g],
    [{ ...g, edit: { omit: true } }],
    [{ ...g, pos: g.pos.slice(9) }],
    [{ ...g, pos: g.pos.slice().fill(NaN, 0, 1) }],
  ]) {
    assert.equal(f.review(parts).status, 'hold')
  }
  for (const opts of [
    { bands: 200 },
    { loadN: Infinity },
    { loadN: -1 },
    { loadN: 1.5 },
    { loadN: 0 },
    { id: 'P90' },
  ])
    assert.equal(f.review([g], opts).status, 'hold')
})
