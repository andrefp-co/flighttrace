const test = require('node:test')
const assert = require('node:assert/strict')
const { evaluate } = require('../coach')
const bus = {
  run: 1,
  monitor: 10,
  threshold: 22,
  limit: 2.2,
  offline: 0,
  cut: 0,
  flags: 199,
  over: 0.087,
  under: 0,
}
test('a changed test cannot earn an electrical improvement', () => {
  const compare = (patch) =>
    evaluate('Electrical', bus, { ...bus, over: 0, flags: 0, ...patch }).grade
  assert.equal(compare({}), 'Improved')
  assert.equal(compare({ limit: 3 }), 'Review')
  assert.equal(compare({ monitor: 11 }), 'Review')
  assert.equal(compare({ run: 2 }), 'Recorded')
  assert.equal(compare({ cut: 1 }), 'Trade-off')
})
test('a lighter CAD assembly needs a target and complete mass data', () => {
  const a = { mass: 12, parts: 2, missing: 0 }
  const compare = (budget, patch) =>
    evaluate('CAD', { ...a, budget }, { ...a, budget, mass: 9, ...patch }).grade
  assert.equal(compare(null), 'Recorded')
  assert.equal(compare(10), 'Improved')
  assert.equal(compare(10, { mass: 13 }), 'Setback')
  assert.equal(compare(10, { missing: 1 }), 'Review')
  assert.equal(compare(10, { parts: 1 }), 'Recorded')
})
test('board checks distinguish routing gains from disconnects', () => {
  const a = { air: 2, pins: 1, open: 0, parts: 2, scope: 1, errors: 0 }
  const compare = (patch) => evaluate('PCB', a, { ...a, air: 0, ...patch }).grade
  assert.equal(compare({}), 'Improved')
  assert.equal(compare({ scope: 2 }), 'Review')
  assert.equal(compare({ open: 1 }), 'Review')
  assert.equal(compare({ errors: 1 }), 'Trade-off')
})
test('separate error recovery from first success', () => {
  for (const domain of ['Code', 'Bench', 'Sketch']) {
    const a = domain === 'Sketch' ? { problem: 'Axis crosses' } : { error: 'bad input' }
    assert.equal(evaluate(domain, null, a).grade, 'Review')
    assert.equal(evaluate(domain, a, {}).grade, 'Improved')
    assert.equal(evaluate(domain, null, {}).grade, 'Recorded')
  }
  assert.equal(evaluate('Flight', null, { low: 3, stalls: 1 }).grade, 'Review')
})
