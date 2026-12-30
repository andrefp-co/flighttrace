'use strict'
// Source integrity and route decisions are testable even without private XR data.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const release = path.resolve(__dirname, '../release91')
const manifest = require('../release91/merge.json')
const policy = require('../release91/additions/api/energy91.cjs')
test('91 release carries verified source additions and no private aircraft assets', () => {
  assert.ok(manifest.changes['r14-properties.js'])
  assert.ok(manifest.changes['r14-studio.js'])
  assert.ok(manifest.additions['tools/mesh91.py'])
  for (const [name, entry] of Object.entries(manifest.additions)) {
    assert.match(name, /^[A-Za-z0-9_./-]+\.(?:js|css|cjs|py|md|json)$/)
    assert.ok(!name.includes('..') && !path.isAbsolute(name) && !name.startsWith('data/'))
    const file = path.join(release, 'additions', name)
    const actual = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    assert.equal(actual, entry.sha256, name)
  }
  for (const item of Object.values(manifest.changes)) {
    for (const op of item.ops) {
      if (typeof op === 'string') {
        assert.doesNotMatch(op, /const seedData88 =|BEGIN PRIVATE KEY|data:application\/zip/)
      }
    }
  }
})
test('91 CPU preference changes only after two consistent, equal-work comparisons', () => {
  const readings = (samples) =>
    samples.map((joulesPerResult, i) => ({ mode: policy.order[i], operations: 8, joulesPerResult }))
  assert.equal(policy.preferReuse(readings([0.9, 1, 1, 0.91])), false)
  assert.equal(policy.preferReuse(readings([0.9, 1, 1, 1.1])), true)
  assert.equal(policy.preferReuse(readings([0, 1, 1, 0.8])), true)
})
