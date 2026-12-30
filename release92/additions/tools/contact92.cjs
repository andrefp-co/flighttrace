'use strict'
// Use the pinned 96-part assembly, independent of any open Studio document.
const M = require('../r14-mesh')
const bound = require('../mesh-bound92')
const assert = require('node:assert/strict')

async function main() {
  const stock = await M.load()
  const parts = M.build(stock, M.repairedEdits(stock))
  assert.equal(parts.length, 96)
  assert.equal(
    parts.reduce((n, g) => n + g.pos.length / 9, 0),
    520842
  )
  const r = await bound.review(parts)
  assert.equal(r.status, 'pass', r.reason)
  assert.ok(bound.certify(r))
  const study = require('../docs/contact92.json')
  const n = Math.round(study.levels.at(-1).patchMeanMm * 1e6)
  assert.equal(bound.errorMillionths(n), 87763)
  console.log(JSON.stringify(r, null, 2))
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
