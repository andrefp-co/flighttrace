const test = require('node:test'),
  assert = require('node:assert/strict')
const { geometry, spectrum } = require('../kernel')
test('calibrated one-sided Hann amplitudes and frequency limits', () => {
  const time = Array.from({ length: 256 }, (_, i) => i / 128),
    values = time.map((t) => 3 + 2 * Math.sin(16 * Math.PI * t))
  const s = spectrum({ time, values })
  assert.ok(Math.abs(s.mean - 3) < 1e-8 && Math.abs(s.rms - Math.sqrt(11)) < 1e-8)
  assert.ok(Math.abs(s.bins[16] - 2) < 1e-8)
  assert.equal(s.bins.length, 129)
  time[30] += 0.002
  assert.equal(spectrum({ time, values }).bins, undefined)
  assert.throws(() => spectrum({ time: [1, 1], values: [1, 2] }))
})
test('3D board inspection assigns substrate, parts and surface copper without dropping faces', () => {
  const L = require('../layout'),
    b = require('../router').coupon(),
    board = { ...L.mesh(b), parts: b.parts.map((p) => p.ref) }
  const output = geometry({ board })
  assert.equal(
    output.reduce((s, g) => s + g.p.length / 3, 0),
    board.index.length
  )
  assert.deepEqual(
    output.map((g) => g.id),
    [-1, 0, 1, -2]
  )
})
