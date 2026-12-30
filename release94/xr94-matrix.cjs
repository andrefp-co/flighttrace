'use strict'
// Fixed 110 revisions, with both engines retaining state between transactions.
const assert = require('node:assert/strict')
const M = require('./r14-mesh')
const P = require('./r14-properties')
const L = require('./linked')
const Baseline = require('./design93')
const { compare } = require('./revision87')
const Design = require('./capture/design94')
function cases(sources, base) {
  const rows = []
  function add(id, change = () => {}) {
    const d = structuredClone(base)
    change(d)
    rows.push([id, d])
  }
  add('baseline')
  for (const { id } of sources)
    add(id, (d) => {
      d.edits[id] = { ...d.edits[id], move: [0, 0, 1] }
    })
  for (const id of ['P51', 'P30', 'P33'])
    add('enter ' + id, (d) => {
      const p = sources.find((p) => p.id === id)
      d.edits[id] = { move: [0, 350.5 - (p.minMm[1] + p.maxMm[1]) / 2, 0] }
    })
  add('return')
  add('avionics mass', (d) => {
    d.equipment.find((e) => e.id === 'avionics').massG += 20
  })
  add('avionics center', (d) => {
    d.equipment.find((e) => e.id === 'avionics').centerMm[0] += 25
  })
  add('density', (d) => {
    d.densityGcm3 = { LWPLA: 0.52, PETG: 1.14 }
  })
  for (const [key, val] of Object.entries({ reserve: 30, speed: 22, ambient: 33, wh: 120 }))
    add(key, (d) => {
      d.powerPack = { ...L.defaults(), [key]: val }
    })
  add('rename', (d) => {
    d.name = 'XR review copy'
  })
  add('restore')
  add('repeat')
  assert.equal(rows.length, 111)
  return rows
}
// 90 also keeps unchanged parts. Both sides validate their own input and
// independently check every resulting wing section.
function median(a) {
  const vals = a.slice().sort((a, b) => a - b)
  return (vals[vals.length >> 1] + vals[(vals.length - 1) >> 1]) / 2
}
function timed(run, input) {
  const start = performance.now()
  const result = run(input)
  return { result, ms: performance.now() - start }
}
async function main(rounds) {
  assert(rounds === 1 || rounds === 11)
  const sources = await M.load()
  assert.equal(sources.length, 96)
  const base = { name: 'XR-AHE-1', edits: M.repairedEdits(sources), equipment: P.defaults() }
  const rows = cases(sources, base).map(([label, d]) => ({ label, d, t93: [], t94: [], reused: 0 }))
  const stock = rows.shift()
  const old = (await Baseline.open()).run,
    candidate = await Design.open()
  assert.equal(candidate.captured, true)
  let numbers = 0
  function check(a, b) {
    assert.equal(a.receipt.status, 'pass')
    assert.equal(b.receipt.status, 'pass')
    const logical = ({ scannedTriangles, reusedTriangles, ...r }) => {
      assert.equal(scannedTriangles + reusedTriangles, r.totalTriangles)
      return r
    }
    assert.deepEqual(logical(a.receipt), logical(b.receipt))
    assert.equal(b.audit.triangles, 520842)
    assert.equal(b.audit.reused93 + b.audit.captured93, 96)
    numbers += compare(a.data, b.data).numbers
  }
  for (let r = 0; r < rounds; r++) {
    const first = r % 2 ? old(base) : candidate.run(base)
    const last = r % 2 ? candidate.run(base) : old(base)
    if (r % 2) check(first, last)
    else check(last, first)
    for (const [i, row] of rows.entries()) {
      const reverse = (r + i) % 2 === 1
      const a = timed(reverse ? candidate.run : old, row.d)
      const b = timed(reverse ? old : candidate.run, row.d)
      const [v93, v94] = reverse ? [b, a] : [a, b]
      check(v93.result, v94.result)
      row.t93.push(v93.ms)
      row.t94.push(v94.ms)
      row.reused += Number(v94.result.audit.reusedResult94)
    }
  }
  assert.equal(stock.label, 'baseline')
  assert.equal(numbers, 1264732 * rounds)
  const edits = rows.map(({ label, t93, t94, reused }) => {
    const median93 = median(t93),
      median94 = median(t94)
    const losses = t93.filter((t, i) => t94[i] > t).length
    const ties = t93.filter((t, i) => t94[i] === t).length
    return { label, median93, median94, losses, ties, reused, first93: t93[0], first94: t94[0] }
  })
  const total = (key) => rows.flatMap((r) => r[key]).reduce((a, b) => a + b, 0)
  const summary = {
    rounds,
    labels: rows.length,
    numbers,
    pairs: rounds * rows.length,
    firstWins: edits.filter((e) => e.first94 < e.first93).length,
    firstMs93: edits.reduce((s, e) => s + e.first93, 0),
    firstMs94: edits.reduce((s, e) => s + e.first94, 0),
    reused: edits.reduce((s, e) => s + e.reused, 0),
    medianWins: edits.filter((e) => e.median94 < e.median93).length,
    medianLosses: edits.filter((e) => e.median94 > e.median93).length,
    individualLosses: edits.reduce((a, e) => a + e.losses, 0),
    individualTies: edits.reduce((a, e) => a + e.ties, 0),
    totalMs93: total('t93'),
    totalMs94: total('t94'),
  }
  console.log(JSON.stringify({ summary, edits }))
}
main(Number(process.argv[2])).catch((e) => {
  console.error(e.stack)
  process.exitCode = 1
})
