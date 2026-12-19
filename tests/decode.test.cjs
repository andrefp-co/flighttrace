'use strict'
// Decoder regression tests. Every input here is synthetic and built in memory.
// Expected values come from the ULog and DataFlash layouts, not from FlightTrace output.
const test = require('node:test'),
  assert = require('node:assert/strict')
const Flight = require('../engine'),
  D = require('../diagnostics'),
  Inspector = require('../inspect'),
  Capture = require('../stream')
const buffer = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
const round = (x) => Math.round(x * 1e9) / 1e9
const values = (s) => Array.from(s.v, round),
  times = (s) => Array.from(s.t, round)

// DataFlash: FMT is 89 bytes, every record starts A3 95 type.
const DF = { b: 1, B: 1, M: 1, h: 2, H: 2, c: 2, C: 2, i: 4, I: 4, e: 4, E: 4, L: 4, f: 4 }
Object.assign(DF, { n: 4, N: 16, Z: 64, d: 8, q: 8, Q: 8 })
const dfLength = (format) => 3 + [...format].reduce((n, c) => n + DF[c], 0)
function dfFmt(type, name, format, labels) {
  const b = Buffer.alloc(89)
  b.set([163, 149, 128, type, dfLength(format)])
  b.write(name, 5)
  b.write(format, 9)
  b.write(labels, 25)
  return b
}
function dfRec(type, format, row) {
  const b = Buffer.alloc(dfLength(format))
  b.set([163, 149, type])
  let p = 3
  ;[...format].forEach((c, i) => {
    const v = row[i]
    if (c === 'Q') b.writeBigUInt64LE(BigInt(v), p)
    else if (c === 'q') b.writeBigInt64LE(BigInt(v), p)
    else if (c === 'd') b.writeDoubleLE(v, p)
    else if (c === 'f') b.writeFloatLE(v, p)
    else if ('IE'.includes(c)) b.writeUInt32LE(v, p)
    else if ('ieL'.includes(c)) b.writeInt32LE(v, p)
    else if ('HC'.includes(c)) b.writeUInt16LE(v, p)
    else if ('hc'.includes(c)) b.writeInt16LE(v, p)
    else if ('BM'.includes(c)) b.writeUInt8(v, p)
    else if (c === 'b') b.writeInt8(v, p)
    else b.write(String(v), p)
    p += DF[c]
  })
  return b
}
const FMTU = [123, 'FMTU', 'QBNN', 'TimeUS,FmtType,UnitIds,MultIds']
// Layouts copied from the ArduPilot LogStructure definitions (4.x generation).
const BAT = [65, 'BAT', 'QBfffffcfBBB']
BAT.push('TimeUS,Inst,Volt,VoltR,Curr,CurrTot,EnrgTot,Temp,Res,RemPct,H,SH')
const VIBE = [66, 'VIBE', 'QBfffI', 'TimeUS,IMU,VibeX,VibeY,VibeZ,Clip']
const GPS = [67, 'GPS', 'QBBIHBcLLeffffB']
GPS.push('TimeUS,I,Status,GMS,GWk,NSats,HDop,Lat,Lng,Alt,Spd,GCrs,VZ,Yaw,U')
const BARX = [68, 'BARO', 'QBff', 'TimeUS,Bn,Alt,CRt']

