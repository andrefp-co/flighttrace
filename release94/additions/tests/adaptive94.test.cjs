'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const A = require('../adaptive94')
const B = require('../mesh-bound92')
const M = require('../r14-mesh')
const diagnostics = require('../docs/contact92.json')
let stock
test.before(async () => {
  const s = await M.load()
  stock = M.build(s, M.repairedEdits(s))
  assert.equal(stock.length, 96)
  assert.equal(
    stock.reduce((n, g) => n + g.pos.length / 9, 0),
    520842
  )
})
test('94 meets the requested P82 tolerance at the first sufficient field resolution', async () => {
  const legacy = await B.review(stock)
  for (const [targetMillionths, level, low, high, error] of [
    [56520, 0, 356384, 469424, 56520],
    [56519, 1, 367720, 466938, 49609],
    [49608, 2, 370101, 451231, 40565],
    [40564, 3, 371515, 444347, 36416],
  ]) {
    const stages = []
    const r = await A.review(stock, { targetMillionths, beforeLevel: (k) => stages.push(k) })
    assert.equal(r.status, 'pass', r.reason)
    assert.deepEqual(
      stages,
      Array.from({ length: level + 1 }, (_, i) => i)
    )
    assert.equal(r.level, level)
    assert.equal(r.rounds.length, level + 1)
    assert.equal(r.errorMillionths, error)
    assert.ok(error <= targetMillionths)
    assert.equal(r.lowerMillionths, low)
    assert.equal(r.upperMillionths, high)
    assert.ok(r.estimateMillionths - error <= low && r.estimateMillionths + error >= high)
    assert.equal(r.designRelease, 'hold')
    assert.equal(r.stressStatus, 'hold')
    for (const row of [...diagnostics.levels, diagnostics.fullDomain32]) {
      assert.ok(row.patchMeanMm >= r.lowerMm && row.patchMeanMm <= r.upperMm)
    }
    if (!level) {
      assert.equal(r.lowerExact, legacy.lowerExact)
      assert.equal(r.upperExact, legacy.upperExact)
    }
  }
  assert.deepEqual(await B.review(stock), legacy)
})
test('94 preserves the hold at unattainable accuracy and rejects invalid targets', async () => {
  const r = await A.review(stock, { targetMillionths: 36415 })
  assert.equal(r.status, 'hold')
  assert.equal(r.errorMillionths, 36416)
  assert.equal(r.level, 3)
  for (const targetMillionths of [0, -1, 5.5, 1e7, '37', Infinity, null]) {
    assert.equal((await A.review(stock, { targetMillionths })).status, 'hold')
  }
})
test('94 verifies the exact interval, rounding, metadata and requested accuracy', async () => {
  const r = await A.review(stock)
  assert.equal(r.status, 'pass')
  assert.equal(
    r.lowerExact,
    '414253332721047228454971106174509277343750/1115037482458279651822986933966987750349443'
  )
  assert.equal(
    r.upperExact,
    '1620165885816648216222768266472086501/3646180169352000000000000000000000000'
  )
  const [ln, ld] = r.lowerExact.split('/').map(BigInt)
  const [un, ud] = r.upperExact.split('/').map(BigInt)
  assert.equal(Number((ln * 1000000n) / ld), r.lowerMillionths)
  assert.equal(Number((un * 1000000n + ud - 1n) / ud), r.upperMillionths)
  assert(await A.certify(stock, JSON.parse(JSON.stringify(r))))
  await assert.rejects(A.certify(stock, r, { targetMillionths: 60000 }))
  const options = { targetMillionths: 60000 }
  const proof = await A.review(stock, options)
  for (const delta of [
    { stressStatus: 'pass' },
    { pressureMPa: 1 },
    { lowerExact: '0/1' },
    { errorMillionths: 1 },
    { rounds: [] },
    { reason: null },
    { unexpected: 1 },
  ]) {
    await assert.rejects(A.certify(stock, { ...proof, ...delta }, options))
  }
})
test('94 holds on altered P82, interrupted refinement and a mid-run edit', async () => {
  const k = stock.findIndex((p) => p.id === 'P82')
  const parts = stock.slice()
  const b = (parts[k] = structuredClone(stock[k]))
  assert.equal((await A.review(parts.slice(0, 95))).status, 'hold')
  assert.equal((await A.review(parts, { signal: AbortSignal.abort() })).status, 'hold')
  b.part.material = 'PLA'
  assert.equal((await A.review(parts)).status, 'hold')
  b.part.material = 'PETG'
  b.edit.omit = true
  assert.equal((await A.review(parts)).status, 'hold')
  b.edit.omit = false
  const ctl = new AbortController()
  const r = await A.review(parts, {
    signal: ctl.signal,
    beforeLevel: (i) => {
      if (i === 1) ctl.abort()
    },
  })
  assert.equal(r.status, 'hold')
  assert.equal(r.reason, 'Cancelled.')
  const changed = await A.review(parts, {
    beforeLevel: (i) => {
      if (i === 1) b.pos[0] += 0.01
    },
  })
  assert.equal(changed.status, 'hold')
  assert.equal((await A.review(parts)).status, 'hold')
})
