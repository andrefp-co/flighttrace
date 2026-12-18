'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const R = require('../review-board')
const Teton = require('../teton-project.json')
const fixture = () => structuredClone(Teton)
const finding = (report, id) => report.findings.find((f) => f.id === id)

test('Teton supply replay, proposals and independent copy preserve settings and evidence', () => {
  const p = fixture()
  const report = R.inspect(p)
  assert.equal(report.metrics.samples, 601)
  assert.equal(report.metrics.exceptions, 199)
  assert.ok(Math.abs(report.metrics.firstS - 13.2) < 1e-8)
  assert.ok(Math.abs(report.metrics.peakA - 2.28715) < 1e-5)
  assert.equal(finding(report, 'power').level, 'Blocker')
  assert.equal(finding(report, 'monitor').level, 'Result')
  assert.equal(finding(report, 'validation').level, 'Missing')
  assert.equal(report.options.length, 3)
  for (const o of report.options) {
    const copy = R.copyWithOption(p, o)
    assert.equal(R.inspect(copy).metrics.exceptions, 0)
    assert.deepEqual(copy.workspace.bus, { ...p.workspace.bus, ...o.patch })
    assert.deepEqual(copy.rows, p.rows)
    assert.notEqual(copy.rows, p.rows)
  }
  assert.throws(() =>
    R.copyWithOption(p, { kind: 'power', patch: { efficiency: 101, resistance: 0 } })
  )
  assert.deepEqual(p, Teton)
})

test('firmware errors do not suppress electrical results or worksheet diagnostics', () => {
  const p = fixture()
  p.workspace.monitor = 'warning = 0'
  assert.match(finding(R.inspect(p), 'monitor').evidence, /^199 missed/)
  p.workspace.monitor = 'warning = unknown'
  p.workspace.scripts[0] = 'x = unknown'
  const r = R.inspect(p)
  assert.equal(finding(r, 'monitor').level, 'Blocker')
  assert.equal(finding(r, 'code').level, 'Blocker')
  assert.equal(r.metrics.exceptions, 199)
  assert.equal(r.options.length, 0)
})

test('board power adds demand while pending pulse rebuilds block downstream analysis', () => {
  const p = fixture()
  const board = { id: 1, built: require('../hardware').initial, policy: 'manual', watts: '5' }
  p.workspace.boards = { items: [board] }
  p.workspace.design = { parts: [{ boardId: 1, mass: 0.3, boardStamp: 'old' }] }
  const r = R.inspect(p)
  assert.equal(r.metrics.boards_w, 5)
  assert.equal(r.metrics.exceptions, 418)
  assert.match(finding(r, 'branch-1').evidence, /out of date/)
  assert.equal(finding(r, 'mass').level, 'Review')
  board.policy = 'pulse'
  assert.match(finding(R.inspect(p), 'branch-1').evidence, /R1 at 25.232 °C/)
  board.draft = {}
  const blocked = R.inspect(p)
  assert.equal(blocked.metrics, undefined)
  assert.equal(finding(blocked, 'feeds').level, 'Blocker')
  assert.equal(finding(blocked, 'coverage').level, 'Missing')
})

test('connectivity respects intentional opens and detects abandoned routing', () => {
  const p = fixture()
  const b = (p.workspace.multilayer = require('../layout').example())
  assert.equal(finding(R.inspect(p), 'pcb').level, 'Result')
  for (const part of b.parts) delete part.openPins
  const issue = finding(R.inspect(p), 'pcb')
  assert.equal(issue.level, 'Review')
  assert.match(issue.evidence, /30 undecided pads/)
  b.routes = []
  assert.equal(finding(R.inspect(p), 'pcb').level, 'Blocker')
})

test('saved motor acceptance limits and mixer scenarios remain independent', () => {
  const p = fixture(),
    ws = p.workspace
  const process = require('../process-lab')
  ws.processInputs = process.defaults.slice()
  ws.lab = require('../circuit').presets.stage
  ws.review = {
    limits: {
      peakA: 5.5,
      travelMm: 60,
      atMs: 100,
      minSpeed: 0,
      radiusMm: 10,
      usableWh: 50,
      heatCapacity: 20,
      maxRise: 50,
    },
  }
  const r = R.inspect(p)
  assert.equal(finding(r, 'lab').level, 'Result')
  const o = r.options.find((x) => x.kind === 'process')
  const copy = R.copyWithOption(p, o)
  assert.ok(Math.abs(process.solve(copy.workspace.processInputs).temperature - 30) < 1e-8)
  assert.equal(ws.processInputs[8], 0)
  ws.review.limits.peakA = 4
  assert.equal(finding(R.inspect(p), 'lab').level, 'Blocker')
  ws.processInputs[9]++
  assert.throws(() => R.copyWithOption(p, o))
})

test('discharged pack and invalid replay do not present misleading supply proposals', () => {
  const p = fixture()
  p.workspace.bus.initialPct = 0
  const dark = R.inspect(p)
  assert.equal(dark.metrics.offline, 601)
  assert.equal(dark.metrics.minV, null)
  assert.equal(dark.options.length, 0)
  p.rows[1].t = p.rows[0].t
  const invalid = R.inspect(p)
  assert.equal(invalid.metrics, undefined)
  assert.equal(finding(invalid, 'power').level, 'Blocker')
  assert.throws(() => R.inspect(null))
})