// Two batteries, three vibration instances, two receivers, two barometers.
function modern({ units = true, batteryMult = '0' } = {}) {
  const parts = [dfFmt(...FMTU), dfFmt(...BAT), dfFmt(...VIBE), dfFmt(...GPS)]
  if (units) {
    parts.push(
      dfFmt(121, 'UNIT', 'QbZ', 'TimeUS,Id,Label'),
      dfFmt(122, 'MULT', 'Qbd', 'TimeUS,Id,Mult')
    )
    for (const [id, label] of Object.entries({ A: 'A', v: 'V', m: 'm', n: 'm/s', o: 'm/s/s' }))
      parts.push(dfRec(121, 'QbZ', [1, id.charCodeAt(), label]))
    for (const [id, mult] of Object.entries({ 0: 1, B: 1e-2, C: 1e-3, F: 1e-6, G: 1e-7 }))
      parts.push(dfRec(122, 'Qbd', [1, id.charCodeAt(), mult]))
    parts.push(
      dfFmt(...BARX),
      dfRec(123, 'QBNN', [1, 65, 's#vvAaXOw%-%', 'F-00' + batteryMult + 'C0?0000']),
      dfRec(123, 'QBNN', [1, 66, 's#ooo-', 'F-000-']),
      dfRec(123, 'QBNN', [1, 67, 's#-s-S-DUmnhnh-', 'F--C-0BGGB000--']),
      dfRec(123, 'QBNN', [1, 68, 's#mn', 'F-00'])
    )
  }
  for (let k = 0; k < 5; k++) {
    const us = 5000000 + 100000 * k
    for (const inst of [0, 1]) {
      const volt = inst ? 24 : 16 - 0.25 * k,
        amp = inst ? 50 : 4 + k
      parts.push(dfRec(65, BAT[2], [us, inst, volt, volt, amp, 0, 0, 2500, 0, 90, 1, 1]))
      const alt = inst ? 50000 : 10000 + 100 * k
      parts.push(
        dfRec(67, GPS[2], [
          us,
          inst,
          3,
          0,
          2200,
          12 - inst,
          90,
          inst ? 100000000 : 475000000,
          inst ? 200000000 : 85000000,
          alt,
          inst ? 40 : 2 + k,
          0,
          0,
          0,
          1,
        ])
      )
      if (units) parts.push(dfRec(68, 'QBff', [us, inst, inst ? 900 : 3 + k, 0.5]))
    }
    for (const imu of [0, 1, 2])
      parts.push(dfRec(66, VIBE[2], [us, imu, 1 + k + 10 * imu, 2, 3, 0]))
  }
  return Buffer.concat(parts)
}
// ArduCopter 3.2 generation: millisecond clock, GPS TimeMS is GPS time of week.
function legacy() {
  const parts = [
    dfFmt(70, 'ATT', 'IccccCC', 'TimeMS,DesRoll,Roll,DesPitch,Pitch,DesYaw,Yaw'),
    dfFmt(
      71,
      'GPS',
      'BIHBcLLeeEefI',
      'Status,TimeMS,Week,NSats,HDop,Lat,Lng,RelAlt,Alt,Spd,GCrs,VZ,T'
    ),
    dfFmt(72, 'CURR', 'IhIhhhf', 'TimeMS,ThrOut,ThrInt,Volt,Curr,Vcc,CurrTot'),
  ]
  for (let k = 0; k < 10; k++) {
    const ms = 10000 + 100 * k
    parts.push(dfRec(70, 'IccccCC', [ms, 0, 100 * k, 0, -50, 0, 9000]))
    parts.push(dfRec(72, 'IhIhhhf', [ms, 500, 0, 1210, 550, 5000, 12]))
    if (k % 2 === 0)
      parts.push(
        dfRec(71, 'BIHBcLLeeEefI', [
          3,
          345600000 + 100 * k,
          1800,
          9,
          120,
          475000000,
          85000000,
          1500,
          40000 + 100 * k,
          250,
          0,
          0,
          ms,
        ])
      )
  }
  return Buffer.concat(parts)
}

// ULog: 16 byte header, then records of uint16 length, type, payload.
function ulRec(type, payload) {
  const h = Buffer.alloc(3)
  h.writeUInt16LE(payload.length)
  h[2] = type.charCodeAt()
  return Buffer.concat([h, Buffer.from(payload)])
}
const ulHead = () => Buffer.concat([Buffer.from([85, 76, 111, 103, 1, 18, 53, 1]), Buffer.alloc(8)])
const ulSub = (instance, id, name) =>
  ulRec('A', Buffer.concat([Buffer.from([instance, id, 0]), Buffer.from(name)]))
function ulBattery(id, us, volt, amp) {
  const b = Buffer.alloc(22)
  b.writeUInt16LE(id)
  b.writeBigUInt64LE(BigInt(us), 2)
  b.writeFloatLE(volt, 10)
  b.writeFloatLE(amp, 14)
  b.writeFloatLE(0.5, 18)
  return ulRec('D', b)
}
const batteryFormat = ulRec(
  'F',
  'battery_status:uint64_t timestamp;float voltage_v;float current_a;float remaining;'
)
function px4({ origin = 2000000, step = 100000, count = 8, second = false, extra = [] } = {}) {
  const parts = [ulHead(), ulRec('B', Buffer.alloc(40)), batteryFormat, ...extra]
  parts.push(ulSub(0, 0, 'battery_status'))
  if (second) parts.push(ulSub(1, 1, 'battery_status'))
  for (let k = 0; k < count; k++) {
    parts.push(ulBattery(0, origin + step * k, 16 - 0.25 * k, 4 + k))
    if (second) parts.push(ulBattery(1, origin + step * k, 24, 50))
  }
  return Buffer.concat(parts)
}
const fixtures = { modern, legacy, px4 }

