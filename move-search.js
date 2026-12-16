'use strict'
// Evaluate copies only. Values returned to the editor are restricted to the study's fields.
const MoveSearch = (() => {
  const node = typeof module !== 'undefined'
  const C = node ? require('./compute') : Compute,
    A = node ? require('./dynamics') : Aero,
    R = node ? require('./review') : DesignReview
  const fmt = (n) => Number(n.toPrecision(5))
  function compare(base, options, measure, penalty, explain) {
    const original = measure(base),
      prior = penalty(original, true),
      better = []
    if (!Number.isFinite(prior) || !Object.values(original).every(Number.isFinite))
      throw Error('The baseline has no finite solution.')
    const tested = new Set()
    let valid = 0
    for (const { title, patch } of options) {
      const key = JSON.stringify(patch)
      if (tested.has(key) || Object.keys(patch).every((k) => patch[k] === base[k])) continue
      tested.add(key)
      try {
        const metrics = measure({ ...base, ...patch }),
          score = penalty(metrics)
        if (!Number.isFinite(score) || !Object.values(metrics).every(Number.isFinite)) continue
        valid++
        if (score >= prior - 1e-9) continue
        better.push({ title, patch, metrics, score, why: explain(original, metrics) })
      } catch {
        /* infeasible settings are not proposals */
      }
    }
    return {
      original,
      tested: tested.size,
      valid,
      choices: better.sort((a, b) => a.score - b.score).slice(0, 3),
    }
  }
  function power({ bus, frames, monitor }) {
    if (frames.length < 2 || frames.length > 20000)
      throw Error('Use a replay with 2 to 20,000 frames.')
    const measure = (b) => {
      const { data } = C.circuit(b, frames, monitor)
      let peak = 0,
        low = Infinity,
        warnings = 0,
        over = 0,
        wh = 0
      for (let i = 0; i < data.length; i++) {
        const r = data[i]
        if (!r.online || r.cut_w > 0)
          throw Error('Resolve offline or disconnected loads before comparing efficiency.')
        peak = Math.max(peak, r.current)
        low = Math.min(low, r.bus_v)
        if (r.values.warning) warnings++
        if (r.current > b.limit || r.bus_v < b.threshold) over++
        if (i) wh += (data[i - 1].ocv_v * data[i - 1].current * (r.t - data[i - 1].t)) / 3600
      }
      return {
        'Peak A': peak,
        'Minimum V': low,
        'Source Wh': wh,
        Exceptions: over,
        Flags: warnings,
      }
    }
    const options = []
    for (const gain of [0, 2, 4, 6])
      for (const factor of [1, 0.75, 0.5]) {
        const efficiency = Math.min(99, bus.efficiency + gain)
        const resistance = fmt(bus.resistance * factor)
        const patch = { efficiency: Math.max(bus.efficiency, efficiency), resistance }
        options.push({
          title: patch.efficiency + '% conversion · ' + resistance + ' mΩ pack',
          patch,
        })
      }
    const old = measure(bus)
    return compare(
      bus,
      options,
      measure,
      (m) =>
        m.Flags > old.Flags ||
        m.Exceptions > old.Exceptions ||
        m['Minimum V'] < old['Minimum V'] - 1e-8 ||
        m['Source Wh'] > old['Source Wh'] + 1e-8
          ? Infinity
          : m['Peak A'],
      (a, b) =>
        'Peak drops ' +
        fmt(a['Peak A'] - b['Peak A']) +
        ' A with the same load, replay and monitor. ' +
        (b.Exceptions ? 'Limits still exceeded.' : 'No sampled voltage or current violations.')
    )
  }
  function bench({ cfg, limits }) {
    const circuit = node ? require('./circuit') : Circuit
    if (
      cfg.net !== circuit.presets.stage.net ||
      cfg.steps > 5000 ||
      cfg.steps < 2 ||
      !/^command = [\d.]+ \* error - [\d.]+ \* velocity$/m.test(cfg.code) ||
      cfg.code.split('\n').slice(0, -1).join('\n') !==
        circuit.presets.stage.code.split('\n').slice(0, -1).join('\n')
    )
      throw Error(
        'Use the Motorized slide example with its standard controller and at most 5,000 steps.'
      )
    if (
      !Object.values(limits).every(Number.isFinite) ||
      limits.atMs <= 0 ||
      limits.atMs > cfg.duration * 1000 ||
      limits.heatCapacity <= 0 ||
      limits.peakA <= 0 ||
      limits.travelMm < 0 ||
      limits.minSpeed < 0 ||
      limits.maxRise <= 0
    )
      throw Error('Check the Design Review limits and travel evaluation time.')
    const measure = (c) => {
      const a = R.measure(c, limits),
        b = R.measure({ ...c, steps: c.steps * 2 }, limits)
      const worst = (k, op) => op(a[k], b[k], 2 * b[k] - a[k])
      return {
        'Peak A': worst('peakA', Math.max),
        'Travel mm': worst('travelMm', Math.min),
        'Rise K': worst('riseK', Math.max),
        'Speed m/s': worst('speed', Math.min),
        'Draw J': b.drawJ,
      }
    }
    const options = []
    for (const kp of [12, 16, 20, 24, 28, 32])
      for (const kd of [2, 3, 4, 5])
        options.push({
          title: 'Position ' + kp + ' · damping ' + kd,
          patch: {
            code: cfg.code.replace(
              /^command = .*$/m,
              'command = ' + kp + ' * error - ' + kd + ' * velocity'
            ),
          },
        })
    const passes = (m) =>
      m['Peak A'] <= limits.peakA &&
      m['Travel mm'] >= limits.travelMm &&
      m['Rise K'] <= limits.maxRise &&
      m['Speed m/s'] >= limits.minSpeed

    return compare(
      cfg,
      options,
      measure,
      (m, baseline) => (passes(m) ? m['Draw J'] : baseline ? Number.MAX_VALUE : Infinity),
      (a, b) =>
        'Meets current, travel, speed and heat targets at two resolutions and by extrapolation. ' +
        fmt(b['Draw J']) +
        ' J on the finer run.'
    )
  }
  function flight({ aircraft }) {
    const measure = (p) => {
      const trim = A.trim(p)
      if (!trim.ok) throw Error('No level trim for this speed.')
      const input = A.start(p)
      let state = input,
        work = 0
      for (let i = 0; i < 1500; i++) {
        const f = A.loads(p, state)
        work += f.thrust * state.v * A.dt
        state = A.step(p, state, input)
      }
      const distance = Math.hypot(state.x - input.x - p.east * 30, state.y - input.y - p.north * 30)
      if (Math.abs(state.h - input.h) > 0.1) throw Error('Height drift exceeded 0.1 m.')
      return {
        'Speed m/s': p.speed,
        'Work kJ/km': work / distance,
        'Throttle %': 100 * trim.throttle,
        'Speed / stall': p.speed / trim.stall,
      }
    }
    const options = []
    for (let speed = 25; speed <= 95; speed += 2)
      options.push({ title: speed + ' m/s · level cruise', patch: { speed } })
    return compare(
      aircraft,
      options,
      measure,
      (m) =>
        m['Speed m/s'] !== aircraft.speed && m['Speed / stall'] < 1.3 ? Infinity : m['Work kJ/km'],
      (a, b) =>
        fmt(a['Work kJ/km'] - b['Work kJ/km']) +
        ' kJ/km less thrust work. ' +
        (b['Speed m/s'] < a['Speed m/s'] ? 'Slower cruise.' : 'Faster cruise.') +
        ' Check travel time.'
    )
  }
  function pcb({ settings, target, pair }, router) {
    const measure = (s) => {
      const z = router.impedance(s)[pair ? 'pair' : 'single']
      return { 'Width mm': s.width, 'Predicted Ω': z, 'Error Ω': Math.abs(z - target) }
    }
    const w = router.solve(settings, target, pair)
    const options = [0, -0.005, 0.005, -0.01, 0.01, -0.02, 0.02]
      .map((delta) => +(w + delta).toFixed(4))
      .filter((v) => v >= 0.15 && v <= 3)
      .map((width) => ({ title: width + ' mm width', patch: { width } }))
    return compare(
      settings,
      options,
      measure,
      (m) => m['Error Ω'],
      (a, b) =>
        'Estimated mismatch drops by ' +
        fmt(a['Error Ω'] - b['Error Ω']) +
        ' Ω. Confirm with the field solver.'
    )
  }
  function cad({ part, other }, components) {
    if (!part.material || components.plyMm[part.material])
      throw Error('Assign a solid material to the selected closed part in CAD first.')
    const measure = (p) => {
      const kg = components.mass(p, p.material)
      if (!(kg > 0 && kg <= 10000)) throw Error('A closed solid with positive volume is required.')
      return {
        'Part kg': kg,
        'Assembly kg': other + kg,
        'Density kg/m³': components.densities[p.material],
      }
    }
    const choices = Object.keys(components.densities)
      .filter((k) => !components.plyMm[k])
      .map((material) => ({ title: material, patch: { material } }))
    return compare(
      part,
      choices,
      measure,
      (m) => m['Part kg'],
      (a, b) =>
        fmt(a['Part kg'] - b['Part kg']) +
        ' kg lighter at identical volume. Verify strength, temperature and fit independently.'
    )
  }
  return { power, bench, flight, pcb, cad }
})()
if (typeof module !== 'undefined') module.exports = MoveSearch
