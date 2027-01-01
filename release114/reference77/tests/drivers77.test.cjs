'use strict'
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { drivers, assess, records } = require('../drivers77')
const { fixture, run } = require('../tools/drivers77.cjs')
const hash = (x) => createHash('sha256').update(JSON.stringify(x)).digest('hex')
test('Driver contracts define each input, version, target, numerical discrepancy and stable fixture hash', () => {
  assert.equal(drivers.length, 5)
  assert.equal(new Set(drivers.map((d) => d.driver)).size, 5)
  assert.equal(new Set(records.map((r) => r.caseId)).size, 5)
  for (const r of records) {
    assert.match(r.version, /^\d+\.\d+/)
    const d = drivers.find((d) => d.driver === r.driver)
    assert(d.inputs && d.output && d.reference && d.limit)
    assert.equal(hash(fixture(d.driver)), r.fixtureSha256, d.driver + ' fixture drift')
    assert.equal(hash({ version: r.version, values: r.values }), r.outputSha256)
    assert.equal(d.targets.length, r.metrics.length)
    assert.equal(d.caseId, r.caseId)
    for (const m of r.metrics) {
      assert.equal(m.actual - m.expected, m.error)
      assert.equal(Math.abs(m.error) <= m.tolerance, m.pass)
    }
    assert(Object.isFrozen(r.values))
  }
})
test('Agreement within printing resolution is distinct from a verified aircraft', () => {
  const r = records.find((x) => x.driver === 'avl')
  assert.equal(r.status, 'fail')
  assert.deepEqual(
    r.metrics.map((m) => +((100 * m.error) / m.expected).toFixed(2)),
    [-12.13, -1.85, -3.7]
  )
  assert.equal(records.filter((x) => x.status === 'pass').length, 4)
})
test('Recompute tolerances from trusted definitions. Never accept empty, partial or nonnumeric results.', () => {
  assert.equal(assess('kicad-cli', [0, 1, 0, 0]).status, 'pass')
  assert.equal(assess('kicad-cli', [0, 0, 0, 0]).status, 'fail')
  assert.equal(assess('calculix', [0, 0, 0]).status, 'fail')
  for (const values of [null, [], [NaN, 1], [Infinity, 0], ['1', '0'], [1], new Array(2)])
    assert.throws(() => assess('openfoam', values))
})
test('Reference runner accepts only fixed case identifiers, with no path or executable overrides', async () => {
  for (const id of ['constructor', '__proto__', 'unknown', null, {}, ['ngspice']]) {
    assert.throws(() => fixture(id))
    await assert.rejects(run(id), /Unknown reference/)
  }
  const f = fixture('ngspice')
  f.steps[0][0] = 'changed'
  assert.equal(fixture('ngspice').steps[0][0], 'ngspice')
  const missing = JSON.parse(
    execFileSync(
      process.execPath,
      [
        '-e',
        "require('./tools/drivers77.cjs').run('ngspice').then(x=>console.log(JSON.stringify(x)))",
      ],
      { cwd: require('node:path').resolve(__dirname, '..'), env: { ...process.env, PATH: '' } }
    )
  )
  assert.equal(missing.status, 'unavailable')
  assert.equal(missing.metrics.length, 0)
})
if (process.env.TEST_DRIVERS77 === '1')
  for (const d of drivers)
    test('Local reference run for ' + d.driver, { timeout: 45000 }, async () => {
      const r = await run(d.driver)
      const ref = records.find((x) => x.driver === d.driver)
      assert.equal(r.status, ref.status, JSON.stringify(r))
      assert.equal(r.version, ref.version)
      assert.equal(r.fixtureSha256, ref.fixtureSha256)
      for (const [i, metric] of r.metrics.entries())
        assert(Math.abs(metric.actual - ref.values[i]) <= Math.max(1e-12, metric.tolerance * 0.01))
    })