test('DataFlash keeps one sensor instance for Inst, IMU and FMTU instance fields', () => {
  for (const units of [true, false]) {
    const log = Flight.binary(buffer(modern({ units })))
    assert.deepEqual(values(log.signals['Battery · V']), [16, 15.75, 15.5, 15.25, 15])
    assert.deepEqual(values(log.signals['Current · A']), [4, 5, 6, 7, 8])
    assert.deepEqual(values(log.signals['Vibe X · m/s²']), [1, 2, 3, 4, 5])
    assert.deepEqual(values(log.signals['MSL altitude · m']), [100, 101, 102, 103, 104])
    assert.deepEqual(values(log.signals['Satellites']), [12, 12, 12, 12, 12])
    assert.deepEqual(times(log.signals['Battery · V']), [0, 0.1, 0.2, 0.3, 0.4])
    assert.ok(log.geoPath.every((p) => Math.abs(p.lat - 47.5) < 1e-9))
    if (units) assert.deepEqual(values(log.signals['Height · m']), [3, 4, 5, 6, 7])
    assert.match(log.notes.join(), /Primary sensor instances only/)
    assert.doesNotMatch(log.notes.join(), /unit/i)
  }
})

test('DataFlash unit metadata that contradicts the channel label produces a note', () => {
  const log = Flight.binary(buffer(modern({ batteryMult: 'C' })))
  assert.match(log.notes.join(), /BAT Curr.*unit/i)
})

