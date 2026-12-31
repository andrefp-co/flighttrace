'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const H = require('../height-sources')
const near = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, a + ' vs ' + b)
const row = (r, cause) => r.rows.find((x) => x.cause === cause)

test('a bias shared by every source passes the cross-check and reaches the estimate in full', () => {
  const r = H.analyze({
    sources: [
      { name: 'lidar', sigmaM: 0.03, causes: ['ground surface and vegetation', 'lever arm'] },
      { name: 'radar', sigmaM: 0.05, causes: ['ground surface and vegetation'] },
    ],
    estimator: 'mean',
    gateM: 0.3,
    biasM: 0.1,
  })
  assert.ok(r.ok)
  const shared = row(r, 'ground surface and vegetation')
  assert.deepEqual(shared.affected, ['lidar', 'radar'])
  assert.equal(shared.outcome, 'undetectable')
  assert.equal(shared.residualM, 0)
  assert.equal(shared.flagProbability, null)
  assert.equal(shared.comparison, null)
  near(shared.errorM, 0.1)
  near(shared.errorAfterIsolationM, 0.1)
  assert.equal(r.verdict, 'shared cause declared')
  assert.deepEqual(r.undetectable, ['ground surface and vegetation'])
  assert.deepEqual(r.defeatedBy, ['ground surface and vegetation'])
  near(r.worstErrorM, 0.1)
  // The same size of bias on one source alone sits under the gate and halves in the mean.
  const single = row(r, 'lever arm')
  assert.equal(single.outcome, 'below gate')
  near(single.errorM, 0.05)
})
test('a vote isolates a minority fault and sides with a faulty majority', () => {
  const sources = [
    { name: 'baro', causes: ['static pressure field'] },
    { name: 'lidar', causes: ['ground surface', 'attitude'] },
    { name: 'radar', causes: ['ground surface', 'attitude'] },
  ]
  const r = H.analyze({ sources, estimator: 'median', gateM: 0.3, biasM: 1 })
  assert.equal(row(r, 'static pressure field').outcome, 'isolable')
  near(row(r, 'static pressure field').errorAfterIsolationM, 0)
  const majority = row(r, 'ground surface')
  assert.equal(majority.outcome, 'majority affected')
  near(majority.errorM, 1)
  near(majority.errorAfterIsolationM, 1)
  assert.deepEqual(r.sharedCauses, ['ground surface', 'attitude'])
  // The vote follows the two affected sources, so the whole bias reaches the estimate.
  assert.deepEqual(r.undetectable, [])
  assert.deepEqual(r.defeatedBy, ['ground surface', 'attitude'])
  // Below the gate the same majority still carries the bias through, without any flag.
  const small = H.analyze({ sources, estimator: 'median', gateM: 0.3, biasM: 0.1 })
  assert.equal(row(small, 'ground surface').outcome, 'below gate')
  assert.deepEqual(small.defeatedBy, ['ground surface', 'attitude'])
  // Two against two cannot be resolved by comparison alone.
  const four = H.analyze({
    sources: [...sources, { name: 'gnss', causes: ['static pressure field'] }],
    gateM: 0.3,
    biasM: 1,
  })
  assert.equal(row(four, 'ground surface').outcome, 'ambiguous')
})
test('weights set how far a single fault moves a weighted estimate', () => {
  const r = H.analyze({
    sources: [
      { name: 'a', weight: 3, causes: ['a only'] },
      { name: 'b', weight: 1, causes: ['b only'] },
    ],
    estimator: 'weighted',
    gateM: 0.5,
    biasM: -0.2,
  })
  near(row(r, 'a only').errorM, -0.15)
  near(row(r, 'b only').errorM, -0.05)
  assert.equal(r.verdict, 'no shared cause declared')
  assert.match(r.notes.join(' '), /not evidence that the sources are independent/)
})
test('detection probability follows the normal distribution of the difference', () => {
  near(H.phi(0), 0.5, 1e-7)
  near(H.phi(1.959964), 0.975, 2e-7)
  near(H.phi(-1), 0.158655254, 2e-7)
  const r = H.analyze({
    sources: [
      { name: 'a', sigmaM: 0.03, causes: ['a only'] },
      { name: 'b', sigmaM: 0.04, causes: [] },
    ],
    gateM: 0.1,
    biasM: 0.1,
  })
  // The difference has sigma 0.05 and mean 0.1, so the gate at 0.1 trips half the time.
  near(row(r, 'a only').flagProbability, 0.5 + H.phi(-4), 1e-6)
  // With no fault the same gate sits two sigma out on each side.
  near(row(r, 'a only').falseAlarmProbability, 2 * H.phi(-2), 1e-9)
  assert.deepEqual(row(r, 'a only').comparison, ['a', 'b'])
  // The quietest healthy source is chosen for the comparison, whatever the order.
  const three = H.analyze({
    sources: [
      { name: 'noisy', sigmaM: 0.5, causes: [] },
      { name: 'faulty', sigmaM: 0.03, causes: ['x'] },
      { name: 'quiet', sigmaM: 0.04, causes: [] },
    ],
    gateM: 0.1,
    biasM: 0.1,
  })
  assert.deepEqual(row(three, 'x').comparison, ['faulty', 'quiet'])
  near(row(three, 'x').flagProbability, 0.5 + H.phi(-4), 1e-6)
})
test('bad declarations are refused', () => {
  assert.match(
    H.analyze({ sources: [{ name: 'a', causes: [] }], gateM: 1, biasM: 1 }).reason,
    /two/
  )
  const two = [
    { name: 'a', causes: [] },
    { name: 'a', causes: [] },
  ]
  assert.match(H.analyze({ sources: two, gateM: 1, biasM: 1 }).reason, /unique/)
  two[1].name = 'b'
  assert.match(H.analyze({ sources: two, gateM: 0, biasM: 1 }).reason, /gateM/)
  assert.match(H.analyze({ sources: two, gateM: 1, biasM: 0 }).reason, /biasM/)
  assert.match(
    H.analyze({ sources: [{ name: 'a' }, { name: 'b', causes: [] }], gateM: 1, biasM: 1 }).reason,
    /causes/
  )
  assert.ok(H.typical.lidar.includes('ground surface and vegetation'))
})
