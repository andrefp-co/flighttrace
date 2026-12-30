'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const A = require('../apply94')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const G = require('../geometry88')
let source, repair
test.before(async () => {
  source = await M.load()
  repair = M.repairedEdits(source)
  assert.equal(source.length, 96)
})
function pair(s, e) {
  const direct = M.apply(s, e),
    candidate = A.apply(M, s, e)
  assert.ok(direct.normal instanceof Float32Array)
  assert.equal(Object.hasOwn(candidate, 'normal'), false)
  const { normal, ...core } = direct
  assert.equal(normal.length, direct.pos.length)
  assert.deepEqual(candidate, core, s.id)
  assert.deepEqual(new Uint32Array(candidate.pos.buffer), new Uint32Array(direct.pos.buffer), s.id)
  assert.equal(M.checked866(candidate), M.checked866(direct))
  assert.deepEqual(P.partMass(candidate), P.partMass(direct), s.id)
  return [candidate, direct]
}
test('94 translation preserves all 96 binary meshes, mass properties and active section checks', () => {
  const pairs = source.map((s) => pair(s, { ...repair[s.id], move: [0, 0, 1] }))
  const [a, b] = [0, 1].map((i) => pairs.map((v) => v[i]))
  assert.equal(
    a.reduce((n, g) => n + g.pos.length / 9, 0),
    520842
  )
  const equipment = P.defaults()
  assert.deepEqual(P.compute(a.map(P.capture93), equipment), P.computeFresh(b, equipment))
  assert.deepEqual(G.checked().review(a.map(G.capture93)), G.checked().review(b.map(G.capture93)))
})
test('94 handles repaired and original collapsed faces and signed zero with full precision', () => {
  for (const id of ['P1', 'P7', 'P23', 'P44', 'P53', 'P55', 'P56', 'P82']) {
    const s = source.find((g) => g.id === id)
    const old = s.pos.slice()
    const [a] = pair(s, { move: [0, 0, 1] })
    if (['P44', 'P53', 'P55'].includes(id)) assert.equal(a.degenerate, s.degenerate)
    pair(s, { ...repair[id], move: [-0, 0.125, -1.175], massG: 31.4, omit: false })
    pair(s, { ...repair[id], move: [0.00025, -0.0625, 0], omit: true })
    a.pos[0] += 0.5
    assert.deepEqual(s.pos, old)
  }
})
test('94 translations retain baseline rejection, including real P3 collapse after binary32 rounding', () => {
  const s = source.find((g) => g.id === 'P3')
  for (const edit of [
    { move: [5000, 5000, 5000] },
    { move: [1, NaN, 1] },
    { move: [5001, 0, 1] },
    { move: [1, 2] },
    { move: [1, 0, 0], checked866: true },
    { move: [1, 2, 3], massG: -3 },
    { move: [1, 2, 3], unknown: 1 },
  ]) {
    let issue
    assert.throws(
      () => M.apply(s, edit),
      (err) => {
        issue = err
        return true
      }
    )
    assert.throws(() => A.apply(M, s, edit), { message: issue.message })
  }
})
test('94 uses original engine for scale, rotation, identity, face edits and previously transformed parts', () => {
  const s = source[0],
    move = [1, 0, 0]
  let calls = 0
  const wrapped = {
    ...M,
    apply(g, e) {
      calls++
      return M.apply(g, e)
    },
  }
  for (const [sourcePart, edit] of [
    [s, {}],
    [s, { move: [0, 0, 0] }],
    [s, { move, scale: [1, 1, 1.1] }],
    [s, { move, rot: [-4, 15, 1] }],
    [s, { move, face: { axis: '+Z', depth: 0.1, offset: 0 } }],
    [M.apply(s, { move }), { move: [0, 0, 1] }],
  ]) {
    const n = calls
    const result = A.apply(wrapped, sourcePart, edit)
    assert.equal(calls, n + 1)
    assert.deepEqual(result, M.apply(sourcePart, edit))
  }
})
