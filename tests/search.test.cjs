const test = require('node:test'),
  assert = require('node:assert/strict')
const S = require('../move-search'),
  A = require('../dynamics'),
  C = require('../compute'),
  Circuit = require('../circuit'),
  Router = require('../router'),
  M = require('../components'),
  Profiles = require('../profiles')
const top = (r) => {
  assert.equal(r.choices.length, 3)
  assert.equal(new Set(r.choices.map((c) => c.title)).size, 3)
  for (let i = 1; i < 3; i++) assert.ok(r.choices[i].score >= r.choices[i - 1].score)
  return r.choices
}
test('trim balances custom density, level cruise conserves altitude and work per air km ignores wind', () => {
  const p = { ...A.defaults, densityAt: () => 1.06 },
    s = A.start(p),
    a = A.loads(p, s)
  assert.ok(Math.abs(a.n - 1) < 1e-9 && Math.abs(a.drag - a.thrust) < 1e-9)
  assert.throws(() => A.trim({ ...p, densityAt: () => NaN }))
  assert.throws(() => A.trim(p, p.height, p.speed, 90))
  const r = S.flight({ aircraft: p }),
    w = S.flight({ aircraft: { ...p, east: 28 } })
  top(r).forEach((x, i) => {
    assert.ok(x.metrics['Speed / stall'] >= 1.3)
    assert.ok(Math.abs(x.score - w.choices[i].score) < 1e-6)
  })
})
test('power alternatives preserve load and constraints and reject offline cases', () => {
  const bus = { ...C.defaults, limit: 2.2 },
    frames = Array.from({ length: 601 }, (_, i) => ({ t: i / 10, bank: 27 * Math.sin(i / 70) }))
  const run = (bus) => S.power({ bus, frames, monitor: C.firmware })
  const r = run(bus)
  for (const c of top(r)) {
    assert.deepEqual(Object.keys(c.patch), ['efficiency', 'resistance'])
    assert.ok(c.score < r.original['Peak A'])
    assert.ok(c.metrics.Flags <= r.original.Flags)
  }
  assert.equal(run({ ...bus, resistance: 0, efficiency: 100 }).choices.length, 0)
  assert.throws(() => run({ ...bus, initialPct: 0 }))
})
test('bench proposals meet both resolution checks and leave the control preset unchanged', () => {
  const cfg = Circuit.presets.stage,
    source = JSON.stringify(cfg)
  const limits = {
    peakA: 5.5,
    travelMm: 60,
    atMs: 100,
    minSpeed: 0,
    radiusMm: 10,
    usableWh: 50,
    heatCapacity: 20,
    maxRise: 50,
  }
  const r = S.bench({ cfg, limits })
  for (const c of top(r)) {
    assert.ok(c.metrics['Travel mm'] >= 60 && c.metrics['Peak A'] <= 5.5)
    assert.ok(c.score < r.original['Draw J'])
  }
  assert.equal(JSON.stringify(cfg), source)
  assert.throws(() => S.bench({ cfg: Circuit.presets.rc, limits }))
})
test('material and board calculations compare like-for-like models', () => {
  const part = {
    shape: Profiles.extrude({
      plane: 'XY',
      offset: 0,
      depth: 10,
      loops: [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
        ],
      ],
    }),
    scale: [1, 1, 1],
    material: 'Steel',
  }
  const r = S.cad({ part, other: 1 }, M)
  assert.ok(Math.abs(r.original['Assembly kg'] - 1.00785) < 1e-9)
  top(r).forEach((c) => assert.ok(c.metrics['Part kg'] < 0.00785))
  const b = S.pcb(
    { settings: { width: 0.15, h: 0.12, t: 0.035, er: 4.2, gap: 0.2 }, pair: true, target: 90 },
    Router
  )
  top(b).forEach((c) => assert.ok(c.score < b.original['Error Ω']))
})
