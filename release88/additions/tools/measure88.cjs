'use strict'
// Usage: node tools/measure88.cjs > results.json
// Only 88 pays for independent geometry verification. Both sides share source loading.
// Use cold88.cjs for a fresh process per implementation.
const path = require('node:path')
const assert = require('node:assert/strict')
const R = require('../revision87')
const XR = require('../xr87')
const sum = (a) => a.reduce((s, v) => s + v, 0)
function stats(a) {
  const t = a.slice().sort((a, b) => a - b),
    n = t.length
  return {
    count: n,
    median: (t[Math.floor(n / 2)] + t[Math.floor((n - 1) / 2)]) / 2,
    p95: t[Math.ceil(0.95 * n) - 1],
    total: sum(t),
  }
}
function pair(rows, before, after) {
  const reference = stats(rows.map((x) => x[before])),
    candidate = stats(rows.map((x) => x[after]))
  return {
    reference,
    candidate,
    ratioOfMedians: reference.median / candidate.median,
    totalSpeedup: reference.total / candidate.total,
  }
}
function engine(root) {
  const moduleAt = (n) => require(path.resolve(root, n))
  return {
    M: moduleAt('r14-mesh'),
    P: moduleAt('r14-properties'),
    D: moduleAt('r14-dynamics'),
    L: moduleAt('linked'),
  }
}
function edits(d, sources, L) {
  const cases = []
  function add(label, change) {
    const next = structuredClone(d)
    change(next)
    cases.push({ label, d: next })
  }
  for (const part of sources)
    add(part.id, (v) => {
      v.edits[part.id] = { ...v.edits[part.id], move: [0, 0, 1] }
    })
  for (const id of ['P51', 'P30', 'P33'])
    add('enter ' + id, (v) => {
      const p = sources.find((g) => g.id === id)
      v.edits[id] = { move: [0, 350.5 - (p.minMm[1] + p.maxMm[1]) / 2, 0] }
    })
  add('return', () => {})
  add('avionics +20g', (v) => (v.equipment.find((e) => e.id === 'avionics').massG += 20))
  add('move avionics', (v) => (v.equipment.find((e) => e.id === 'avionics').centerMm[0] += 25))
  add('material density', (v) => {
    v.densityGcm3 = { LWPLA: 0.52, PETG: 1.14 }
  })
  add('new reserve', (v) => (v.powerPack = { ...L.defaults(), reserve: 30 }))
  add('change speed', (v) => (v.powerPack = { ...L.defaults(), speed: 22 }))
  add('change thermal conditions', (v) => (v.powerPack = { ...L.defaults(), ambient: 33 }))
  add('change capacity', (v) => (v.powerPack = { ...L.defaults(), wh: 120 }))
  add('rename', (v) => (v.name = 'XR review copy'))
  add('restore', () => {})
  add('repeat', () => {})
  return cases
}
function makeRunner(e, sources, mode) {
  const { M } = e
  let prev, parts
  const verifier = mode === 'fast' ? require('../geometry88').create() : null
  const session = XR.create(e)
  return function measure(input) {
    const tic = performance.now()
    const d = M.parse(M.stringify(input, sources), sources)
    const full = mode === 'full'
    const linked = (x) => Object.values(x.edits).some((z) => z.native || z.joint)
    parts =
      full || !prev || linked(prev) || linked(d)
        ? M.build(sources, d.edits)
        : sources.map((p, i) =>
            JSON.stringify(d.edits[p.id]) === JSON.stringify(prev.edits[p.id])
              ? parts[i]
              : M.apply(p, d.edits[p.id] || {})
          )
    prev = d
    let result
    result = session.run(parts, d, { full })
    const start = performance.now()
    if (verifier) result.receipt = verifier.verify(parts, result.data.section)
    result.verifyMs = performance.now() - start
    result.ms = performance.now() - tic
    return result
  }
}
async function main() {
  const root = path.resolve(__dirname, '..')
  const current = engine(root)
  const t = performance.now(),
    sources = await current.M.load()
  const load = performance.now() - t
  const d = {
    name: 'XR-AHE-1',
    edits: current.M.repairedEdits(sources),
    equipment: current.P.defaults(),
  }
  const cases = edits(d, sources, current.L)
  const full = makeRunner(current, sources, 'full'),
    fast = makeRunner(current, sources, 'fast')
  const check = (x, y) => {
    assert.equal(x.data.model.parts.length, 96)
    assert.equal(x.data.liftCheck.status, 'pass')
    assert.equal(x.data.beamCheck.status, 'pass')
    return R.compare(x.data, y.data)
  }
  const warm = fast(d),
    first = full(d),
    base = check(warm, first)
  assert.equal(warm.data.model.holdIds.length, 0)
  const rows = []
  for (const [i, c] of cases.entries()) {
    let a, b
    if (i % 2) {
      a = fast(c.d)
      b = full(c.d)
    } else {
      b = full(c.d)
      a = fast(c.d)
    }
    const counts = check(a, b)
    rows.push({
      case: c.label,
      full: b.ms,
      fast: a.ms,
      independentMs: a.verifyMs,
      reclassified: a.receipt.scannedTriangles,
      reused: a.receipt.reusedTriangles,
      coordinates: a.receipt.coordinates,
      sectionChanged: a.receipt.sectionChanged,
      ...counts,
      recomputed: a.audit.recomputed,
      wingHit: a.audit.wing,
      sectionHit: a.audit.section,
      beamHit: a.audit.beam,
      liftHit: a.audit.lift,
      cruiseHit: a.audit.cruise,
    })
  }
  const summary = {
    unit: 'ms',
    parts: sources.length,
    triangles: warm.audit.triangles,
    source: current.M.sourceHash,
    setup: { commonLoad: load, firstFull: first.ms, firstFast: warm.ms, base },
    comparisons: rows.length + 1,
    fasterEdits: rows.filter(r=>r.full>r.fast).length,
    totalVerificationMs: sum(rows.map(r=>r.independentMs)),
    exactNumbers: sum(rows.map((r) => r.numbers)) + base.numbers,
    exactValues: sum(rows.map((r) => r.values)) + base.values,
    first96: pair(rows.slice(0, 96), 'full', 'fast'),
    allEdits: pair(rows, 'full', 'fast'),
    rows,
  }
  const elapsed = (x) => load + (x === 'full' ? first.ms : warm.ms) + sum(rows.map((r) => r[x]))
  summary.withLoadAndFirst = {
    full: elapsed('full'),
    fast: elapsed('fast'),
    ratio: elapsed('full') / elapsed('fast'),
  }
  console.log(JSON.stringify(summary, null, 2))
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
