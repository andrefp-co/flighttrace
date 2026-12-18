'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const Distribution = require('../distribution')
const Compute = require('../compute')

test('a feed at maximum transfer still simulates alongside a tripped branch', () => {
  const config = {
    ...Distribution.defaults,
    route: 'manual',
    rail: 3.3,
    length: 0,
    contact: 90,
    limit: 50,
  }
  const feed = Distribution.solve(config, 30.25)
  const tripped = Distribution.solve({ ...config, limit: 1 }, 15.3)
  assert.equal(feed.loss, 30.25)
  assert.equal(tripped.cut, 15.3)
  const simulate = (loss) =>
    Compute.circuit(
      { ...Compute.defaults, boards_w: 30.25 + 15.3, branch_loss_w: loss, cut_w: tripped.cut },
      [{ t: 0, bank: 0 }],
      Compute.firmware
    ).data[0]
  const sample = simulate(feed.loss)
  assert.equal(sample.online, 1)
  assert.equal(sample.unserved_w, 15.3)
  assert.ok(sample.branch_loss_w <= sample.boards_w - sample.cut_w)
  assert.ok(Math.abs(sample.branch_loss_w - feed.loss) < 1e-12)
  for (const loss of [feed.loss + 1e-8, -1e-14, NaN, Infinity])
    assert.throws(() => simulate(loss), /Invalid branch power/)
})
