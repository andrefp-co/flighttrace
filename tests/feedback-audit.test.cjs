const test = require('node:test')
const assert = require('node:assert/strict')
const { auditFeedback } = require('../xr/feedback-audit.js')
const tol = { heightError: 1, speedError: 1, lateBank: 1, lateSlip: 1 }
const row = (key, patch = {}) => ({
  key, condition: 'fixture', planned: true, exposed: true, status: 'complete',
  heightError: -1, speedError: 1, lateBank: 0, lateSlip: 0, ...patch
})
test('aligns by scenario independent of order, retaining regressions and recoveries', () => {
  const a = [row('a'), row('b', { status: 'terrain' })]
  const b = [row('b'), row('a', { lateSlip: -1.01 })]
  const result = auditFeedback(a, b, tol)
  assert.deepEqual(result.regressed, ['a'])
  assert.deepEqual(result.recovered, ['b'])
  assert.equal(result.before.terrain, 1)
  assert.equal(result.after.tracked, 2)
  assert.equal(result.after.passed, 1)
})
test('stops and missed injections stay in the denominator', () => {
  const rows = [row('a', { status: 'model-limit', exposed: false }),
    row('b', { exposed: false }), row('c', { planned: false, exposed: false })]
  const { after } = auditFeedback(rows, rows, tol)
  assert.deepEqual(after, { total: 3, planned: 2, exposed: 0, complete: 2, terrain: 0,
    modelLimits: 1, tracked: 2, passed: 1 })
})
test('incomplete, nonfinite and mismatched evidence fails closed', () => {
  const r = row('a')
  for (const pair of [[[], []], [[r], []], [[r], [row('b')]], [[r,r], [r,r]],
      ...[{ lateSlip: NaN }, { speedError: null }, { lateBank: Infinity },
          { condition: 'other' }, { planned: false }, { status: 'unknown' }]
        .map(p => [[r], [row('a',p)]])])
    assert.throws(() => auditFeedback(...pair,tol))
  assert.throws(() => auditFeedback([r],[r],{}))
})
