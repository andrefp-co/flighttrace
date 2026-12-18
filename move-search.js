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
  // A separate load case, never an optimization objective. Extra power is an
  // ideal, constant load behind the converter. Existing branches stay fixed.
  function powerStress(bus, frames, baselineFailures) {
    const boards = bus.boards_w ?? 0
    if (frames.length > 5000 || frames.length < 2 || bus.cut_w || boards + 2 > 8000) return null
    function test(addedW) {
      const { data } = C.circuit({ ...bus, boards_w: boards + addedW }, frames, C.firmware)
      let exceptions = 0,
        firstS = null,
        peakA = null,
        offline = 0
      for (const row of data) {
        if (!row.online) offline++
        else peakA = Math.max(row.current, peakA ?? 0)
        if (!row.online || row.current > bus.limit || row.bus_v < bus.threshold) {
          exceptions++
          firstS ??= row.t
        }
      }
      return { addedW, exceptions, firstS, peakA, offline }
    }
    const result = { ...test(2), headroomW: null, upperW: null, bounded: false }
    // Automatic pack transfer can change the limiting source and break monotonicity.
    if (baselineFailures || bus.backup) return result
    let lo = 0,
      hi = 2,
      failed = result.exceptions > 0
    const cap = Math.min(64, 8000 - boards)
    while (!failed && hi < cap) {
      lo = hi
      hi = Math.min(cap, hi * 2)
      failed = test(hi).exceptions > 0
    }
    if (!failed) return { ...result, headroomW: hi }
    // Keep the actually tested lower bound and the first failing upper bound.
    while (hi - lo > 0.004) {
      const trial = (hi + lo) / 2
      if (test(trial).exceptions) hi = trial
      else lo = trial
    }
    return { ...result, headroomW: lo, upperW: hi, bounded: true }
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
  const slideResistors = [2, 2.05, 2.1, 2.15]
  const slideNet = (stage, r) => stage.net.replace('R1 vin arm 2', 'R1 vin arm ' + r)
  function bench({ cfg, limits }) {
    const circuit = node ? require('./circuit') : Circuit
    if (
      !slideResistors.some((r) => cfg.net === slideNet(circuit.presets.stage, r)) ||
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
  // This study is intentionally specific to the ideal 12 V, 8 N/A Bench slide.
  // Never replace an arbitrary controller, netlist or CAD-linked payload.
  function joint({ cfg, limits }, progress = () => {}) {
    const stage = (node ? require('./circuit') : Circuit).presets.stage
    const patch = (spring, r, kp, kd) => ({
      spring,
      net: slideNet(stage, r),
      code: stage.code.replace('24 * error - 3', kp + ' * error - ' + kd),
    })
    const resistance = cfg.net.match(/^R1 vin arm (\d+(?:\.\d+)?)$/m)?.[1],
      gains = cfg.code.match(/^command = (\d+(?:\.\d+)?) \* error - (\d+(?:\.\d+)?) \* velocity$/m),
      current = patch(cfg.spring, resistance, gains?.[1], gains?.[2])
    if (
      !gains ||
      !resistance ||
      cfg.net !== current.net ||
      cfg.code !== current.code ||
      !(+resistance >= 1 && +resistance <= 3) ||
      !(+gains[1] > 0 && +gains[1] <= 100) ||
      +gains[2] > 20
    )
      throw Error(
        'Choose Motorized slide in Bench. Keep the 12 V circuit, 1 to 3 Ω R1 and standard PD controller.'
      )
    if (
      !Number.isInteger(cfg.steps) ||
      cfg.steps < 10 ||
      cfg.steps > 5000 ||
      !(cfg.duration > 0 && cfg.duration / cfg.steps <= 0.001)
    )
      throw Error('Use 10 to 5,000 steps and a time step of 1 ms or less.')
    const positive = ['peakA', 'atMs', 'heatCapacity', 'maxRise', 'radiusMm', 'usableWh']
    if (
      !limits ||
      !positive.every(
        (key) => limits[key] > 0 && limits[key] <= 1e8 && Number.isFinite(limits[key])
      ) ||
      !['travelMm', 'minSpeed'].every((key) => limits[key] >= 0 && Number.isFinite(limits[key])) ||
      limits.atMs > cfg.duration * 1000
    )
      throw Error('Check the Design Review limits and travel evaluation time.')

    const keys = ['drawJ', 'travelMm', 'peakA', 'riseK', 'speed']
    function evaluate(design, r, kp) {
      const a = R.measure(design, limits),
        b = R.measure({ ...design, steps: design.steps * 2 }, limits),
        trend = Object.fromEntries(keys.map((key) => [key, 2 * b[key] - a[key]])),
        runs = [a, b, trend]
      if (
        !runs.every(
          (m) =>
            keys.every((k) => Number.isFinite(m[k])) && m.drawJ > 0 && m.peakA > 0 && m.riseK >= 0
        )
      )
        throw Error('Unresolved electrical response. Check the load and time step.')
      const worst = (key, op) => op(...runs.map((m) => m[key]))
      // With zero velocity, spring*x = 8*(12/R1)*clamp(Kp*(0.18-x), -1, 1).
      const ratio = (design.spring * r) / (8 * 12)
      const error = Math.max((180 * ratio) / (ratio + kp), ratio ? 180 - 1000 / ratio : 0)
      const metrics = {
        'Draw J': b.drawJ,
        'Peak A': worst('peakA', Math.max),
        'Travel mm': worst('travelMm', Math.min),
        'Speed m/s': worst('speed', Math.min),
        'Rise K': worst('riseK', Math.max),
        'Static error mm': error,
      }
      const passed =
        metrics['Peak A'] <= limits.peakA &&
        metrics['Travel mm'] >= limits.travelMm &&
        metrics['Speed m/s'] >= limits.minSpeed &&
        metrics['Rise K'] <= limits.maxRise
      return { runs, metrics, passed }
    }
    const base = evaluate(cfg, +resistance, +gains[1])
    const original = base.metrics,
      trials = [],
      valid = []
    const gainsGrid = [
      [20, 2.4],
      [22, 2.7],
      [24, 3],
      [24, 2.96],
      [24, 2.94],
      [26, 3.25],
      [28, 3.5],
      [32, 4],
    ]
    const springs = [6, 8, 10]
    const total = gainsGrid.length * springs.length * slideResistors.length
    let completed = 0
    for (const spring of springs)
      for (const r of slideResistors)
        for (const [kp, kd] of gainsGrid) {
          if (++completed % 8 === 0) progress(completed, total)
          if (spring === cfg.spring && r === +resistance && kp === +gains[1] && kd === +gains[2])
            continue
          const edit = patch(spring, r, kp, kd)
          const trial = { spring, r, kp, kd }
          trials.push(trial)
          let result
          try {
            result = evaluate({ ...cfg, ...edit }, r, kp)
          } catch (e) {
            trial.rejected = e.message
            continue
          }
          const { metrics, runs, passed } = result
          trial.metrics = metrics
          if (!passed) trial.rejected = 'Design Review limits'
          else if (
            metrics['Static error mm'] > original['Static error mm'] ||
            runs.some((m, i) => {
              const b = base.runs[i]
              return (
                m.travelMm < b.travelMm ||
                m.speed < b.speed ||
                m.peakA > b.peakA ||
                m.riseK > b.riseK
              )
            })
          )
            trial.rejected = 'Performance regression'
          else if (runs.some((m, i) => m.drawJ >= base.runs[i].drawJ - 1e-9))
            trial.rejected = 'No consistent energy saving'
          if (trial.rejected) continue
          const draw = metrics['Draw J'] / original['Draw J'],
            peak = metrics['Peak A'] / original['Peak A']
          trial.score = (draw + peak) / 2
          valid.push({
            title: 'R1 ' + r + ' Ω · ' + spring + ' N/m · Kp ' + kp + ' · Kd ' + kd,
            patch: edit,
            metrics,
            score: trial.score,
            why:
              ((1 - draw) * 100).toFixed(2) +
              '% less source energy · ' +
              fmt(limits.peakA - metrics['Peak A']) +
              ' A current margin · +' +
              fmt(metrics['Travel mm'] - original['Travel mm']) +
              ' mm at ' +
              limits.atMs +
              ' ms. ' +
              (spring !== cfg.spring
                ? 'Spring force at 180 mm changes from ' +
                  fmt(0.18 * cfg.spring) +
                  ' to ' +
                  fmt(0.18 * spring) +
                  ' N.'
                : 'Spring unchanged.'),
          })
        }
    const frontier = valid.filter(
      ({ metrics: a }) =>
        !valid.some(
          ({ metrics: b }) =>
            b['Draw J'] <= a['Draw J'] &&
            b['Peak A'] <= a['Peak A'] &&
            (b['Draw J'] < a['Draw J'] || b['Peak A'] < a['Peak A'])
        )
    )
    return {
      original,
      baselinePassed: base.passed,
      tested: trials.length,
      valid: valid.length,
      choices: frontier.sort((a, b) => a.score - b.score).slice(0, 3),
      trials,
      input: { cfg: { ...cfg }, limits: { ...limits } },
    }
  }
  return { power, powerStress, bench, joint, flight, pcb, cad }
})()
if (typeof module !== 'undefined') module.exports = MoveSearch
