'use strict'
const { parentPort, isMainThread } = require('node:worker_threads')
const assert = require('node:assert/strict')
const path = require('node:path'),
  fs = require('node:fs')
const { tick } = require('./energy90.cjs')
const M = require('../r14-mesh'),
  P = require('../r14-properties'),
  X = require('../xr87'),
  R = require('../revision87'),
  G = require('../geometry88'),
  Cut = require('../section87')
const S = require('../api/sections90.cjs')
const Metal = require('../api/metal90.cjs')
function original() {
  return R.create({
    P,
    D: require('../r14-dynamics'),
    L: require('../linked'),
    B: require('../continuum-structure'),
    F: require('../continuum-fleet'),
    S: Cut,
    Power: require('../flight-power'),
  })
}
async function prepare({ requestMetal = false, approve = false } = {}) {
  const s = await M.load(),
    d = { name: 'XR-AHE-1', equipment: P.defaults(), edits: M.repairedEdits(s) }
  const change = structuredClone(d)
  change.edits.P26 = { ...change.edits.P26, move: [0, 0, 1] }
  const designs = [d, change]
  const manifest = (design) => JSON.parse(M.stringify(design, s))
  const parts = designs.map((design) => M.build(s, design.edits))
  assert.equal(parts[0].length, 96)
  assert.equal(parts[0].filter(M.checked866).length, 9)
  const ref = designs.map(
    (design, i) => original().run(parts[i], manifest(design), { full: true }).data
  )
  const runners = {}
  const routed = fs.existsSync(path.join(__dirname, '../route90.js'))
  for (const mode of ['full', 'incremental89', ...(routed ? ['continuum90'] : [])]) {
    const full = mode === 'full'
    const engine = mode === 'continuum90' ? X.create() : original()
    const check = G.create()
    let previous, objects
    runners[mode] = async () => {
      // Each complete cycle has two geometry changes and two repeated reviews.
      for (const i of [1, 1, 0, 0]) {
        const current = manifest(designs[i])
        objects =
          full || !previous
            ? M.build(s, current.edits)
            : s.map((g, k) => {
                if (JSON.stringify(previous.edits[g.id]) === JSON.stringify(current.edits[g.id]))
                  return objects[k]
                return M.apply(g, current.edits[g.id] || {})
              })
        previous = current
        const out = engine.run(objects, current, { full, verifySection: true })
        if (mode === 'continuum90') assert.equal(out.route?.mode, 'adaptive')
        if (full) check.reset()
        if (!out.receipt) check.verify(objects, out.data.section, 350.5)
        assert.equal(R.compare(out.data, ref[i]).numbers, 11320)
      }
      return 4
    }
  }
  const stations = S.standard(),
    input = S.capture(parts[0])
  assert.equal(input.triangles, 520842)
  const first = tick(),
    direct = Array.from(stations, (y) => Cut.full(parts[0], y)),
    indexed = tick()
  const cpu = S.checked(input, stations, S.cpu(input.y, stations)),
    finished = tick()
  assert.equal(S.compare(cpu, direct), 344100)
  let gpu,
    metal = 'No native Apple Silicon host detected'
  if (requestMetal && Metal.apple) {
    try {
      gpu = await Metal.open()
      metal = 'available'
    } catch {
      metal = 'Unavailable. Install Apple command-line tools and use native ARM64 Node.'
    }
  }
  const timings = { directMs: indexed - first, indexedMs: finished - indexed }
  try {
    if (gpu) {
      const t = tick()
      const packed = await gpu.classify(input.y, stations)
      assert.deepEqual(packed, S.cpu(input.y, stations))
      const result = S.checked(input, stations, packed)
      timings.firstMetalMs = tick() - t
      S.compare(result, direct)
      // The review's +1 mm Z change leaves the span data resident.
      const moved = S.capture(parts[1])
      const second = await gpu.classify(moved.y, stations)
      assert.deepEqual(second, S.cpu(moved.y, stations))
      S.compare(
        S.checked(moved, stations, second),
        Array.from(stations, (y) => Cut.full(parts[1], y))
      )
      // Move P26 across stations too. This forces a same-size resident refresh.
      const shiftedParts = M.build(s, { ...d.edits, P26: { ...d.edits.P26, move: [0, 2, 1] } })
      const shifted = S.capture(shiftedParts)
      const third = await gpu.classify(shifted.y, stations)
      assert.notDeepEqual(third, packed)
      assert.deepEqual(third, S.cpu(shifted.y, stations))
      assert.equal(
        S.compare(
          S.checked(shifted, stations, third),
          Array.from(stations, (y) => Cut.full(shiftedParts, y))
        ),
        344412
      )
      // Probe the exact treatment of negative zero and the smallest subnormal.
      const edgeSamples = Float32Array.from([
        -0,
        0,
        2 ** -149,
        -(2 ** -149),
        -0,
        2 ** -149,
        16,
        16,
        16,
      ])
      const edgeStations = Float32Array.from({ length: 32 }, (_, i) => i - 15)
      assert.deepEqual(
        await gpu.classify(edgeSamples, edgeStations),
        S.cpu(edgeSamples, edgeStations)
      )
      await gpu.classify(input.y, stations)
      const pairs = []
      for (let j = 0; j < 5; j++) {
        let c, g, a, b
        for (const useGPU of j % 2 ? [true, false] : [false, true]) {
          const start = tick()
          if (useGPU) {
            g = await gpu.classify(input.y, stations)
            b = tick() - start
          } else {
            c = S.cpu(input.y, stations)
            a = tick() - start
          }
        }
        assert.deepEqual(c, g)
        pairs.push({ cpuMs: a, metalMs: b })
      }
      timings.warmClassification = pairs
      const wins = pairs.filter(({ cpuMs, metalMs }) => metalMs <= cpuMs * 0.95).length
      if (approve) Metal.select('speed', wins >= 4)
    }
    for (const mode of ['cpu', ...(gpu ? ['metal'] : [])]) {
      runners[mode] = async () => {
        const r =
          mode === 'metal' ? await gpu.classify(input.y, stations) : S.cpu(input.y, stations)
        S.compare(S.checked(input, stations, r), direct)
        return 1
      }
    }
    const info = {
      source: M.sourceHash,
      parts: 96,
      triangles: input.triangles,
      stations: 32,
      segments: cpu.segments,
      coordinates: cpu.coordinates,
      numbersPerReview: 11320,
      modes: Object.keys(runners),
      metal,
      timings,
    }
    return { info, run: (mode) => runners[mode](), close: () => gpu?.close() }
  } catch (e) {
    gpu?.close()
    throw e
  }
}
async function block(run, mode, durationMs = 1800) {
  let operations = 0
  const start = tick()
  do {
    operations += await run(mode)
  } while (tick() - start < durationMs)
  return { mode, start, end: tick(), operations }
}
if (!isMainThread && require.main === module) {
  let work
  const fail = (e) => {
    work?.close()
    parentPort.postMessage({ error: e.message.slice(0, 300) })
  }
  prepare({ requestMetal: true })
    .then((w) => {
      work = w
      parentPort.on('message', async ({ mode, warm, close }) => {
        try {
          if (close) {
            work.close()
            parentPort.close()
            return
          }
          const result = warm ? await work.run(mode) : await block(work.run, mode)
          parentPort.postMessage({ result })
        } catch (e) {
          fail(e)
        }
      })
      parentPort.postMessage({ result: work.info })
    })
    .catch(fail)
}
module.exports = { prepare, block }
