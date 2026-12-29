'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const { review, certify } = require('../api/mesh91.cjs')
const { spawnSync } = require('node:child_process')
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const ok =
  spawnSync(python, ['-B', '-s', '-c', 'import numpy, scipy'], { timeout: 12000 }).status === 0

test('91 P82 holds cancellation, oversized recipes, omitted parts and rotated unsupported parts', async () => {
  assert.equal((await review('{}')).status, 'hold')
  assert.equal((await review('x'.repeat(524289))).status, 'hold')
  const s = await M.load()
  const d = { name: 'XR-AHE-1', edits: M.repairedEdits(s), equipment: P.defaults() }
  const c = new AbortController()
  c.abort()
  assert.equal((await review(M.stringify(d, s), { signal: c.signal })).status, 'hold')
  for (const edit of [{ omit: true }, { rot: [0, 0, 1] }]) {
    d.edits.P82 = edit
    const r = await review(M.stringify(d, s))
    assert.equal(r.status, 'hold')
    assert.equal(r.designRelease, 'hold')
  }
})

test(
  '91 independent P82 equilibrium, two refinement comparisons, isolated cache and rejection of inconsistent summaries',
  { skip: !ok && 'SciPy and NumPy required', timeout: 60000 },
  async () => {
    const s = await M.load()
    const d = { name: 'XR-AHE-1', edits: M.repairedEdits(s), equipment: P.defaults() }
    const p = M.build(s, d.edits)
    assert.equal(p.length, 96)
    assert.equal(
      p.reduce((a, x) => a + x.pos.length / 9, 0),
      520842,
    )
    const raw = M.stringify(d, s)
    const start = performance.now()
    const pending = review(raw)
    assert.equal((await review(raw)).status, 'hold')
    const r = await pending
    const cold = performance.now() - start
    assert.equal(r.status, 'pass', r.reason)
    assert.equal(r.method, 'solve')
    assert.equal(r.stressStatus, 'hold')
    assert.equal(r.designRelease, 'hold')
    assert.ok(r.levels.length >= 4)
    assert.ok(r.changePct < 0.5)
    assert.ok(Math.abs(r.maxDisplacementMm - 0.388) < 0.002)
    assert.ok(Math.abs(r.midBottomMm - 0.384) < 0.003)
    assert.ok(Math.abs(r.gaugeStressMPa - 0.364) < 0.003)
    const field = { volumeMm3: r.volumeMm3, maxDisplacementMm: r.baselineMm }
    for (const mutate of [
      (x) => x.levels.pop(),
      (x) => (x.levels.at(-1).relativeWorkGap = 0.1),
      (x) => (x.levels.at(-1).changesPct.maxDisplacementMm = 1),
      (x) => x.levels[0].volumeMm3++,
      (x) => (x.levels.at(-1).independentResidualN = NaN),
      (x) => x.maxDisplacementMm++,
      (x) => (x.designRelease = 'pass'),
      (x) => (x.levels.at(-1).layers = 1),
    ]) {
      const q = structuredClone(r)
      mutate(q)
      assert.throws(() => certify(q, field))
    }
    const keep = r.maxDisplacementMm
    r.maxDisplacementMm = 500
    r.levels[0].maxDisplacementMm = 500
    d.edits.P26 = { move: [0, 0, 1] }
    const before = performance.now()
    const hit = await review(M.stringify(d, s))
    const warm = performance.now() - before
    assert.equal(hit.status, 'pass', hit.reason)
    assert.equal(hit.method, 'reuse')
    assert.equal(hit.maxDisplacementMm, keep)
    assert.ok(hit.levels[0].maxDisplacementMm < 1)
    d.edits.P82 = { rot: [0, 0, 1] }
    assert.equal((await review(M.stringify(d, s))).status, 'hold')
    console.log(
      JSON.stringify({
        coldMs: cold,
        warmMs: warm,
        changePct: r.changePct,
        maxDisplacementMm: keep,
      }),
    )
  },
)
