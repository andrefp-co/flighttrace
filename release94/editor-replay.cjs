// Run in the FlightTrace-94 root with node validation94/editor-replay.cjs
// No display timings. Simulate Studio preflight, commit, then Review for each revision.
'use strict'
const assert = require('node:assert/strict')
const root = process.cwd()
const { engine, edits } = require(root + '/tools/measure88.cjs')
const { compare } = require(root + '/revision87')
const { withReference } = require(root + '/tools/reference92.cjs')
withReference(root, async (prior) => {
  const { M, P, L } = engine(root),
    old = engine(prior)
  const sources = await M.load(),
    raw = await old.M.load(undefined, { precompute: false })
  const d = { name: 'XR-AHE-1', edits: M.repairedEdits(sources), equipment: P.defaults() }
  const session = require(root + '/design94').editor(sources)
  const ref = old.XR.create(old)
  const rows = []
  let parts, last
  for (const { label, d: input } of [{ label: 'Stock', d }, ...edits(d, sources, L)]) {
    const trial = M.parse(M.stringify(input, sources), sources)
    const record = JSON.parse(M.stringify(trial, sources))
    parts = sources.map((s, i) =>
      last && JSON.stringify(last.edits[s.id]) === JSON.stringify(trial.edits[s.id])
        ? parts[i]
        : M.apply(s, trial.edits[s.id] || {})
    )
    const model = last ? session.prepare(parts, trial) : P.compute(parts, trial.equipment, trial)
    const actual = session.run(trial, { parts, prepared: model })
    const before = compare(actual.data.model, model)
    const full = ref.run(old.M.build(raw, record.edits), record, { full: true })
    const exact = compare(actual.data, full.data)
    assert.equal(record.sourceSha256, actual.data.linked.source)
    assert.equal(actual.receipt.status, 'pass')
    assert.equal(actual.audit.triangles, 520842)
    rows.push({
      label,
      ...exact,
      modelNumbers: before.numbers,
      scanned: actual.receipt.scannedTriangles,
      reused: actual.receipt.reusedTriangles,
    })
    last = trial
  }
  assert.equal(rows.length, 111)
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0)
  assert.equal(sum('numbers'), 1264732)
  console.log(
    JSON.stringify(
      {
        editedCases: rows.length - 1,
        numbers: sum('numbers'),
        values: sum('values'),
        modelNumbers: sum('modelNumbers'),
        rows,
      },
      null,
      2
    )
  )
}).catch((e) => {
  console.error(e)
  process.exitCode = 1
})
