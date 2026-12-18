const test = require('node:test')
const assert = require('node:assert/strict')
const ports = require('../deck/ports.json')

test('Deck daylight is geographically consistent across airports and UTC boundaries', async () => {
  const { solarHour } = await import('../deck/daylight.mjs')
  assert.equal(solarHour('noon', -75), 17)
  assert.equal(solarHour('noon', 150), 2)
  for (const { strips } of Object.values(ports)) {
    const [, lat, lon] = strips[0][0]
    const utc = ['morning', 'noon', 'afternoon', 'evening'].map((name) => solarHour(name, lon, lat))
    assert.ok(utc.every((hour, i) => Number.isFinite(hour) && (!i || hour > utc[i - 1])))
    assert.ok(Math.abs(utc[1] + lon / 15 - 12) < 1e-8)
  }
  assert.ok(solarHour('evening', -150, 61) > 24)
  assert.ok(solarHour('morning', 151, -34) < 0)
})

test('Deck quality caps GPU pixels and reserves directional shadows for detail mode', async () => {
  const { detail } = await import('../deck/daylight.mjs')
  for (const [w, h, dpr] of [
    [390, 844, 3],
    [1920, 1080, 2],
    [3840, 2160, 1],
    [0, 0, 1],
  ]) {
    const profiles = ['economy', 'balanced', 'studio'].map((name) => detail(name, w, h, dpr))
    assert.deepEqual(
      profiles.map((p) => p.shadows),
      [false, false, true]
    )
    for (const [i, p] of profiles.entries()) {
      assert.ok(p.scale > 0 && p.scale <= 2)
      assert.ok(w * h * p.scale ** 2 <= [1080000, 2800000, 5500000][i] + 1)
      if (i) assert.ok(p.scale >= profiles[i - 1].scale && p.error < profiles[i - 1].error)
    }
  }
})

test('Runway surfaces retain both endpoint markings across every airport', async (t) => {
  const { runway } = await import('../deck/flight.mjs')
  const { pavement } = await import('../deck/daylight.mjs')
  const labels = []
  const ctx = {
    scale() {},
    save() {},
    restore() {},
    rotate() {},
    translate() {},
    createLinearGradient() {
      return { addColorStop() {} }
    },
    fillText(id) {
      labels.push(id)
    },
    fillRect(x, y, w, h) {
      assert.ok([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0)
    },
  }
  global.document = { createElement: () => ({ getContext: () => ctx }) }
  t.after(() => {
    delete global.document
  })
  for (const { strips } of Object.values(ports)) {
    for (const strip of strips) {
      const sheet = pavement(runway(strip))
      assert.equal(sheet.height, 2048)
      assert.deepEqual(labels.splice(0), [strip[0][0], strip[1][0]])
    }
  }
})
