'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const S = require('../api/sections90.cjs')
const Survey = require('../api/survey90.cjs')
const M = require('../r14-mesh'),
  P = require('../r14-properties')
const Direct = require('../section87')
test('Verified half-open span intervals detect both false hits and missing triangles', () => {
  const p = [
    {
      id: 'wing',
      pos: Float32Array.from([
        0,
        -800,
        0,
        10,
        800,
        1,
        20,
        -800,
        5,
        0,
        -0,
        0,
        20,
        0,
        10,
        0,
        2 ** -149,
        0,
      ]),
    },
  ]
  const s = Float32Array.from({ length: 32 }, (_, i) => i - 15)
  const snap = S.capture(p),
    v = S.cpu(snap.y, s)
  const output = S.checked(snap, s, v)
  assert.equal(v[1], 15 | (16 << 8))
  assert.equal(
    S.compare(
      output,
      Array.from(s, (y) => Direct.full(p, y))
    ),
    132
  )
  for (const change of [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 16 | (16 << 8)],
    [1, 65535],
  ]) {
    const tampered = v.slice()
    tampered[change[0]] = change[1]
    assert.throws(() => S.checked(snap, s, tampered), /interval/)
  }
  assert.throws(() => S.capture([...p, ...p]), /duplicate/)
  const unsafe = s.slice()
  unsafe[4] = unsafe[3]
  assert.throws(() => S.checked(snap, unsafe, v), /increasing/)
  p[0].pos[4] = NaN
  assert.throws(() => S.capture(p), /invalid/)
  assert.equal(S.checked(snap, s, v).coordinates, 132)
})
test('96-part XR. Every 32-plane endpoint equals the full reference before and after P26 moves', async () => {
  const s = await M.load(),
    edits = M.repairedEdits(s),
    stations = S.standard()
  const results = []
  for (const changed of [false, true]) {
    if (changed) edits.P26 = { ...edits.P26, move: [0, 0, 1] }
    const parts = M.build(s, edits),
      start = performance.now(),
      snapshot = S.capture(parts)
    const r = S.checked(snapshot, stations, S.cpu(snapshot.y, stations)),
      next = performance.now()
    const controls = Array.from(stations, (y) => Direct.full(parts, y))
    const end = performance.now()
    assert.equal(snapshot.triangles, 520842)
    assert.equal(snapshot.parts, 96)
    assert.equal(r.segments, 86025)
    assert.equal(S.compare(r, controls), 344100)
    results.push(r.results.find((v) => v.yMm === 350.5).values)
    console.log(
      JSON.stringify({
        changed,
        coordinates: r.coordinates,
        indexedIncludingCaptureMs: next - start,
        fullMs: end - next,
      })
    )
  }
  assert.notDeepEqual(results[0], results[1])
})
test('Survey rejects stale context, holds unsupported requests and handles one job at a time', async () => {
  const s = await M.load()
  const raw = M.stringify(
    { name: 'XR-AHE-1', edits: M.repairedEdits(s), equipment: P.defaults() },
    s
  )
  try {
    assert.equal((await Survey.review(raw, { signal: AbortSignal.abort() })).status, 'hold')
    assert.equal((await Survey.review('x'.repeat(524289))).status, 'hold')
    assert.equal((await Survey.review(raw.replace(M.sourceHash, '0'.repeat(64)))).status, 'hold')
    const active = Survey.review(raw)
    assert.equal((await Survey.review(raw)).status, 'hold')
    const result = await active
    assert.equal(result.status, 'pass')
    assert.equal(result.results.length, 32)
    assert.equal(result.coordinates, 344100)
    assert.ok(result.results.every((x) => !Object.hasOwn(x, 'values')))
  } finally {
    Survey.close()
  }
})
