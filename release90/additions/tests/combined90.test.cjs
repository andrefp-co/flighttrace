'use strict'
const assert = require('node:assert/strict'),
  test = require('node:test')
const S = require('../section87'),
  G = require('../geometry88')
test('90 shared input scan tracks in-place edits, departures, membership and invalid geometry', () => {
  const pair = G.checked(),
    separate = G.create()
  const p = (id, x) => ({ id, pos: new Float32Array([x, 0, 0, x + 1, 1, 1, x + 5, 1, 0]) })
  const a = p('a', 0),
    b = p('b', 10),
    c = p('c', 15)
  function step(parts, y = 0.5) {
    const { slice, receipt } = pair.review(parts, y)
    const direct = S.full(parts, y)
    assert.deepEqual(slice.section, direct)
    assert.deepEqual(receipt, separate.verify(parts, direct, y))
    return receipt
  }
  assert.equal(step([a, b]).baseline, true)
  assert.equal(step([a, b]).scannedTriangles, 0)
  b.pos[0] += 1
  assert.deepEqual(step([a, b]).changed, ['b'])
  b.pos[1] = 0.75
  step([a, b])
  b.edit = { omit: true }
  step([a, b])
  delete b.edit
  step([a, b])
  step([b, a])
  step([b, a, c])
  step([a, c])
  step([a, c], 0.25)
  const saved = a.pos[0]
  a.pos[0] = NaN
  assert.throws(() => pair.review([a, c], 0.25))
  a.pos[0] = saved
  separate.reset()
  assert.equal(step([a, c], 0.25).baseline, true)
  assert.throws(() => pair.review([a, a]))
  separate.reset()
  assert.equal(step([a, c]).baseline, true)
})
