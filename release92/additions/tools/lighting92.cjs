'use strict'
// Offline only. Derive from the original archive and unaccelerated renderer.
const M = require('../r14-mesh')
const { displayNormals } = require('../r14-cadview')
const { readFileSync, writeFileSync } = require('node:fs')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const output = __dirname + '/../data/lighting92.bin'
async function generate() {
  const src = await M.load(null, { precompute: false })
  const repaired = M.build(src, M.repairedEdits(src)).filter((g) => M.checked866(g))
  assert.equal(src.length, 96)
  assert.equal(repaired.length, 9)
  const bytes = Buffer.concat([...src, ...repaired].map((g) => Buffer.from(displayNormals(g))))
  const sha = createHash('sha256').update(bytes).digest('hex')
  console.log(bytes.length, sha)
  if (process.argv[2] === '--write') writeFileSync(output, bytes)
  else {
    assert.equal(process.argv[2], '--check', 'Use --write or --check')
    assert(readFileSync(output).equals(bytes), 'Offline lighting mismatch')
    assert.equal(sha, M.lightingDigest92, 'Review the new digest before updating the pin')
  }
}
generate().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
