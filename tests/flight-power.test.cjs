'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const F = require('../flight-power.js')

const x = Object.freeze({
  massKg: 2,
  areaM2: 0.45,
  spanM: 1.8,
  clMax: 1.3,
  cd0: 0.04,
  oswald: 0.8,
  efficiency: 0.7,
  auxW: 8,
  availableW: 300,
  usableWh: 90,
  altitudeM: 0,
  deltaC: 0,
  headwindMps: 2,
  stallMargin: 1.3,
  maxSpeedMps: 30,
})
const weather = { altitudeM: [0, 1200], deltaC: [-10, 20], headwindMps: [-2, 8] }
const free = { ...x, headwindMps: 0, auxW: 0, clMax: 5, stallMargin: 1 }
const close = (a, b, eps = 1e-10) =>
  assert.ok(Math.abs(a - b) <= eps, String(a) + ' differs from ' + b)

// Independent coefficient formulation for direct comparisons.
function watts(m, rho, v) {
  const qS = 0.5 * rho * v * v * m.areaM2
  const cl = (m.massKg * 9.80665) / qS
  const ar = m.spanM ** 2 / m.areaM2
  const cd = m.cd0 + (cl * cl) / (Math.PI * ar * m.oswald)
  return m.auxW + (qS * cd * v) / m.efficiency
}
test('1976 US Standard Atmosphere, rounded geopotential reference values', () => {
  for (const [altitudeM, temperature, pressure, density] of [
    [0, 288.15, 101325, 1.225],
    [5000, 255.65, 54020, 0.73612],
    [11000, 216.65, 22632, 0.36392],
  ]) {
    const p = F.analyze({ ...x, altitudeM })
    assert.ok(p.ok)
    close(p.temperatureK, temperature)
    close(p.pressurePa, pressure, 0.5)
    close(p.densityKgM3, density, 5e-6)
    const hot = F.analyze({ ...x, altitudeM, deltaC: 20 })
    close(hot.pressurePa, p.pressurePa)
    close(hot.stallMps / p.stallMps, Math.sqrt((temperature + 20) / temperature))
  }
})
test('zero wind without auxiliary load has closed-form minimum drag and power speeds', () => {
  const p = F.analyze(free)
  const ar = free.spanM ** 2 / free.areaM2
  const bestCl = Math.sqrt(free.cd0 * Math.PI * ar * free.oswald)
  close(p.range.cl, bestCl)
  close(p.endurance.cl, bestCl * Math.sqrt(3))
  close(p.range.speedMps / p.endurance.speedMps, 3 ** 0.25)
  for (const z of [p.range, p.endurance, ...p.curve]) {
    close(z.powerW, watts(free, p.densityKgM3, z.speedMps))
    close(z.powerW * free.efficiency, z.dragN * z.speedMps)
    close(z.rangeKm * z.whPerKm, free.usableWh)
    close(z.rangeKm, (z.groundMps * z.enduranceMin * 60) / 1000)
  }
})
test('sign of wind, battery scaling and speed choices', () => {
  const a = F.analyze(x)
  const b = F.analyze({ ...x, headwindMps: -2 })
  const c = F.analyze({ ...x, usableWh: 45 })
  assert.ok(a.range.rangeKm < b.range.rangeKm)
  assert.ok(a.range.speedMps > b.range.speedMps)
  close(a.range.rangeKm, 2 * c.range.rangeKm)
  close(a.endurance.enduranceMin, 2 * c.endurance.enduranceMin)
  close(a.endurance.speedMps, b.endurance.speedMps)
  assert.deepEqual(F.at(x, a.range.speedMps), a.range)
  assert.deepEqual(F.analyze(x), F.robust(x, {}))
})
test('speed floor, ceiling, power limit, ground progress and low Mach conditions', () => {
  for (const [fields, re] of [
    [{ maxSpeedMps: 3 }, /stall/],
    [{ headwindMps: 30 }, /ground/],
    [{ availableW: 8 }, /power/],
    [{ availableW: 35, headwindMps: 11 }, /power/],
  ]) {
    const z = F.analyze({ ...x, ...fields })
    assert.equal(z.ok, false)
    assert.match(z.reason, re)
    assert.ok(!z.curve)
  }
  const nominal = F.analyze(x)
  const single = F.analyze({ ...x, maxSpeedMps: nominal.minimumMps })
  assert.equal(single.lowMps, single.highMps)
  assert.equal(single.range.speedMps, single.lowMps)
  const fast = F.analyze({ ...x, maxSpeedMps: 160, availableW: 1e8 })
  close(fast.highMps, fast.machCapMps)
  const tight = { ...free, availableW: F.analyze(free).endurance.powerW * 1.000001 }
  const y = F.analyze(tight)
  assert.ok(y.lowMps > y.minimumMps && y.highMps < tight.maxSpeedMps)
  assert.ok(y.highMps - y.lowMps < 0.02)
  for (const speed of [y.lowMps, y.highMps]) close(F.at(tight, speed).powerW, tight.availableW)
  for (const speed of [y.lowMps - 1e-5, y.highMps + 1e-5, NaN])
    assert.equal(F.at(tight, speed).ok, false)
})
test('kink optimum when limiting density switches', () => {
  const box = { altitudeM: [0, 11000] }
  const r = F.robust(free, box)
  const [l, h] = r.densityRangeKgM3
  for (const z of [r.range, r.endurance]) {
    close(watts(free, l, z.speedMps), watts(free, h, z.speedMps))
    assert.deepEqual(z, F.at(free, z.speedMps, box))
  }
  close(r.range.speedMps, r.endurance.speedMps)
  assert.ok(r.range.speedMps > r.lowMps && r.range.speedMps < r.highMps)
})
test('the continuous weather result covers intermediate conditions at each fixed speed', () => {
  const r = F.robust(x, weather)
  assert.equal(r.curve.length, 65)
  assert.ok(r.range.rangeKm < F.analyze(x).range.rangeKm)
  for (let altitudeM = 0; altitudeM <= 1200; altitudeM += 100)
    for (let deltaC = -10; deltaC <= 20; deltaC += 2) {
      const rho = F.analyze({ ...x, altitudeM, deltaC }).densityKgM3
      for (const z of [r.range, r.endurance, ...r.curve]) {
        const power = watts(x, rho, z.speedMps)
        assert.ok(power <= z.powerW + 1e-10)
        assert.ok(z.powerW <= x.availableW)
        assert.ok(z.cl <= x.clMax / x.stallMargin ** 2 + 1e-12)
        for (const w of [-2, 1, 3, 6, 8])
          assert.ok(power / (3.6 * (z.speedMps - w)) <= z.whPerKm + 1e-10)
      }
    }
})
test('100 independent polar, wind and altitude comparisons to direct speed grids', () => {
  let checked = 0
  for (let i = 0; i < 100; i++) {
    const m = {
      ...x,
      headwindMps: (i % 21) - 10,
      cd0: 0.012 + (i % 11) * 0.004,
      auxW: i % 23,
      clMax: 1.2 + (i % 8) * 0.2,
      stallMargin: 1 + (i % 6) * 0.1,
      availableW: 100 + i,
      maxSpeedMps: 15 + (i % 16),
    }
    const box = {
      altitudeM: [0, 100 * i],
      headwindMps: [m.headwindMps - 3, m.headwindMps + 3],
      deltaC: [-5, 15],
    }
    const p = F.robust(m, box)
    const lo = F.analyze({ ...m, altitudeM: 100 * i, deltaC: 15 }).densityKgM3
    const hi = F.analyze({ ...m, deltaC: -5 }).densityKgM3
    const stall = Math.sqrt((2 * m.massKg * 9.80665) / (lo * m.areaM2 * m.clMax)) * m.stallMargin
    for (let j = 1; j <= 3000; j++) {
      const v = (m.maxSpeedMps * j) / 3000,
        ground = v - m.headwindMps - 3
      if (v < stall || ground < 0.1) continue
      const power = Math.max(watts(m, lo, v), watts(m, hi, v))
      if (power > m.availableW) continue
      assert.ok(p.ok)
      assert.ok(power >= p.endurance.powerW - 1e-10)
      assert.ok(power / (3.6 * ground) >= p.range.whPerKm - 1e-10)
      checked++
    }
  }
  assert.ok(checked > 30000)
})
test('refuse unsupported ranges, missing inputs and nonfinite values', () => {
  for (const k of Object.keys(x))
    for (const v of [undefined, NaN, Infinity, '1']) {
      assert.equal(F.analyze({ ...x, [k]: v }).ok, false)
    }
  for (const b of [
    null,
    [],
    { gust: [0, 1] },
    { altitudeM: [0, 11001] },
    { deltaC: [3, 5] },
    { headwindMps: [9, 1] },
    { altitudeM: [0, NaN] },
  ])
    assert.equal(F.robust(x, b).ok, false)
  for (const fields of [{ altitudeM: -1 }, { efficiency: 1.01 }, { stallMargin: 0.5 }, { cd0: 0 }])
    assert.equal(F.analyze({ ...x, ...fields }).ok, false)
})
