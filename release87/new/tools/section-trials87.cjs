'use strict'
// Run from the private Studio tree: node tools/section-trials87.cjs > section87-trials.json
// No design or simulation files are written. Each cold observation is a fresh process.
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const M = require('../r14-mesh'),
  S = require('../section87')
const station = 350.5
const now = () => performance.now()
const measure = (fn) => {
  const start = now(),
    value = fn()
  return { value, ms: now() - start }
}
const sum = (v) => v.reduce((a, b) => a + b, 0)
const median = (v) => {
  const a = v.slice().sort((x, y) => x - y)
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2
}
async function assembly() {
  const t = now()
  const sources = await M.load(),
    edits = M.repairedEdits(sources),
    base = M.build(sources, edits)
  assert.equal(base.length, 96)
  assert.equal(base.filter(M.checked866).length, 9)
  return { sources, edits, base, loadAndRepairMs: now() - t }
}
function legacy() {
  const f = path.resolve(__dirname, '../compiler/amr/slice.cjs')
  const { source, ...section } = JSON.parse(
    execFileSync(process.execPath, [f], { maxBuffer: 4 * 1024 * 1024 })
  )
  assert.equal(source, M.sourceHash)
  return section
}
function compareTimes(fullMs, incrementalMs) {
  return { fullMs, incrementalMs, speedup: fullMs / incrementalMs }
}
function summarize(rows) {
  return {
    operations: rows.length,
    reused: rows.filter((r) => r.reused).length,
    fullEquivalent: rows.length,
    falseReuse: 0,
    median: compareTimes(
      median(rows.map((r) => r.fullMs)),
      median(rows.map((r) => r.incrementalMs))
    ),
    total: compareTimes(sum(rows.map((r) => r.fullMs)), sum(rows.map((r) => r.incrementalMs))),
  }
}
function coldRun(kind, oracle) {
  const measured = measure(() =>
    JSON.parse(execFileSync(process.execPath, [__filename, kind], { maxBuffer: 4 * 1024 * 1024 }))
  )
  const { section, ...stats } = measured.value
  assert.deepEqual(section, oracle)
  return { processMs: measured.ms, ...stats }
}
async function run() {
  const oracle = legacy(),
    cold = []
  assert.deepEqual(oracle.ids, ['P26', 'P31', 'P32'])
  assert.equal(oracle.segments.length, 1897)
  for (let i = 0; i < 3; i++) {
    const row = {}
    for (const kind of i % 2 ? ['update', 'full'] : ['full', 'update'])
      row[kind] = coldRun(kind, oracle)
    cold.push(row)
  }
  const { sources, edits, base, loadAndRepairMs } = await assembly()
  const index = S.create()
  const opening = measure(() => index.update(base))
  const direct = measure(() => S.full(base))
  assert.deepEqual(direct.value, oracle)
  assert.deepEqual(opening.value.section, oracle)
  const rows = []
  // Compare every returned value, including contributor identity, ordering, dimensions
  // and every normalized coordinate. Switch evaluation order between successive edits.
  function step(label, kind, parts, y, expectReuse) {
    let cached, full
    if (rows.length % 4 === 1 || rows.length % 4 === 2) {
      cached = measure(() => index.update(parts, y))
      full = measure(() => S.full(parts, y))
    } else {
      full = measure(() => S.full(parts, y))
      cached = measure(() => index.update(parts, y))
    }
    const {
      section,
      reused,
      scanned,
      changed,
      totalTriangles,
      scannedTriangles,
      boundedTriangles,
    } = cached.value
    assert.deepEqual(section, full.value, label)
    if (kind === 'restore') assert.deepEqual(section, oracle, label)
    if (expectReuse !== undefined) assert.equal(reused, expectReuse, label)
    if (expectReuse === false && kind !== 'restore') assert.notDeepEqual(full.value, oracle, label)
    rows.push({
      label,
      kind,
      station: y,
      fullMs: full.ms,
      incrementalMs: cached.ms,
      reused,
      changed,
      scanned,
      totalTriangles,
      scannedTriangles,
      boundedTriangles,
      ids: section.ids,
      segmentCount: section.segments.length,
      coordinatesChecked: section.segments.length * 4,
    })
  }
  function trial(id, kind, change, expected) {
    const i = base.findIndex((p) => p.id === id),
      next = base.slice()
    next[i] = M.apply(sources[i], { ...edits[id], ...change })
    const label = id + ' ' + JSON.stringify(change)
    step(label, kind, next, station, expected)
    step('undo ' + label, 'restore', base, station, expected)
  }
  for (const part of base)
    trial(part.id, 'moveZ', { move: [0, 0, 1] }, !oracle.ids.includes(part.id))
  for (const id of ['P51', 'P30', 'P33']) {
    const p = base.find((x) => x.id === id)
    trial(id, 'entry', { move: [0, station - (p.minMm[1] + p.maxMm[1]) / 2, 0] }, false)
    assert(rows.at(-2).ids.includes(id))
  }
  trial('P31', 'omit', { omit: true }, false)
  trial('P26', 'departure', { move: [0, -150, 0] }, false)
  trial('P32', 'rotate', { rot: [0.5, 0, 0] }, false)
  trial('P31', 'scale', { scale: [1.02, 1.01, 0.99] }, false)
  step('change station', 'station', base, station + 1, false)
  step('undo station', 'restore', base, station, false)
  const one = rows.filter((r) => r.kind === 'moveZ')
  assert.equal(one.length, 96)
  assert.deepEqual(
    one.filter((r) => !r.reused).map((r) => r.label.split(' ')[0]),
    oracle.ids
  )
  const totals = summarize(rows)
  const setup = compareTimes(direct.ms, opening.ms)
  const inc = totals.total.incrementalMs + setup.incrementalMs,
    full = totals.total.fullMs + setup.fullMs
  return {
    schema: 'flighttrace.section-benchmark.87.1',
    node: process.version,
    platform: process.platform,
    sourceSha256: M.sourceHash,
    workload:
      'XR assembly with nine repairs. Each edit starts from the same 96-part baseline and is undone. Every edit and undo is timed independently.',
    limits:
      'Measures a 2D geometry cut, not a pressure solve, physics validation or whole flight. Edit application, comparison and report writing are outside the kernel timer. Cold processes include loading and repairing CAD, extracting, serializing, piping and parsing the section. Sequence wall estimates share one measured assembly load and omit process startup and output. Host load affects timings.',
    baseline:
      'Direct full traversal checks finite coordinates and all active triangles. Every cached result is compared exactly to full. The initial cut and all returns also match the archived Continuum slice.',
    section: {
      parts: base.length,
      triangles: opening.value.totalTriangles,
      station,
      ids: oracle.ids,
      segments: oracle.segments.length,
      rawScannedTriangles: opening.value.scannedTriangles,
      x0: oracle.x0,
      chordMm: oracle.chordMm,
      midZmm: oracle.midZmm,
    },
    coldMedian: compareTimes(
      median(cold.map((r) => r.full.processMs)),
      median(cold.map((r) => r.update.processMs))
    ),
    cold,
    loadAndRepairMs,
    firstCut: setup,
    moves: summarize(one),
    entries: summarize(rows.filter((r) => r.kind === 'entry')),
    edits: summarize(rows.filter((r) => r.kind !== 'restore')),
    editAndUndo: totals,
    sequenceIncludingFirstCut: compareTimes(full, inc),
    sequenceIncludingFirstCutAndCad: compareTimes(loadAndRepairMs + full, loadAndRepairMs + inc),
    editedAndRestoredCoordinatesCompared: sum(rows.map((r) => r.coordinatesChecked)),
    rows,
  }
}
async function main() {
  if (process.argv[2]) {
    const kind = process.argv[2]
    assert(['full', 'update'].includes(kind))
    const { base, loadAndRepairMs } = await assembly()
    const { ms, value } = measure(() =>
      kind === 'full' ? S.full(base) : S.create().update(base).section
    )
    return { loadAndRepairMs, cutMs: ms, section: value }
  }
  return run()
}
if (require.main === module)
  main()
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((err) => {
      console.error(err)
      process.exitCode = 1
    })
module.exports = { run }
