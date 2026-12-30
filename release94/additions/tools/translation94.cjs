'use strict'
// Isolated CPU path. These timings exclude geometry loading, drawing,
// full simulation, section checks and cross-version comparisons.
const { performance } = require('node:perf_hooks')
const assert = require('node:assert/strict')
const M = require('../r14-mesh')
const A = require('../apply94')
const P = require('../r14-properties')
const G = require('../geometry88')
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
async function run() {
  const parts = await M.load()
  const repair = M.repairedEdits(parts)
  assert.equal(parts.length, 96)
  const cases = parts.map((g) => [g, M.validate(g, { ...repair[g.id], move: [0, 0, 1] })])
  for (const [g, e] of cases) {
    const { normal, ...ref } = M.apply(g, e),
      candidate = A.apply(M, g, e)
    assert.ok(normal instanceof Float32Array)
    assert.deepEqual(candidate, ref, g.id)
    assert.deepEqual(P.partMass(candidate), P.partMass(ref), g.id)
  }
  const measurements = []
  for (const capture of [false, true]) {
    const one = (fast) => {
      let count = 0
      const t = performance.now()
      for (const [g, e] of cases) {
        const v = fast ? A.apply(M, g, e) : M.apply(g, e)
        if (capture) {
          P.capture93(v)
          G.capture93(v)
        }
        count += v.pos.length / 9
      }
      const ms = performance.now() - t
      assert.equal(count, 520842)
      return ms
    }
    one(false)
    one(true)
    const rounds = []
    for (let i = 0; i < 11; i++) {
      const reverse = !!(i % 2)
      const a = one(reverse),
        b = one(!reverse)
      rounds.push(reverse ? { refMs: b, fastMs: a } : { refMs: a, fastMs: b })
    }
    const refMs = median(rounds.map((r) => r.refMs))
    const fastMs = median(rounds.map((r) => r.fastMs))
    measurements.push({
      capture,
      refMs,
      fastMs,
      ratio: refMs / fastMs,
      wins: rounds.filter((r) => r.fastMs < r.refMs).length,
      rounds,
    })
  }
  console.log(
    JSON.stringify(
      {
        parts: parts.length,
        triangles: 520842,
        moveMm: [0, 0, 1],
        node: process.version,
        OS: process.platform,
        arch: process.arch,
        measurements,
      },
      null,
      2
    )
  )
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
