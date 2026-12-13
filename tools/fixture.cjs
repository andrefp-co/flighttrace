'use strict'
// Build a compact numeric excerpt, without identifiers or geographic coordinates.
const fs = require('node:fs')
const crypto = require('node:crypto')
const Flight = require('../engine')
const input = fs.readFileSync(process.argv[2])
const sha256 = crypto.createHash('sha256').update(input).digest('hex')
if (sha256 !== '4b43a23a7b7f649004facba5c7835d800bbc8cc13e71cbc96678d971451e3d7e') {
  throw Error('Expected the pinned PX4 sample_px4_events.ulg fixture.')
}
const log = Flight.ulog(Uint8Array.from(input).buffer)
const signals = {}
for (const key of [
  'Local height · m',
  'Ground speed · m/s',
  'Battery · V',
  'Acceleration · m/s²',
  'Climb · m/s',
  'Roll · °',
  'Pitch · °',
  'Yaw · °',
  'GPS error · m',
  'Satellites',
  'GPS fix',
  'Charge · %',
]) {
  const s = log.signals[key],
    t = [],
    v = []
  let last = -1
  for (let i = 0; i < s.t.length; i++) {
    const bucket = Math.floor(s.t[i] * 10)
    if (bucket === last) continue
    last = bucket
    t.push(Math.round(s.t[i] * 1e6) / 1e6)
    v.push(Number(s.v[i].toPrecision(9)))
  }
  signals[key] = { t, v, gap: Flight.gapLimit(t) }
}
const sample = {
  ...log,
  signals,
  source: 'PX4 test fixture',
  notes: [
    'PX4/pyulog • sample_px4_events.ulg • first reading per 100 ms bin • local track at original rate',
  ],
  sha256,
}
delete sample.geoPath
fs.writeFileSync(
  'data/fixture.js',
  '// Numeric excerpt from PX4/pyulog. See PX4-LICENSE.md and fixture.cjs.\nconst px4Sample = ' +
    JSON.stringify(sample) +
    '\n'
)
