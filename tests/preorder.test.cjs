'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { orderChecks, compareFiles, describe, summary } = require('../quote')
const L = require('../layout')
const R = require('../review-board')
const make = () => {
  const project = structuredClone(require('../teton-project.json'))
  project.workspace.multilayer = L.example()
  return project
}
test('Preorder separates layout findings from project power and firmware checks', () => {
  const project = make(),
    board = project.workspace.multilayer
  const reviewed = orderChecks(R.inspect(project))
  assert.equal(reviewed.layout.level, 'Result')
  assert.deepEqual(
    reviewed.issues.map((x) => x.id),
    ['power']
  )
  assert.ok(reviewed.pending.some((x) => x.id === 'feeds' && x.level === 'Missing'))
  assert.ok(reviewed.results.some((x) => x.id === 'monitor'))
  delete board.parts[0].openPins
  assert.equal(orderChecks(R.inspect(project)).layout.level, 'Review')
  board.routes = []
  const interrupted = orderChecks(R.inspect(project))
  assert.equal(interrupted.issues[0].id, 'pcb')
  assert.match(interrupted.layout.evidence, /open connections/)
  board.thickness = 0.01
  assert.equal(orderChecks(R.inspect(project)).layout.level, 'Blocker')
  assert.throws(() => orderChecks({ findings: [] }))
})
test('Preorder compares copper, placements and connections, tolerating text transport differences', () => {
  const project = make(),
    b = project.workspace.multilayer
  const before = L.files(b)
  assert.ok(compareFiles(before, {}).every((row) => row.state === 'Missing'))
  const alt = {
    ...before,
    'components.csv': '\uFEFF' + before['components.csv'].replaceAll('\r\n', '\n') + '\n',
  }
  assert.ok(compareFiles(before, alt).every((row) => row.state === 'Match'))
  b.routes = []
  let diff = compareFiles(before, L.files(b))
  assert.deepEqual(
    diff.map((row) => row.state),
    ['Different', 'Match', 'Match']
  )
  b.parts[0].r = 1
  b.parts[0].nets[1] = 'ALT'
  diff = compareFiles(before, L.files(b))
  assert.deepEqual(
    diff.map((row) => row.state),
    ['Different', 'Different', 'Different']
  )
  assert.equal(diff[1].line, 2)
  assert.equal(diff[2].line, 2)
  const brief = describe({
    reference: 'Private',
    service: 'Bare PCB',
    quantity: 5,
    finish: 'ENIG',
    sourcing: 'None',
    board: summary(project),
  })
  assert.doesNotMatch(brief, /ALT|STM32|Power|layout.json|connections.csv|components.csv/)
})
