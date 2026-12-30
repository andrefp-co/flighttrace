'use strict'
// Fresh-process desktop preparation. Uses the common renderer implementation
// on both paths. Excludes launching Node, drawing on the GPU and output hashing.
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
async function trial(root) {
  const t = performance.now()
  const M = globalThis.R14Mesh = require(path.join(root, 'r14-mesh'))
  const P = require(path.join(root, 'r14-properties'))
  const { displayNormals } = require('../r14-cadview')
  const sources = await M.load(null, { lighting92: true })
  P.compute(sources, P.defaults())
  const d = { edits: M.repairedEdits(sources), equipment: P.defaults(), name: 'XR-AHE-1' }
  const parts = M.build(sources, d.edits)
  P.compute(parts, d.equipment, d)
  const before = performance.now()
  const blocks = parts.map(displayNormals)
  const stop = performance.now()
  assert.equal(blocks.length, 96)
  assert.equal(blocks.reduce((n, b) => n + b.length, 0), 520842 * 9)
  const digest = createHash('sha256')
  for (const block of blocks) digest.update(block)
  console.log(JSON.stringify({ totalMs: stop - t, shadingMs: stop - before, digest: digest.digest('hex') }))
}
function run(prior) {
  const rows = []
  const roots = { 90: path.resolve(prior), 92: path.resolve(__dirname, '..') }
  for (let i = 0; i < 8; i++) {
    for (const version of i % 2 ? [92, 90] : [90, 92]) {
      const sample = JSON.parse(execFileSync(process.execPath, [__filename, '--trial', roots[version]]))
      rows.push({ version, ...sample })
      assert.equal(sample.digest, rows[0].digest)
    }
  }
  const medians = {}
  for (const version of [90, 92]) {
    medians[version] = {}
    for (const key of ['totalMs', 'shadingMs']) {
      const v = rows.filter(r => r.version === version).map(r => r[key]).sort((a, b) => a - b)
      medians[version][key] = (v[3] + v[4]) / 2
    }
  }
  console.log(JSON.stringify({ medians, rows }, null, 2))
}
if (process.argv[2] === '--trial') trial(process.argv[3]).catch(e => { console.error(e); process.exitCode = 1 })
else run(process.argv[2])
