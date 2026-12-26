'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { compare } = require('../revision87')
test('Revision 87 compares every nested property and signed zero without rounding', () => {
  const r = {
    f: [{ x: 1, y: 0, z: -0 }, { x: undefined }],
    ids: ['f'],
    verified: true,
    source: null,
  }
  assert.deepEqual(compare(r, structuredClone(r)), { numbers: 3, values: 7 })
  for (const change of [
    (x) => (x.f[0].x += Number.EPSILON),
    (x) => (x.f[0].z = 0),
    (x) => delete x.f[1].x,
    (x) => x.ids.push('unexpected'),
    (x) => (x.f[1].value = 0),
    (x) => (x.verified = false),
    (x) => (x.f[1].x = NaN),
    (x) => (x.source = 'null'),
    (x) => (x.ids = new Set(['f'])),
  ]) {
    const a = structuredClone(r)
    change(a)
    assert.throws(() => compare(a, r), /revision/)
  }
  assert.throws(() => compare({ x: Infinity }, { x: Infinity }), /non-finite/)
})
test('Revision 87 rejects a missing configuration and a sparse result', () => {
  assert.throws(() => compare({ controls: [undefined] }, { controls: new Array(1) }))
  assert.throws(() => compare({}, { value: undefined }))
  assert.throws(() => compare({ v: 1 }, { v: '1' }))
})
