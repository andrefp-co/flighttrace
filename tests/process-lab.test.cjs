const { test } = require('node:test')
const assert = require('node:assert/strict')
const { solve, defaults } = require('../process-lab')
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b)
test('steady mixer conserves mass, solute and sensible energy', () => {
  const result = solve(defaults)
  close(result.rate, 0.5)
  close(result.solute, 0.012)
  close(result.concentration, 2.4)
  close(result.temperature, (0.4 * 15 * 4.18 + 0.1 * 65 * 3.8) / (0.4 * 4.18 + 0.1 * 3.8))
  close(result.residualW, 0)
  close(result.additionalKW, 11.78)
  const a = defaults.slice()
  a[8] = result.requiredKW
  close(solve(a).temperature, a[9])
  close(solve(a).additionalKW, 0)
})
test('one stream, signed duty and a dimensionally invalid input', () => {
  const a = [1, 50, 4, 3, 0, 60, 4, 2, -120, 15]
  close(solve(a).temperature, 20)
  close(solve(a).additionalKW, -20)
  close(solve(a).concentration, 3)
  for (const [i, value] of [
    [0, 0],
    [0, -1],
    [1, -273.15],
    [3, 101],
    [6, 0],
    [3, NaN],
    [8, Infinity],
    [9, '20'],
  ]) {
    const b = a.slice()
    b[i] = value
    assert.throws(() => solve(b))
  }
})
