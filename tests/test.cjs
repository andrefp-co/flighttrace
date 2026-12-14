const assert = require('node:assert/strict')
const fs = require('node:fs')
const Flight = require('../engine')
const input = 'time_ms,alt_m,battery_v,lat,lon,event\n500,8,,40,-74,"a,b"\n1500,15,12,40.001,-74,'
const d = Flight.csv(input)
assert.equal(d.duration, 1)
assert.equal(d.events[0].label, 'a,b')
assert.equal(d.signals['Battery · V'].v.length, 1)
assert.equal(d.signals['Altitude · m'].v[1], 15)
assert.ok(Math.abs(d.path[1].n - 111.195) < 0.001)
assert.equal(Flight.csv('timestamp;v\n1000000;1\n3000000;2').duration, 2)
assert.equal(Flight.csv('time_s,x\n0,1\n4,0').events.length, 1)
assert.throws(() => Flight.csv('time_s,x\n2,3\n1,1'), /backwards/)
assert.throws(() => Flight.csv('t,x,x\n1,1,1'), /unique/)
assert.throws(() => Flight.ulog(new ArrayBuffer(50)), /Invalid/)

// Construct a self-contained version 1 ULog with two attitude messages.
const rec = (tag, payload) => {
  const h = Buffer.alloc(3)
  h.writeUInt16LE(payload.length)
  h[2] = tag.charCodeAt()
  return Buffer.concat([h, Buffer.from(payload)])
}
function attitude(us, q) {
  const b = Buffer.alloc(26)
  b.writeBigUInt64LE(BigInt(us), 2)
  q.forEach((n, i) => b.writeFloatLE(n, 10 + i * 4))
  return rec('D', b)
}
const fixture = Buffer.concat([
  Buffer.from([85, 76, 111, 103, 1, 18, 53, 1]),
  Buffer.alloc(8),
  rec('F', 'vehicle_attitude:uint64_t timestamp;float[4] q;'),
  rec('A', '\0\0\0vehicle_attitude'),
  attitude(1000000, [1, 0, 0, 0]),
  rec('O', [25, 0]),
  attitude(3000000, [1, 0, 0, 1]),
])
const parse = (b) => Flight.ulog(Uint8Array.from(b).buffer)
const log = parse(fixture)
assert.equal(log.duration, 2)
assert.equal(log.dropouts, 1)
assert.ok(Math.abs(log.signals['Yaw · °'].v[1] - 90) < 1e-5)
assert.throws(() => parse(fixture.subarray(0, -1)), /two distinct/)
const cut = parse(Buffer.concat([fixture, attitude(4000000, [1, 0, 0, 0]).subarray(0, -1)]))
assert.equal(cut.signals['Yaw · °'].v.length, 2)
assert.match(cut.notes.join(), /Incomplete ULog record/)
if (process.argv[2]) {
  const real = parse(fs.readFileSync(process.argv[2]))
  assert.equal(real.dropouts, 4)
  assert.equal(real.signals['Roll · °'].t.length, 6461)
  assert.equal(real.signals['Local height · m'].t.length, 678)
}
if (process.argv[3]) {
  const real = parse(fs.readFileSync(process.argv[3]))
  assert.equal(real.path.length, 215)
  assert.equal(Object.keys(real.signals).length, 22)
}

// CSV boundaries, malformed inputs and timestamp precision
const tsv = Flight.csv('time_s\tv\tevent\r\n1\t1\t\r\n2\t2\t\r\n')
assert.equal(tsv.duration, 1)
assert.equal(Flight.csv('time_ms,v\n1700000000000,1\n1700000000100,2').duration, 0.1)
const edge = Flight.csv('t,x,event\n0,,Start\n1,4,\n2,5,\n3,,End')
assert.equal(edge.duration, 3)
assert.deepEqual(
  edge.events.map((e) => e.t),
  [0, 3]
)
assert.deepEqual([...edge.signals['CSV · x'].t], [1, 2])
assert.throws(() => Flight.csv('t,x\n0,\n1,'), /numeric/)
assert.throws(() => Flight.csv('t,x\n0,1e308\n1,0'), /range/)
assert.throws(() => Flight.csv('t,x\n0,"1\n1,0'), /quote/)
assert.throws(() => parse(Buffer.concat([fixture, rec('B', [0])])), /flag/)
assert.throws(
  () => parse(Buffer.concat([fixture, rec('B', [...Array(8).fill(0), 1, ...Array(31).fill(0)])])),
  /incompatible/
)

// Verify inclusive windows, ties, sparse readings and gap-aware estimates.
const R = require('../analysis')
const series = { t: [0, 1, 1, 2, 10, 11], v: [1, 0, 3, 3, 2, 1], gap: 5 }
const all = R.measure(series, 0, 11)
assert.equal(all.count, 6)
assert.equal(all.mean, 10 / 6)
assert.equal(all.peak, 1)
assert.equal(all.trough, 1)
assert.equal(all.gaps, 1)
assert.equal(all.longestGap, 8)
assert.equal(all.gapStart, 2)
assert.equal(R.measure(series, 1, 1).count, 2)
assert.equal(R.measure(series, 3, 9).min, null)
assert.equal(R.reading(series, 3), null)
assert.equal(R.reading(series, 0, 3, 9), null)
assert.deepEqual(R.reading(series, 10), { t: 10, v: 2 })
assert.deepEqual(R.charge(series, all), { mAh: 5 / 3.6, seconds: 3 })
assert.equal(R.charge(series, R.measure(series, 2, 10)), null)
const points = [
  { t: 0, e: 0, n: 0 },
  { t: 1, e: 3, n: 4 },
  { t: 10, e: 8, n: 8 },
]
assert.equal(R.track(points, 0, 10, 2), 5)
assert.equal(R.track(points, 1, 10, 2), null)
const sample = Flight.csv(fs.readFileSync('example.csv', 'utf8'))
assert.equal(sample.duration, 10)
assert.equal(sample.path.length, 11)
assert.equal(Flight.gapLimit([0, 1, 10]), 5)
assert.equal(Flight.gapLimit([0, 0, 0, 1, 2]), 5)
console.log('FlightTrace tests passed')
