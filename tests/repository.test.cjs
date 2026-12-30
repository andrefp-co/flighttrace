'use strict'
// GitHub Pages publishes this branch as it is. With Jekyll on, the formulas in the
// release notes are parsed as Liquid tags and the deployment fails.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

test('GitHub Pages serves the repository as static files without Jekyll', () => {
  assert.ok(fs.existsSync(path.resolve(__dirname, '../.nojekyll')))
})