test('DataFlash millisecond generation: GPS uses system time, integer CURR is not shown as volts', () => {
  const log = Flight.binary(buffer(legacy()))
  assert.equal(Math.round(log.duration * 1e9) / 1e9, 0.9)
  assert.deepEqual(times(log.signals['MSL altitude · m']), [0, 0.2, 0.4, 0.6, 0.8])
  assert.deepEqual(values(log.signals['MSL altitude · m']), [400, 402, 404, 406, 408])
  assert.deepEqual(values(log.signals['Roll · °']), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  assert.equal(log.signals['Battery · V'], undefined)
  assert.equal(log.signals['Current · A'], undefined)
  assert.match(log.notes.join(), /CURR/)
})

test('DataFlash records without a time field are reported', () => {
  const data = Buffer.concat([
    dfFmt(70, 'ATT', 'IccccCC', 'TimeMS,DesRoll,Roll,DesPitch,Pitch,DesYaw,Yaw'),
    dfFmt(73, 'BARO', 'ff', 'Alt,CRt'),
    dfRec(70, 'IccccCC', [0, 0, 100, 0, 0, 0, 0]),
    dfRec(73, 'ff', [5, 0]),
    dfRec(70, 'IccccCC', [100, 0, 200, 0, 0, 0, 0]),
  ])
  const log = Flight.binary(buffer(data))
  assert.equal(log.signals['Height · m'], undefined)
  assert.match(log.notes.join(), /time field/)
})

test('DataFlash cut at any byte keeps the complete records and notes the partial tail', () => {
  const head = dfFmt(...BAT),
    late = dfFmt(...VIBE),
    row = (k) => dfRec(65, BAT[2], [1000000 * (k + 1), 0, 16 - k, 16, k, 0, 0, 0, 0, 0, 1, 1])
  const parts = [
    head,
    row(0),
    row(1),
    row(2),
    late,
    row(3),
    dfRec(66, VIBE[2], [5e6, 0, 1, 2, 3, 0]),
  ]
  const full = Buffer.concat(parts)
  // Byte offsets where each BAT record is complete.
  const ends = [1, 2, 3, 5].map((n) => Buffer.concat(parts.slice(0, n + 1)).length)
  const boundaries = parts.map((_, i) => Buffer.concat(parts.slice(0, i + 1)).length)
  for (let cut = ends[1]; cut < full.length; cut++) {
    const expected = ends.filter((end) => end <= cut).length
    let log
    assert.doesNotThrow(() => (log = Flight.binary(buffer(full.subarray(0, cut)))), 'cut ' + cut)
    assert.deepEqual(values(log.signals['Battery · V']), [16, 15, 14, 13].slice(0, expected))
    assert.equal(log.notes.join().includes('Partial'), !boundaries.includes(cut), 'cut ' + cut)
  }
})

test('ULog cut inside the final record keeps earlier samples and adds a note', () => {
  const full = px4({ count: 4 }),
    record = ulBattery(0, 0, 0, 0).length,
    start = full.length - 4 * record
  for (let cut = start + 2 * record; cut < full.length; cut++) {
    const expected = Math.floor((cut - start) / record)
    let log
    assert.doesNotThrow(() => (log = Flight.binary(buffer(full.subarray(0, cut)))), 'cut ' + cut)
    assert.deepEqual(
      values(log.signals['Battery · V']),
      [16, 15.75, 15.5, 15.25].slice(0, expected)
    )
    assert.equal(
      log.notes.join().includes('Incomplete'),
      (cut - start) % record !== 0,
      'cut ' + cut
    )
  }
})

test('ULog epoch microsecond timestamps keep their spacing', () => {
  // PX4 SITL logs use epoch microseconds, about 1.7e15.
  const log = Flight.binary(buffer(px4({ origin: 1710773350346000, step: 4000, count: 200 })))
  const t = log.signals['Current · A'].t
  assert.equal(t.length, 200)
  let worst = 0
  for (let k = 0; k < t.length; k++) worst = Math.max(worst, Math.abs(t[k] - k * 0.004))
  assert.ok(worst < 1e-12, 'worst timestamp error ' + worst + ' s')
  assert.ok(Math.abs(log.duration - 0.796) < 1e-12)
})

test('ULog secondary instances and unsupported layouts are reported, not merged', () => {
  const log = Flight.binary(buffer(px4({ second: true })))
  assert.deepEqual(
    values(log.signals['Battery · V']),
    [16, 15.75, 15.5, 15.25, 15, 14.75, 14.5, 14.25]
  )
  assert.match(log.notes.join(), /Primary topic instances only/)
  const nested = px4({
    extra: [
      ulRec('F', 'airspeed:uint64_t timestamp;sample_t indicated_airspeed_m_s;'),
      ulSub(0, 2, 'airspeed'),
    ],
  })
  assert.match(Flight.binary(buffer(nested)).notes.join(), /Unsupported layout for airspeed/)
  assert.deepEqual(Flight.binary(buffer(px4())).notes, [])
})

test('ULog and DataFlash clock resets and duplicate timestamps stay visible', () => {
  const reset = Buffer.concat([px4({ count: 4 }), ulBattery(0, 2100000, 9, 9)])
  const log = Flight.binary(buffer(reset))
  assert.deepEqual(values(log.signals['Battery · V']), [16, 15.75, 15.5, 15.25])
  assert.match(log.notes.join(), /Out-of-order/)
  const twice = Buffer.concat([px4({ count: 3 }), ulBattery(0, 2200000, 15, 7)])
  assert.deepEqual(times(Flight.binary(buffer(twice)).signals['Battery · V']), [0, 0.1, 0.2, 0.2])
  const row = (us, v) => dfRec(65, BAT[2], [us, 0, v, v, 1, 0, 0, 0, 0, 0, 1, 1])
  const reboot = Buffer.concat([dfFmt(...BAT), row(9e6, 16), row(10e6, 15), row(1e6, 14)])
  const df = Flight.binary(buffer(reboot))
  assert.deepEqual(values(df.signals['Battery · V']), [16, 15])
  assert.match(df.notes.join(), /Out-of-order/)
})

test('CSV line endings, byte order mark, quoting and time units', () => {
  const expected = { t: [0, 0.5, 1.5], v: [12, 11.5, 11] }
  for (const text of [
    'time_s,battery_v\r\n10,12\r\n10.5,11.5\r\n11.5,11\r\n',
    '﻿time_s,battery_v\n10,12\n10.5,11.5\n11.5,11',
    '﻿"time_s","battery_v"\r"10","12"\r"10.5","11.5"\r"11.5","11"',
    'time_ms;battery_v\n10000;12\n10500;11.5\n11500;11',
    'time_us\tbattery_v\n10000000\t12\n10500000\t11.5\n11500000\t11',
    'timestamp,battery_v\n10000000,12\n10500000,11.5\n11500000,11',
    'Time (ms),battery_v\n1700000010000,12\n1700000010500,11.5\n1700000011500,11',
  ]) {
    const s = Flight.csv(text).signals['Battery · V']
    assert.deepEqual({ t: times(s), v: values(s) }, expected, JSON.stringify(text))
  }
  assert.throws(() => Flight.csv('time_s,x\n0,1\n2,2\n1,3'), /backwards/)
  assert.deepEqual(
    times(Flight.csv('time_s,x\n0,1\n1,2\n1,3\n2,4').signals['CSV · x']),
    [0, 1, 1, 2]
  )
})

test('CSV cells that are not decimal numbers are counted in a note', () => {
  const comma = Flight.csv('time_s;battery_v;current_a\n0;12;1\n1;11,5;2\n2;11;3\n3;10,5;4')
  assert.deepEqual(values(comma.signals['Battery · V']), [12, 11])
  assert.match(comma.notes.join(), /2 non-numeric cells ignored/)
  const hex = Flight.csv('time_s,x\n0,0x10\n1,7\n2,abc\n3,inf\n4,8')
  assert.deepEqual(values(hex.signals['CSV · x']), [7, 8])
  assert.match(hex.notes.join(), /3 non-numeric cells ignored/)
  const blank = Flight.csv('time_s,x,y\n0,NaN,1e1\n1, 2 ,\n2,nan,-.5\n3,+4.,5E-1')
  assert.deepEqual(values(blank.signals['CSV · x']), [2, 4])
  assert.deepEqual(values(blank.signals['CSV · y']), [10, -0.5, 0.5])
  assert.deepEqual(blank.notes, [])
})

test('spectrum frequency axis follows the measured sample interval', () => {
  // Synthetic: three 5.0 ms steps then two 5.6 ms steps, so the mean interval is 5.24 ms.
  const t = [0]
  for (let k = 1; k < 4000; k++) t.push(t[k - 1] + (k % 5 < 3 ? 0.005 : 0.0056))
  const r = D.spectrum({ t, v: t.map((x) => Math.sin(2 * Math.PI * 37 * x)) })
  assert.ok(Math.abs(r.resolution_hz - 1 / (512 * 0.00524)) < 1e-3, 'bin ' + r.resolution_hz)
  assert.ok(Math.abs(r.peak_hz - 37) <= r.resolution_hz, 'peak ' + r.peak_hz)
  assert.ok(Math.abs(r.nyquist_hz - 0.5 / 0.00524) < 0.2)
})

test('energy, charge, resistance and correlation match closed forms', () => {
  // 10 Hz voltage and 5 Hz current, two 10 s blocks separated by 50 s without data.
  const v = { t: [], v: [] },
    a = { t: [], v: [] }
  for (const start of [0, 60]) {
    for (let k = 0; k <= 100; k++) {
      v.t.push(start + k * 0.1)
      v.v.push(12)
    }
    for (let k = 0; k <= 50; k++) {
      a.t.push(start + k * 0.2)
      a.v.push(10)
    }
  }
  const p = D.power(v, a)
  assert.ok(Math.abs(p.covered_s - 20) < 1e-9)
  assert.ok(Math.abs(p.net_Wh - (120 * 20) / 3600) < 1e-12)
  assert.ok(Math.abs(p.net_Ah - (10 * 20) / 3600) < 1e-12)
  // V = 16 - 0.08 I with a 6 A square wave, so 80 milliohm and r = -1.
  const volt = { t: [], v: [] },
    amp = { t: [], v: [] }
  for (let k = 0; k < 400; k++) {
    const i = 3 + 6 * (Math.floor(k / 40) % 2)
    volt.t.push(k / 20)
    amp.t.push(k / 20)
    volt.v.push(16 - 0.08 * i)
    amp.v.push(i)
  }
  assert.ok(Math.abs(D.power(volt, amp).apparent_mohm - 80) < 1e-9)
  assert.ok(Math.abs(D.correlation(volt, amp).r + 1) < 1e-12)
  // Offsets a million times larger than the variation must not change r.
  const x = { t: volt.t, v: amp.v.map((i, k) => 1e9 + i + Math.sin(k)) },
    y = { t: volt.t, v: x.v.map((n) => 5 - 2 * (n - 1e9)) }
  assert.ok(Math.abs(D.correlation(x, y).r + 1) < 1e-9)
})

test('robust scan score is the deviation over 1.4826 MAD on a hand-checked series', () => {
  // Forty bins cycling 9, 10, 11 have median 10 and MAD 1. Two bins at 20 follow.
  const v = Array.from({ length: 42 }, (_, i) => (i < 40 ? 9 + (i % 3) : 20))
  const scan = Inspector.scan({ t: v.map((_, i) => i * 0.25), v, gap: 0.5 })
  assert.equal(scan.total, 1)
  const [e] = scan.episodes
  assert.deepEqual([e.start, e.end, e.count, e.direction], [10, 10.25, 2, 'high'])
  assert.equal(e.center, 10)
  assert.ok(Math.abs(e.scale - 1.4826) < 1e-12)
  assert.ok(Math.abs(e.score - 10 / 1.4826) < 1e-12)
})

test('live capture rejects cells that are not decimal numbers', () => {
  const input = new Capture()
  input.push('\ufefftime_ms,battery_v\r\n0,12\r\n100,0x10\r\n200,11.5\r\n300,1e1\r\n')
  assert.deepEqual(input.rows, [
    [0, 12],
    [200, 11.5],
    [300, 10],
  ])
  assert.equal(input.skipped, 1)
})
module.exports = fixtures

test('DataFlash skips damaged bytes and rejects a false sync inside them', () => {
  const row = (k) => dfRec(65, BAT[2], [1000000 * (k + 1), 0, 16 - k, 16, k, 0, 0, 0, 0, 0, 1, 1])
  const garbage = Buffer.concat([Buffer.from([53, 163, 149, 65]), Buffer.alloc(75, 41)])
  const log = Flight.binary(
    buffer(Buffer.concat([dfFmt(...BAT), row(0), row(1), garbage, row(3), row(4)]))
  )
  assert.deepEqual(values(log.signals['Battery · V']), [16, 15, 13, 12])
  assert.match(log.notes.join(' '), /skipping 79 bytes/)
})

test('surplus duplicate voltage timestamps do not hide later energy or log differences', () => {
  const rows = ['t,current_a,battery_v']
  for (let i = 0; i < 100; i++) rows.push(i / 10 + ',1,12')
  const baseline = Flight.csv(rows.join('\n'))
  rows.splice(26, 0, '2.5,,12', '2.5,,12')
  const { power } = D.run(Flight.csv(rows.join('\n')))
  assert.equal(power.pairs, 100)
  assert.equal(power.covered_s, 9.9)
  assert.equal(round(power.net_Wh), 0.033)
  rows[73] = '7,1,10'
  const changed = Flight.csv(rows.join('\n'))
  for (const comparison of [D.compare(baseline, changed), D.compare(changed, baseline)]) {
    const voltage = comparison.find((x) => x.channel === 'Battery · V')
    assert.equal(voltage.n, 100)
    assert.equal(voltage.max, 2)
  }
})

test('peak current uses every measured sample while energy uses time-aligned pairs', () => {
  const lines = ['t,current_a,battery_v']
  for (let i = 0; i < 100; i++) lines.push([i / 10, i === 51 ? -20 : 1, i % 2 ? '' : 12].join(','))
  const report = D.run(Flight.csv(lines.join('\n')), { maxA: 10 })
  assert.equal(report.power.peak_abs_A, 20)
  assert.equal(report.power.peak_s, 5.1)
  assert.equal(report.high.worst_s, report.power.peak_s)
  assert.equal(report.power.pairs, 50)
  assert.equal(round(report.power.mean_W), 12)
})

test('power coverage reports clock gaps and exclusions without filling in lost energy', () => {
  const points = [0, 1, 2, 3, 11, 12, 13, 14]
  const r = D.run(
    Flight.csv(['time_s,current_a,battery_v', ...points.map((t) => t + ',2,12')].join('\n'))
  )
  assert.equal(r.power.covered_s, 6)
  assert.equal(r.power.uncovered_s, 8)
  assert.ok(Math.abs(r.power.coverage_pct - 600 / 14) < 1e-8)
  assert.ok(r.findings.some((f) => /coverage/.test(f.title)))
  assert.equal(r.power.net_Wh, 0.04)
})
