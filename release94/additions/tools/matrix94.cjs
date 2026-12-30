'use strict'
// Repeat the fixed edit sequence. Count each label once by its median, and
// report all sample times and individual losses even for median winners.
const path = require('node:path')
const assert = require('node:assert/strict')
const { engine, makeRunner, edits, pair } = require('./measure88.cjs')
function median(values) {
  const a = [...values].sort((x, y) => x - y)
  return (a[a.length >> 1] + a[(a.length - 1) >> 1]) / 2
}
const { compare } = require('../revision87')
const design = require('../design94')
function timed(session) {
  return function run(d) {
    const t = performance.now()
    const result = session.run(d)
    result.ms = performance.now() - t
    result.verifyMs = result.checkedCutMs
    return result
  }
}
async function main(prior, count) {
  assert.ok(prior && Number.isSafeInteger(count) && count > 0 && count <= 31)
  const old = engine(path.resolve(prior))
  const sources = await old.M.load()
  const initial = {
    name: 'XR-AHE-1',
    edits: old.M.repairedEdits(sources),
    equipment: old.P.defaults(),
  }
  const cases = edits(initial, sources, old.L)
  assert.equal(cases.length, 110)
  const baseline = timed(await require(path.resolve(prior, 'design93')).open())
  const session = await design.open()
  assert.equal(session.captured, true)
  const candidate = timed(session)
  const rows = cases.map(({ label }) => ({ label, v93: [], v94: [], hits: [], beamHits: [] }))
  let numbers = 0
  for (let round = 0; round < count; round++) {
    const stock = compare(candidate(initial).data, baseline(initial).data)
    assert.equal(stock.numbers, 11320)
    numbers += stock.numbers
    for (const [index, input] of cases.entries()) {
      const swap = (index + round) % 2
      const a = (swap ? candidate : baseline)(input.d)
      const b = (swap ? baseline : candidate)(input.d)
      const [ref, result] = swap ? [b, a] : [a, b]
      const match = compare(result.data, ref.data)
      numbers += match.numbers
      const logical = ({ scannedTriangles, reusedTriangles, ...r }) => {
        assert.equal(scannedTriangles + reusedTriangles, r.totalTriangles)
        return r
      }
      assert.deepEqual(logical(ref.receipt), logical(result.receipt))
      assert.equal(result.audit.triangles, 520842)
      rows[index].v93.push(ref.ms)
      rows[index].v94.push(result.ms)
      rows[index].hits.push(result.audit.reusedResult94)
      rows[index].beamHits.push(result.audit.beamCertificate94)
    }
  }
  const totals = []
  for (const r of rows) {
    r.median93 = median(r.v93)
    r.median94 = median(r.v94)
    r.wins = r.v93.filter((v, i) => v > r.v94[i]).length
    r.ratio = r.median93 / r.median94
    for (let i = 0; i < count; i++) totals.push({ base: r.v93[i], now: r.v94[i] })
  }
  const wins = rows.filter((r) => r.ratio > 1).length
  console.log(
    JSON.stringify(
      {
        host: process.platform,
        arch: process.arch,
        node: process.version,
        count,
        cases: rows.length,
        numbers,
        wins,
        singleWins: rows.reduce((n, r) => n + r.wins, 0),
        pairs: totals.length,
        overall: pair(totals, 'base', 'now'),
        rows,
      },
      null,
      2
    )
  )
}
module.exports = { timed }
if (require.main === module)
  main(process.argv[2] || path.resolve(__dirname, '..'), Number(process.argv[3] || 15)).catch(
    (e) => {
      console.error(e)
      process.exitCode = 1
    }
  )
