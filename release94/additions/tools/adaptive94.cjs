'use strict'
const assert = require('node:assert/strict')
const M = require('../r14-mesh')
const A = require('../adaptive94')
async function run() {
  const args = process.argv.slice(2)
  const goal = args.length ? Number(args[0]) : 37000
  assert(
    args.length <= 1 && Number.isSafeInteger(goal) && goal > 0 && goal <= 1000000,
    'Usage: node tools/adaptive94.cjs [positive integer millionths up to 1000000]'
  )
  const raw = await M.load()
  const parts = M.build(raw, M.repairedEdits(raw))
  const triangles = parts.reduce((sum, p) => sum + p.pos.length / 9, 0)
  assert.equal(parts.length, 96)
  assert.equal(triangles, 520842)
  const report = await A.review(parts, { targetMillionths: goal })
  if (report.status === 'pass') assert(await A.certify(parts, report, { targetMillionths: goal }))
  else process.exitCode = 2
  console.log(JSON.stringify({ parts: parts.length, triangles, report }, null, 2))
}
run().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
