const test = require('node:test'),
  assert = require('node:assert/strict')
const Flight = require('../engine'),
  D = require('../diagnostics'),
  C = require('../components'),
  circuit = require('../circuit'),
  review = require('../review'),
  api = require('../api/flighttrace.cjs')
test('DataFlash binary FMT, little-endian scaling, partial tail and rejection', () => {
  const header = Buffer.alloc(89)
  header.set([163, 149, 128, 67, 15])
  header.write('BAT', 5)
  header.write('QCc', 9)
  header.write('TimeUS,Volt,Curr', 25)
  function row(i) {
    const b = Buffer.alloc(15)
    b.set([163, 149, 67])
    b.writeBigUInt64LE(BigInt(i) * 100000n, 3)
    b.writeUInt16LE(1210, 11)
    b.writeInt16LE(-225, 13)
    return b
  }
  const data = Buffer.concat([header, row(0), row(1), row(2).subarray(0, 7)])
  const r = api.run('diagnose', { dataflash_base64: data.toString('base64') })
  assert.equal(r.duration_s, 0.1)
  assert.equal(r.power.pairs, 2)
  assert.equal(r.power.peak_abs_A, 2.25)
  assert.ok(r.power.net_Wh < 0)
  assert.match(r.notes.join(), /Partial/)
  data[4] = 10
  assert.throws(() => Flight.binary(Uint8Array.from(data).buffer), /layout/)
  assert.throws(() => Flight.binary(new ArrayBuffer(4)))
})
test('known load, spectral line, independent excursion and signed comparisons', () => {
  const lines = ['time_s,battery_v,current_a,accel_x,temp']
  for (let k = 0; k < 3200; k++) {
    const i = 2 + 4 * (Math.floor(k / 200) % 2) + (k >= 2000 && k < 2050 ? 9 : 0)
    lines.push(
      [
        k / 200,
        16 - 0.05 * i,
        i,
        Math.sin((2 * Math.PI * 37 * k) / 200),
        k >= 1900 && k < 2000 ? 70 : 20,
      ].join(',')
    )
  }
  const r = api.run('diagnose', { csv: lines.join('\n'), minV: 15.5, maxA: 8 })
  assert.equal(r.high.count, 50)
  assert.equal(r.low.episodes, 1)
  assert.equal(r.high.first, 10)
  assert.ok(Math.abs(r.power.apparent_mohm - 50) < 1e-8)
  assert.ok(Math.abs(r.spectra[0].peak_hz - 37) < 0.2)
  assert.ok(r.anomalies.some((a) => a.t === 9.5))
  assert.ok(r.correlations.some((a) => a.r < -0.999))
  const a = Flight.csv('t,temp\n1,3\n2,4'),
    b = Flight.csv('t,temp\n4,1\n5,2')
  assert.deepEqual(D.compare(a, b), [{ channel: 'CSV · temp', n: 2, bias: -2, rmse: 2, max: 2 }])
})
test('exclude long gaps, short series, flat voltage and inadequate excitation', () => {
  const r = D.run(
    Flight.csv('time_ms;bus_v;amps\n0;12;1\n100;12;1\n200;12;1\n20000;12;1\n20100;12;1')
  )
  assert.equal(r.power.apparent_mohm, null)
  assert.ok(Math.abs(r.power.covered_s - 0.3) < 1e-9)
  assert.equal(r.stats[r.voltage].gaps, 1)
  assert.equal(r.correlations.length, 0)
  assert.equal(D.spectrum({ v: [1, 2] }), null)
  assert.throws(() => D.run({}, { minV: -1 }))
})
test('material volume and translation dependency remain consistent, reject cycles and open solids', () => {
  const shape = {
    points: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    index: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3],
  }
  const p = { shape, uid: 'a', material: 'Aluminum', scale: [-2, 1, 1], pos: [1, 2, 3] },
    q = { mass: 1, uid: 'b', datum: 'a', delta: [2, 1, -1] }
  C.resolve([q, p])
  assert.equal(p.mass, 900)
  assert.deepEqual(q.pos, [3, 3, 2])
  p.datum = 'b'
  p.delta = [0, 0, 0]
  assert.throws(() => C.resolve([p, q]), /Circular/)
  assert.equal(C.volume({ ...shape, index: shape.index.slice(3) }), null)
})
test('limited SPICE export, drive exclusion and correct sinusoid endpoint', () => {
  const { stage, filter, rc } = circuit.presets
  assert.match(circuit.spice(rc), /R1 vin out 1000/)
  assert.throws(() => circuit.spice(stage))
  const first = circuit.run(filter).rows[0]
  assert.ok(Math.abs(first.v_vin - 2 * Math.sin(200 * Math.PI * first.t)) < 1e-10)
})
test('relative edit, controller grid, thermal and speed gates, link protection', () => {
  const request = 'Increase payload by 30%',
    r = review.run({ request })
  assert.equal(r.candidate.config.mass, 1.56)
  assert.ok(r.candidate.nominal.riseK > 0)
  // At the default 5.5 A limit the step trend of the peak crosses the limit, so no pair is offered.
  assert.equal(review.tune(r).length, 0)
  const best = review.tune(review.run({ request, limits: { peakA: 5.6 } }))[0]
  assert.equal(best.kd, 4)
  const edited = review.run({ request: request + ', gains 24 4' })
  assert.ok(edited.candidate.nominal.drawJ < r.candidate.nominal.drawJ)
  assert.equal(review.run({ request, limits: { maxRise: 0.001 } }).baseline.verdict, 'Fail')
  assert.equal(review.run({ request, limits: { minSpeed: 200 } }).baseline.verdict, 'Fail')
  assert.throws(() => review.run({ request, base: { ...circuit.presets.stage, linkedMass: true } }))
})
