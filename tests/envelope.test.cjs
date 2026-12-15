const assert = require('node:assert/strict')
const test = require('node:test')
const { turn, assess } = require('../envelope')
const ports = require('../deck/ports.json')

test('dive recovery takes time and trades altitude for speed', () => {
  const s = { speed: 210, bank: 0, path: -90 }
  for (let i = 0; i < 25; i++) turn(s, 90, 'transport', 0.04, 1.225, 210)
  assert.ok(s.path < -78 && s.path > -90)
  assert.ok(s.speed > 215)
  const steep = { speed: 80, bank: 0, path: 80 }
  for (let i = 0; i < 25; i++) turn(steep, 80, 'transport', 0.04, 1, 80)
  assert.ok(steep.speed < 75)
})
test('overload is cumulative, aircraft specific and terminal until reset', () => {
  let s = { ias: 130, mach: 0.2, load: 3.7 }
  assert.equal(assess(s, 'trainer', 1).damage, 0)
  s = assess(s, 'transport', 0.1)
  assert.ok(s.damage > 0 && !s.failure)
  for (let i = 0; i < 300; i++) s = assess(s, 'transport', 0.01)
  assert.equal(s.failure, 'Structural overload')
  assert.equal(assess({ ...s, load: 1 }, 'transport', 5).failure, s.failure)
  assert.equal(assess({ load: 1, ias: 300, mach: 0.3 }, 'trainer', 2).failure, 'Overspeed failure')
})
test('airport approach points towards the selected end of every runway', async () => {
  const { approach, runway } = await import('../deck/flight.mjs')
  assert.equal(Object.keys(ports).length, 31)
  for (const port of Object.values(ports))
    for (const strip of port.strips) {
      const r = runway(strip),
        other = runway(strip, true)
      assert.ok(
        Math.abs(Math.abs(r.heading - other.heading) - 180) < 0.1 && r.length > 100 && r.width > 0
      )
      const o = approach(r, port.elevation, true)
      assert.ok(Math.abs(o.alt - port.elevation - 1200) < 0.01)
      assert.ok(Math.abs(runway([['', o.lat, o.lon], r.start, r.width]).heading - r.heading) < 0.15)
    }
})
test('the failure names the main cause and missing readings do no harm', () => {
  assert.equal(assess({ ias: 100, load: 1 }, 'trainer', 1).damage, 0)
  assert.equal(assess({ ias: 100, mach: NaN, load: 1 }, 'trainer', 1).damage, undefined)
  let s = { ias: 300, mach: 0.3, load: 1 }
  while ((s.damage || 0) < 0.99) s = assess(s, 'trainer', 0.001)
  s = assess({ ...s, ias: 100, load: 9 }, 'trainer', 1)
  assert.equal(s.failure, 'Overspeed failure')
})
