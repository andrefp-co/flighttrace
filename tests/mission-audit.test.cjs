const { test } = require('node:test')
const assert = require('node:assert/strict')
const { audit, paired } = require('../xr/mission-audit.js')
function example() {
  return {
    runwayM: 100,
    requestedLidarW: 20,
    requestedRecorderW: 7,
    pack: { volts: 20, amps: 40, wh: 60, reserve: 20 },
    power: {
      rails: [
        { key: 'recorder', W: 7 },
        { key: 'lidar', W: 20 },
      ],
      activeFans: 2,
      bridgeHotC: 52,
      control: true,
      survey: true,
    },
    result: {
      end: 'Roll complete',
      liftoffX_m: 75,
      rollout_m: 100,
      peakA: 40,
      minBus_V: 16,
      Wh: 48,
    },
  }
}
test('completed trace stays on hold even at the boundary', () => {
  assert.deepEqual(audit(example()), { complete: true, runwayM: 100, flags: [], release: 'HOLD' })
})
test('reports concurrent overruns even after stopping', () => {
  const x = example()
  Object.assign(x.result, { rollout_m: 101, peakA: 41, minBus_V: 15, Wh: 49 })
  Object.assign(x.power, { activeFans: 1, bridgeHotC: 80 })
  x.power.rails[1].W = 10
  assert.deepEqual(audit(x).flags, [
    'lidar shortfall',
    'one cooling path',
    'fuse screen',
    'landing distance',
    'current ceiling',
    'voltage floor',
    'energy reserve',
  ])
})
test('preflight stops retain their cause and require no invented metrics', () => {
  const x = example()
  x.result = { end: 'control rejected' }
  x.power.activeFans = 0
  assert.deepEqual(audit(x).flags, ['cooling lost', 'control rejected'])
})
test('malformed evidence fails closed', () => {
  const x = example()
  delete x.result.Wh
  assert.throws(() => audit(x), /Wh/)
  x.power.rails.push(x.power.rails[0])
  assert.throws(() => audit(x), /duplicate/)
  assert.throws(() => audit({ ...example(), runwayM: NaN }))
})
test('reordering, offsets and non-equivalent inputs', () => {
  const a = [
      [1, true],
      [2, false],
      [3, true],
      [4, false],
    ],
    b = [
      [3, true],
      [2, true],
      [1, false],
      [4, false],
    ]
  const compare = (y) =>
    paired(
      a,
      y,
      (r) => String(r[0]),
      (r) => r[1]
    )
  assert.deepEqual(compare(b), { recovered: ['2'], regressed: ['1'], both: ['3'], neither: ['4'] })
  assert.throws(() => compare(b.slice(1)))
  assert.throws(() => compare([...b.slice(1), [5, false]]))
  assert.throws(() => compare([...b.slice(1), [1, true]]))
  assert.throws(() => compare([...b.slice(1), [3, 1]]))
})
