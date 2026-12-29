'use strict'
// Optional workstation benchmark. Call outside energy metering.
const assert = require('node:assert/strict')
const S = require('../api/sections90.cjs'),
  M = require('../r14-mesh'),
  F = require('../section87')
const { create } = require('../api/thermal89.cjs')
const median = (a) => {
  a = [...a].sort((x, y) => x - y)
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2
}
async function test() {
  const source = await M.load(),
    edits = M.repairedEdits(source)
  const samples = []
  for (let round = 0; round < 4; round++) {
    for (const moved of [false, true]) {
      if (moved) edits.P26 = { move: [0, 0, 1] }
      else delete edits.P26
      if (process.platform === 'darwin' && (await create().read()).level !== 'nominal')
        throw Error('Requires nominal macOS pressure')
      const parts = M.build(source, edits),
        stations = S.standard()
      let direct, indexed, fullMs, indexedMs
      for (const full of round % 2 ? [false, true] : [true, false]) {
        const start = performance.now()
        if (full) {
          direct = Array.from(stations, (y) => F.full(parts, y))
          fullMs = performance.now() - start
        } else {
          const state = S.capture(parts)
          indexed = S.checked(state, stations, S.cpu(state.y, stations))
          indexedMs = performance.now() - start
        }
      }
      assert.equal(S.compare(indexed, direct), 344100)
      samples.push({ round: round + 1, moved, fullMs, indexedMs })
    }
  }
  const direct = median(samples.map((r) => r.fullMs)),
    indexed = median(samples.map((r) => r.indexedMs))
  console.log(
    JSON.stringify(
      {
        source: M.sourceHash,
        platform: process.platform,
        arch: process.arch,
        node: process.version,
        backend: 'portable CPU',
        triangles: 520842,
        coordinatesPerSurvey: 344100,
        stations: 32,
        segments: 86025,
        notes:
          'Time starts with validated positions in memory. CPU survey includes immutable snapshot capture, all interval checks and normalized binary64 coordinates. Reference independently computes 32 full cuts. Explicit differential comparisons after timing.',
        medianFullMs: direct,
        medianIndexedMs: indexed,
        ratio: direct / indexed,
        wins: samples.filter((r) => r.indexedMs < r.fullMs).length,
        samples,
      },
      null,
      2
    )
  )
}
test().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
