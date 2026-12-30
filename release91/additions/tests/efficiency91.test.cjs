'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const survey = require('../api/survey90.cjs')
const { create } = require('../power89')

test('91 economy mode caps Mac draws and waits for sustained thermal recovery', () => {
  const mac = create({ mac: true, economy: true })
  assert.equal(mac.fps(), 15)
  assert.equal(mac.fps('30'), 30)
  assert.equal(create({ economy: true }).fps(), 30)
  mac.observe({ level: 'fair' }, 10)
  assert.equal(mac.fps(), 12)
  mac.observe({ level: 'nominal', lowPower: true }, 20)
  assert.equal(mac.fps(), 12)
  mac.observe({ level: 'critical' }, 30)
  assert.equal(mac.fps('60'), 0)
  for (let i = 0; i < 3; ++i) {
    mac.observe({ level: 'nominal' }, 5000 + 5000 * i)
    assert.equal(mac.blocked(), i < 2)
  }
  assert.ok(mac.fps() <= 15)
})

test('91 section survey retains two exact local recipes, protects previous results and bypasses on demand', async () => {
  process.env.FLIGHTTRACE_BENCH_91 = '1'
  process.env.FLIGHTTRACE_NO_METAL = '1'
  const src = await M.load()
  const design = { name: 'XR-AHE-1', edits: M.repairedEdits(src), equipment: P.defaults() }
  const raw = M.stringify(design, src)
  const at = (n) => {
    const d = structuredClone(design)
    d.edits.P26 = { ...d.edits.P26, move: [0, 0, n] }
    return M.stringify(d, src)
  }
  const check = async (body, expected, fresh = false) => {
    const { method, reason, ...data } = await survey.review(body, { fresh })
    assert.equal(method, expected, reason)
    assert.equal(data.status, 'pass')
    return data
  }
  try {
    const value = await check(raw, 'solve')
    const backup = structuredClone(value)
    value.results.length = 0
    const other = await check(at(1), 'solve')
    assert.deepEqual(await check(raw, 'reuse'), backup)
    assert.deepEqual(await check(at(1), 'solve', true), other)
    assert.deepEqual(await check(at(2), 'solve'), await check(at(2), 'solve', true))
    assert.deepEqual(await check(at(1), 'solve'), other)
    assert.equal((await survey.review(at(1), { signal: AbortSignal.abort() })).status, 'hold')
    assert.equal((await survey.review(raw.replace(M.sourceHash, '1'.repeat(64)))).status, 'hold')
    assert.deepEqual(await check(raw, 'solve'), backup)
  } finally {
    survey.close()
  }
})

test('91 sealed repairs detect a modified last word and handle nonzero byte offsets', async () => {
  const src = await M.load()
  const repaired = M.build(src, M.repairedEdits(src)).filter(M.checked866)
  assert.equal(repaired.length, 9)
  for (const g of repaired) {
    const p = g.pos
    const view = new Float32Array(p.length + 2).subarray(1, p.length + 1)
    view.set(p)
    g.pos = view
    assert.equal(M.checked866(g), true)
    view[view.length - 1] = NaN
    assert.throws(() => M.checked866(g), /mesh changed/)
    g.pos = p
  }
})
