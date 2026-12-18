const test = require('node:test')
const assert = require('node:assert/strict')
const { nextCheck } = require('../studio-workspace.js')

test('the assembly link appears only for a visible board preview', () => {
  assert.equal(nextCheck(null, false)[2], 'circuitTab')
  assert.equal(nextCheck(null, true)[2], 'mlCad')
})

test('the workflow prioritizes board warnings and ignores intentional open pins', () => {
  const report = { warnings: 1, unassigned: 5, intentional: 4, air: 8 }
  assert.equal(nextCheck(report, true)[3], 'mlCheckTab')
  report.warnings = 0
  assert.equal(nextCheck(report, false)[3], 'mlPinsTab')
  report.intentional = 5
  assert.equal(nextCheck(report, true)[3], 'mlNetTab')
  report.air = 0
  assert.equal(nextCheck(report, true)[2], 'powerTab')
})
