'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const search = require('../move-search')
const stage = require('../circuit').presets.stage
const review = require('../review')

const limits = Object.freeze({
  peakA: 5.5,
  travelMm: 60,
  atMs: 100,
  minSpeed: 0,
  radiusMm: 10,
  usableWh: 50,
  heatCapacity: 20,
  maxRise: 50,
})

test('joint slide study holds the same CAD payload, limits and excitation through a 6× replay', () => {
  const cfg = Object.freeze({ ...stage, linkedMass: true })
  const progress = []
  const r = search.joint({ cfg, limits }, (done, total) => progress.push(done / total))
  assert.equal(progress.at(-1), 1)
  assert.deepEqual(r.input, { cfg, limits })
  assert.equal(r.tested, 95)
  assert.equal(r.tested, r.trials.length)
  assert.equal(r.valid, r.trials.filter((t) => !t.rejected).length)
  assert.equal(r.choices.length, 3)
  assert.equal(r.baselinePassed, true)
  const baseline = [1, 2, 6].map((scale) =>
    review.measure({ ...cfg, steps: cfg.steps * scale }, limits)
  )
  let last = 0
  for (const c of r.choices) {
    assert.ok(c.score >= last && c.score < 1)
    last = c.score
    assert.deepEqual(Object.keys(c.patch).sort(), ['code', 'net', 'spring'])
    const next = { ...cfg, ...c.patch }
    assert.equal(next.net.replace(/R1 vin arm [0-9.]+/, 'R1 vin arm 2'), stage.net)
    assert.equal(next.code.split('\n')[1], 'error = 0.18 - x')
    assert.ok(c.metrics['Static error mm'] <= r.original['Static error mm'])
    assert.ok(c.metrics['Peak A'] <= limits.peakA)
    assert.ok(c.metrics['Travel mm'] >= limits.travelMm)
    assert.ok(
      !r.trials.some(
        ({ rejected, metrics: m }) =>
          !rejected &&
          m['Draw J'] <= c.metrics['Draw J'] &&
          m['Peak A'] <= c.metrics['Peak A'] &&
          (m['Draw J'] < c.metrics['Draw J'] || m['Peak A'] < c.metrics['Peak A'])
      )
    )
    for (const [i, scale] of [1, 2, 6].entries()) {
      const m = review.measure({ ...next, steps: cfg.steps * scale }, limits)
      assert.ok(m.passed)
      assert.ok(m.drawJ < baseline[i].drawJ)
      assert.ok(m.peakA <= baseline[i].peakA)
      assert.ok(m.travelMm >= baseline[i].travelMm)
      assert.ok(m.speed >= baseline[i].speed)
      assert.ok(m.riseK <= baseline[i].riseK)
      if (scale === 2) assert.equal(m.drawJ, c.metrics['Draw J'])
    }
  }
  const best = r.choices[0].patch
  assert.equal(best.spring, 6)
  assert.match(best.code, /command = 28 \* error - 3\.5 \* velocity/)
  assert.match(best.net, /R1 vin arm 2\.15/)
  assert.doesNotThrow(() => search.bench({ cfg: { ...cfg, ...best }, limits }))
})

test('impossible short-stroke demand reports failure without weakening requirements or inventing a winner', () => {
  const cfg = { ...stage, duration: 0.1, steps: 100 }
  const fixed = { ...limits, travelMm: 5000 }
  const r = search.joint({ cfg, limits: fixed })
  assert.equal(r.baselinePassed, false)
  assert.equal(r.valid, 0)
  assert.deepEqual(r.choices, [])
  assert.equal(r.input.limits.travelMm, 5000)
  assert.ok(r.trials.every((t) => t.rejected === 'Design Review limits'))
})

test('joint search rejects arbitrary controller code, invalid loads, poor time resolution and missing limits', () => {
  for (const patch of [
    { code: stage.code + '\ncommand = 0' },
    { net: stage.net.replace('12', '15') },
    { net: stage.net.replace('arm 2', 'arm 0') },
    { mass: 0 },
    { steps: 100 },
    { steps: 5001 },
    { spring: -1 },
  ])
    assert.throws(() => search.joint({ cfg: { ...stage, ...patch }, limits }))
  for (const patch of [
    { peakA: NaN },
    { atMs: 2000 },
    { maxRise: 0 },
    { minSpeed: undefined },
    { heatCapacity: 0 },
  ])
    assert.throws(() => search.joint({ cfg: stage, limits: { ...limits, ...patch } }))
})
