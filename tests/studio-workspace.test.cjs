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

test('the guided workflow follows the current document without requiring a PCB', () => {
  assert.equal(nextCheck(null, false, 'modelTab')[2], 'drawingTab')
  assert.equal(nextCheck(null, false, 'powerTab')[2], 'monitorTab')
  assert.equal(nextCheck(null, false, 'flyTab')[2], 'validateRun')
  assert.equal(nextCheck(null, true, 'modelTab')[2], 'mlCad')
  assert.equal(nextCheck({ warnings: 1 }, false, 'flyTab')[3], 'mlCheckTab')
})
