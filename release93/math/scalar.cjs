// A local Math binding for a verified replay. No global changes or host math imports.
'use strict'
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const bytes = fs.readFileSync(require('node:path').join(__dirname, 'kernel.wasm'))
assert.equal(
  createHash('sha256').update(bytes).digest('hex'),
  'ec1baab6ec986d0560e2ec59bfbb43894a1ec38d2c82166f3863640c35e73cac'
)
const mod = new WebAssembly.Module(bytes)
assert.deepStrictEqual(WebAssembly.Module.imports(mod), [])
const wasm = new WebAssembly.Instance(mod).exports
const scalar = Object.create(Math)
for (const [name, fn] of Object.entries(wasm))
  if (typeof fn === 'function')
    Object.defineProperty(scalar, name, { value: name === 'pow' ? power : fn })
function power(base, exponent) {
  // Preserve integer witnesses exactly, including mixed-type errors.
  if (typeof base === 'bigint' || typeof exponent === 'bigint') return base ** exponent
  return wasm.pow(base, exponent)
}
// Scale before summing squares, including when inputs are very small.
Object.defineProperty(scalar, 'hypot', {
  value(...values) {
    const a = values.map((x) => Math.abs(x))
    if (a.includes(Infinity)) return Infinity
    const m = Math.max(0, ...a)
    if (!m) return m
    let total = 0,
      carry = 0
    for (const x of a) {
      const y = x / m,
        term = y * y - carry,
        next = total + term
      carry = next - total - term
      total = next
    }
    return m * Math.sqrt(total)
  },
})
assert.equal(scalar.pow(2, 4), 16)
assert.equal(scalar.pow(3n, 4n), 81n)
assert.equal(scalar.hypot(3, 4), 5)
assert.equal(scalar.cos(0), 1)
assert.equal(scalar.log(1), 0)
module.exports = Object.freeze(scalar)
