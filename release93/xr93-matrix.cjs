'use strict'
// Fixed 110 revisions, with both engines retaining state between transactions.
const assert = require('node:assert/strict')
const M = require('./v90/r14-mesh')
const P = require('./v90/r14-properties')
const L = require('./v90/linked')
const X = require('./v90/xr87')
const Geometry = require('./v90/geometry88')
const { compare } = require('./revision87')
const Design = require('./capture/design93')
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
function prior(sources) {
  const verifier = Geometry.create(),
    engine = X.create()
  let parts, previous
  const linked = (d) => Object.values(d.edits).some((e) => e.native || e.joint)
  return (input) => {
    const d = M.parse(M.stringify(input, sources), sources)
    parts =
      !previous || linked(previous) || linked(d)
        ? M.build(sources, d.edits)
        : sources.map((s, i) =>
            JSON.stringify(previous.edits[s.id]) === JSON.stringify(d.edits[s.id])
              ? parts[i]
              : M.apply(s, d.edits[s.id] || {})
          )
    previous = d
    const out = engine.run(parts, d, { verifySection: true })
    if (!out.receipt) out.receipt = verifier.verify(parts, out.data.section)
    return out
  }
}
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
  const rows = cases(sources, base).map(([label, d]) => ({ label, d, t90: [], t93: [] }))
  const stock = rows.shift()
  const old = prior(sources),
    candidate = await Design.open()
  assert.equal(candidate.captured, true)
  let numbers = 0
  function check(a, b) {
    assert.equal(a.receipt.status, 'pass')
    assert.equal(b.receipt.status, 'pass')
    assert.deepEqual(a.receipt, b.receipt)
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
      const [v90, v93] = reverse ? [b, a] : [a, b]
      check(v90.result, v93.result)
      row.t90.push(v90.ms)
      row.t93.push(v93.ms)
    }
  }
  assert.equal(stock.label, 'baseline')
  assert.equal(numbers, 1264732 * rounds)
  const edits = rows.map(({ label, t90, t93 }) => {
    const median90 = median(t90),
      median93 = median(t93)
    const losses = t90.filter((t, i) => t93[i] > t).length
    const ties = t90.filter((t, i) => t93[i] === t).length
    return { label, median90, median93, losses, ties }
  })
  const total = (key) => rows.flatMap((r) => r[key]).reduce((a, b) => a + b, 0)
  const summary = {
    rounds,
    labels: rows.length,
    numbers,
    pairs: rounds * rows.length,
    medianWins: edits.filter((e) => e.median93 < e.median90).length,
    medianLosses: edits.filter((e) => e.median93 > e.median90).length,
    individualLosses: edits.reduce((a, e) => a + e.losses, 0),
    individualTies: edits.reduce((a, e) => a + e.ties, 0),
    totalMs90: total('t90'),
    totalMs93: total('t93'),
  }
  console.log(JSON.stringify({ summary, edits }))
}
main(Number(process.argv[2])).catch((e) => {
  console.error(e.stack)
  process.exitCode = 1
})
