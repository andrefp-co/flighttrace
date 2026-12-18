'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const review = require('../review-board')
const evidence = require('../review-evidence')
const validation = require('../validation-lab')
const search = require('../move-search')
const project = require('../teton-project.json')

test('separate +2 W trials expose the margin hidden by a nominal replay', () => {
  const report = review.inspect(project)
  assert.equal(report.metrics.trace.length, 601)
  assert.equal(report.metrics.trace.filter((s) => s.warning).length, 199)
  assert.equal(report.metrics.stress.exceptions, 294)
  assert.equal(report.metrics.stress.headroomW, null)
  assert.equal(report.metrics.monitor.missed, 0)
  assert.deepEqual(
    report.options.map((o) => o.nominal.exceptions),
    [0, 0, 0]
  )
  assert.deepEqual(
    report.options.map((o) => o.stress.exceptions),
    [106, 114, 123]
  )
  for (const [i, expected] of [1.43903, 1.34417, 1.2493].entries()) {
    const s = report.options[i].stress
    assert.equal(s.bounded, true)
    assert.ok(s.headroomW <= expected && s.upperW >= expected && s.upperW - s.headroomW < 0.004)
  }
  assert.ok(Math.abs(report.options[0].stress.firstS - 15.6) < 1e-7)
  assert.ok(Math.abs(report.options[0].stress.peakA - 2.224028) < 1e-6)
})

test('headroom abstains for backup transfer, tripped branches and large replays', () => {
  const rows = project.rows.slice(0, 8)
  const bus = { ...project.workspace.bus, limit: 15 }
  assert.equal(search.powerStress({ ...bus, boards_w: 8000 }, rows, 0), null)
  assert.equal(search.powerStress({ ...bus, cut_w: 1 }, rows, 0), null)
  assert.equal(search.powerStress(bus, Array(5001), 0), null)
  const backup = { volts: 24, ah: 6, resistance: 60, transfer: 0.3 }
  assert.equal(search.powerStress({ ...bus, backup }, rows, 0).headroomW, null)
  const broad = search.powerStress(bus, rows, 0)
  assert.equal(broad.bounded, false)
  assert.equal(broad.headroomW, 64)
})

function fixture() {
  const ref = { model: evidence.model, revision: '1'.repeat(64), run: 'f'.repeat(64) }
  const measurement = 'e'.repeat(64)
  const compare = (t, v, base) =>
    validation.compare(
      { t: [0, 1, 2, 3, 4], v: [base, base, base, base, base] },
      { t, v },
      { gap: 1.5, simU: 0.03, obsU: 0.04 }
    )
  const current = compare([0, 1, 2, 4], [2, 2, 3, 2], 2)
  const voltage = compare([0, 2, 3, 4], [10, 9, 10, 10], 10)
  return { ref, measurement, current, voltage }
}

test('cross-channel power uses simultaneous observations only and reports unresolved sources', () => {
  const { ref, measurement, current, voltage } = fixture()
  const record = evidence.create(ref, measurement, 'independent', current, voltage, 2)
  assert.equal(record.power.paired, 3)
  assert.equal(record.power.peakW, 7)
  assert.equal(record.power.peakS, 2)
  assert.equal(record.power.nearest, 0)
  assert.equal(record.signals[0].outside, 1)
  assert.equal(record.signals[1].outside, 1)
  const shared = evidence.create(ref, measurement, 'same-source', current, voltage)
  assert.equal(shared.signals[0].bound, null)
  assert.equal(shared.signals[1].outside, null)
  assert.ok(
    evidence.next({ offline: 0, cut_w: 0 }, shared).some((r) => r.title.includes('sources'))
  )
  assert.throws(
    () => evidence.cross(current, { ...voltage, time: [0.5, 1.5, 3.5, 4] }),
    /synchronized/
  )
  assert.throws(() => evidence.create(ref, measurement, 'other', current, voltage))
  assert.throws(() => evidence.create(ref, measurement, 'independent', current, voltage, 2, [1, 1]))
  assert.throws(
    () =>
      evidence.create(ref, measurement, 'independent', current, {
        ...voltage,
        summary: { ...voltage.summary, shift_s: 1 },
      }),
    /same alignment/
  )
})

test('evidence binds to the exact project, trace, model and profile, excludes raw observations', async (t) => {
  const mem = new Map()
  const db = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
    removeItem: (k) => mem.delete(k),
  }
  let owner = 'guest'
  const before = globalThis.DeviceProfile
  globalThis.DeviceProfile = { scope: (k) => owner + k, storage: () => db }
  t.after(() => {
    if (before) globalThis.DeviceProfile = before
    else delete globalThis.DeviceProfile
  })
  const { measurement, current, voltage } = fixture()
  const report = review.inspect(project)
  const ref = await evidence.reference(project, report.metrics.trace)
  const data = evidence.create(
    ref,
    measurement,
    'unconfirmed',
    current,
    voltage,
    report.metrics.firstS
  )
  evidence.save(data, ref)
  assert.equal(evidence.has(ref), true)
  assert.deepEqual(evidence.read(ref), data)
  assert.ok(![...mem.values()][0].includes('"measured"'))
  owner = 'different'
  assert.equal(evidence.read(ref), null)
  owner = 'guest'
  const changed = await evidence.reference({ ...project, pin: { x: 1 } }, report.metrics.trace)
  assert.equal(evidence.read(changed), null)
  assert.equal(evidence.valid(data, { ...ref, model: 'other' }), false)
  const stale = await evidence.reference(project, report.metrics.trace.slice(0, -1))
  assert.throws(() => evidence.read(stale), /match/)
  review.linkEvidence(report, ref, evidence.read(ref))
  const item = report.findings.find((x) => x.id === 'validation')
  assert.equal(item.level, 'Review')
  assert.match(item.title, /unresolved/)
  assert.match(report.measurements[0].title, /first limit crossing/)
  assert.equal(report.measurements[0].effort, 1)
  evidence.remove(ref)
  assert.equal(evidence.read(ref), null)
})
