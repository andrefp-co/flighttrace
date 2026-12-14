const test = require('node:test'),
  assert = require('node:assert/strict')
const H = require('../hardware'),
  C = require('../components'),
  T = require('../trainer'),
  S = require('../scope')
test('rounded plate volume accounts for corner cuts and bore', () => {
  const expected = (50 * 30 - (4 - Math.PI) * 9 - Math.PI * 25) * 8e-9
  assert.ok(Math.abs(C.volume(H.solid('Plate', 50, 30, 8, 10, 3)) / expected - 1) < 0.002)
  assert.throws(() => H.solid('Plate', 50, 30, 8, 10, 15))
})
test('KiCad copper follows the return layer selector', () => {
  const board = (returnLayer) => H.files({ ...H.initial, returnLayer })['board.kicad_pcb']
  const back = /\(segment .*\(layer "B.Cu"\)/
  assert.match(board('B.Cu'), back)
  assert.doesNotMatch(board('F.Cu'), back)
  assert.match(board('B.Cu'), /\(segment .*\(layer "F.Cu"\)/)
})
test('compare differential scope measurements only within overlap', () => {
  const compare = (body) =>
    S.compare(
      [
        { t: 0, v_a: 1, v_b: 1 },
        { t: 1, v_a: 4, v_b: 2 },
      ],
      { a: 'a', b: 'b' },
      'time_s,voltage_v\n' + body
    )
  assert.deepEqual(compare('-1,99\n0.5,1\n1,3\n2,99'), { n: 2, peak: 1, rms: Math.sqrt(0.5) })
  assert.throws(() => compare('0,1\n0,2'))
  assert.throws(() => compare('1,1\n2,2'))
  assert.ok(S.microstrip(1, 4, 1) > S.microstrip(1, 4, 2))
})
test('trainer tracks climb and turn targets over 500 physics steps', () => {
  let s = {
    lat: 45,
    lon: 2,
    alt: 2600,
    speed: 55,
    bank: 0,
    path: 0,
    time: 0,
    heading: 180,
    distance: 0,
  }
  for (let i = 0; i < 500; i++)
    s = T.advance(s, { bank: 30, path: 3, speed: 55 }, { wind: 0, gust: 0, from: 0, offset: 0 })
  // A 3 degree climb in a 30 degree bank is inside the power available at 2,600 m.
  assert.ok(s.alt > 2624 && s.alt < 2626)
  assert.ok(s.heading > 237 && s.heading < 239)
  assert.ok(Math.abs(s.speed - 55) < 0.01)
  assert.ok(s.throttle < 1)
  // A 5 degree climb is not: with engine power falling with height the throttle
  // saturates and speed decays instead of holding.
  let steep = { ...s, alt: 2600, speed: 55, path: 0, bank: 0, time: 0 }
  for (let i = 0; i < 500; i++)
    steep = T.advance(
      steep,
      { bank: 30, path: 5, speed: 55 },
      { wind: 0, gust: 0, from: 0, offset: 0 }
    )
  assert.equal(steep.throttle, 1)
  assert.ok(steep.speed < 54)
})
