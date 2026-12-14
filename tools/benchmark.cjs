const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  Flight = require('../engine'),
  D = require('../diagnostics')
const alfa = require('node:vm').runInNewContext(
  fs.readFileSync(__dirname + '/../data/alfa-results.js', 'utf8') + ';alfa'
)
let hits = 0,
  controls = 0,
  positives = 0,
  flags = 0
for (const r of alfa.records) {
  const [t, ...series] = r.trace,
    signals = Object.fromEntries(
      series.map((v, i) => [['Airspeed', 'Ground speed', 'Throttle', 'Climb'][i], { t, v }])
    )
  const times = [...new Set(D.run({ signals }).anomalies.map((x) => x.t))].slice(0, 3)
  if (r.onset == null) {
    controls++
    flags += Number(times.length > 0)
  } else {
    positives++
    hits += Number(times.some((t) => Math.abs(t - r.onset) <= 2))
  }
}
console.log({ hits, positives, controls, flags })
if (process.argv[2]) {
  const refs = JSON.parse(fs.readFileSync(0, 'utf8'))
  for (const file of ['sample.ulg', 'sample_px4_events.ulg', 'test.BIN']) {
    const buf = fs.readFileSync(require('path').join(process.argv[2], file)),
      log = Flight.binary(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length))
    let total = 0,
      max = 0
    for (const [key, ref] of Object.entries(refs[file])) {
      const values = log.signals[key].v
      assert.equal(values.length, ref.length, key)
      ref.forEach((v, i) => {
        max = Math.max(max, Math.abs(v - values[i]))
        total++
      })
    }
    console.log(file, { total, max, seconds: log.duration })
    assert.ok(max < 1e-6)
  }
}
