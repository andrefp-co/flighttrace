'use strict'
// A review runs on a structured clone. The board and solver modules load only when requested.
globalThis.ProjectReview = (() => {
  const node = typeof module !== 'undefined'
  const fmt = (n) => String(Number(n.toPrecision(5)))
  const number = Number.isFinite
  const levels = ['Blocker', 'Review', 'Missing', 'Result']
  const routes = {
    bus: ['Compare supplies', 'index.html?coach=best#electrical'],
    pcb: ['Inspect PCB', 'index.html#layout'],
    feed: ['Inspect feeds', 'index.html#pcb'],
    cad: ['Edit assembly', 'index.html#cad'],
    code: ['Open worksheet', 'index.html#code'],
    monitor: ['Edit monitor', 'index.html#firmware'],
    flight: ['Inspect run', 'index.html#flight'],
    lab: ['Run bench', 'index.html#bench'],
    joint: ['Optimize slide', 'index.html?coach=best&study=joint#bench'],
    process: ['Edit streams', 'hub.html#process'],
    test: ['Compare measurements', 'validate.html'],
  }
  function load(names) {
    if (!node && typeof importScripts === 'function')
      importScripts(...names.map((name) => name + '.js?v=66'))
  }
  function boardLoads(ws, add) {
    const boards = ws.boards?.items || []
    const loads = { boards_w: 0, cut_w: 0, branch_loss_w: 0 }
    if (!boards.length) {
      add(
        'feeds',
        'Missing',
        'PCB power',
        'No prototype feed specified',
        'The replay includes base accessories only. A multilayer layout alone provides no electrical load.',
        'Attach a board and choose rated power or a pulse estimate.',
        'feed'
      )
      return loads
    }
    if (boards.length > 8) throw Error('Board count exceeds the project format.')
    load(['airframe', 'assembly', 'ecad', 'hardware', 'distribution'])
    const H = node ? require('./hardware') : Hardware,
      D = node ? require('./distribution') : Distribution
    let active = 0
    for (const item of boards) {
      const { policy, draft, built, id } = item
      if (!['off', 'pulse', 'manual'].includes(policy))
        throw Error('Choose a load policy for each board.')
      if (policy === 'off') continue
      active++
      const feed = item.feed || D.defaults
      const result = H.compile(built)
      if (policy === 'pulse' && (draft || result.errors.length || result.warnings.length))
        throw Error('B' + id + ' pulse load needs a clean rebuild.')
      if (draft)
        add(
          'draft-' + id,
          'Review',
          'PCB power',
          'B' + id + ' has pending edits',
          'The saved rating still drives this branch.',
          'Rebuild the draft and check the rating before comparison.',
          'feed'
        )
      const last = result.rows.at(-1)
      const watts = policy === 'pulse' ? Math.max(0, last.energy_j / last.t) : Number(item.watts)
      if (
        (policy === 'manual' && (item.watts == null || !String(item.watts).trim())) ||
        !number(watts) ||
        watts < 0 ||
        watts > 1000
      )
        throw Error('Check rated power for B' + id + '.')
      const sources = result.devices.filter((d) => d.type === 'V')
      if (
        feed.route !== 'ideal' &&
        (sources.length > 1 || (policy === 'pulse' && sources[0]?.v !== feed.rail))
      )
        throw Error('Check B' + id + ' rail count and branch voltage.')
      const mount = ws.design?.parts?.find((p) => p.boardId === id)
      const branch = D.solve(feed, watts, mount?.pos)
      loads.boards_w += watts
      loads.cut_w += branch.cut
      loads.branch_loss_w += branch.loss
      const stamp = JSON.stringify(
        result.devices.map((d) => [d.ref, d.type, d.x, d.y, d.dx, d.dy, d.pitch])
      )
      const stale = mount && mount.boardStamp !== stamp
      const hot =
        policy === 'pulse' &&
        !branch.trip &&
        D.thermal(result, feed)
          .filter((row) => Number.isFinite(row.temperature))
          .sort((a, b) => b.temperature - a.temperature)[0]
      add(
        'branch-' + id,
        branch.trip ? 'Blocker' : stale || !mount || feed.route === 'ideal' ? 'Review' : 'Result',
        'PCB power',
        'B' +
          id +
          ' · ' +
          (branch.trip || (policy === 'pulse' ? 'Interval average' : 'Rated demand')),
        fmt(watts) +
          ' W · ' +
          branch.label +
          '. ' +
          (!mount
            ? 'No CAD mount.'
            : stale
              ? 'CAD placement is out of date.'
              : 'CAD mount present.') +
          (hot
            ? ' Estimated hottest resistor or diode ' +
              hot.ref +
              ' at ' +
              fmt(hot.temperature) +
              ' °C using ' +
              fmt(feed.theta) +
              ' K/W and ' +
              fmt(feed.ambient) +
              ' °C ambient. Confirm component ratings independently.'
            : ''),
        branch.trip
          ? 'Check source capacity, branch limits and conductor losses before sizing the pack.'
          : !mount || stale
            ? 'Update this board in the assembly. Recheck mass and harness length.'
            : feed.route === 'ideal'
              ? 'Model branch resistance and protection before interpreting rail voltage.'
              : 'Compare with the measured load under peak demand.',
        'feed'
      )
    }
    if (active < boards.length)
      add(
        'feeds',
        'Review',
        'PCB power',
        'Excluded feeds',
        boards.length - active + ' of ' + boards.length + ' board loads are switched off.',
        'Exclude only unused hardware. A footprint alone contributes no power.',
        'feed'
      )
    return loads
  }
  function pcb(board, add) {
    if (!board?.parts?.length)
      return add(
        'pcb',
        'Missing',
        'PCB',
        'No populated multilayer board',
        'Copper, connectivity and pin assignments are untested.',
        'Place the required packages and assign their nets.',
        'pcb'
      )
    load([
      'board-data',
      'vendor/clipper',
      'vendor/earcut',
      'data/layout-parts',
      'data/package-meshes',
      'layout',
    ])
    const L = node ? require('./layout') : Layout
    L.validate(board)
    const report = L.inspect(board),
      parts = new Map(board.parts.map((p) => [p.ref, p]))
    const pending = L.pads(board).filter(
      (p) => !p.net && p.n !== 'MP' && !parts.get(p.ref).openPins?.[p.n]
    )
    const first = report.air[0]
    add(
      'pcb',
      report.errors.length || first ? 'Blocker' : pending.length ? 'Review' : 'Result',
      'PCB',
      board.layers + ' layers · ' + board.parts.length + ' components',
      report.errors.length +
        ' geometry findings, ' +
        report.air.length +
        ' open connections and ' +
        pending.length +
        ' undecided pads. ' +
        (report.errors[0] ||
          (first
            ? 'First open net ' + first.net + '.'
            : pending.length
              ? 'Inspect ' +
                pending
                  .slice(0, 4)
                  .map((p) => p.ref + '.' + p.n)
                  .join(', ') +
                '.'
              : '')),
      report.errors.length
        ? 'Isolate the first violation and rerun the board rules.'
        : first
          ? 'Route the open net and repeat connectivity checks.'
          : pending.length
            ? 'Assign the required signals or document intentional opens against each datasheet.'
            : 'Recheck footprints, return paths and fabrication rules independently.',
      'pcb'
    )
  }
  function mass(p, ws, add) {
    const parts = ws.design?.parts
    if (!parts?.length)
      return add(
        'mass',
        'Missing',
        'CAD',
        'Assembly unavailable',
        'The recorded mass cannot be reconciled with a parts list.',
        'Open the assembly, assign component masses and save a revision.',
        'cad'
      )
    if (parts.some((part) => !number(part.mass) || part.mass < 0) || !number(p?.mass))
      throw Error('Check part and flight masses.')
    const mass = parts.reduce((s, part) => s + part.mass, 0)
    const zero = parts.filter((part) => !part.mass).length
    const linked = ws.lab?.linkedMass === true
    const mismatch = linked && Math.abs(mass - ws.lab.mass) > 1e-8
    const delta = mass - p.mass
    add(
      'mass',
      mismatch || zero || Math.abs(delta) > 1e-8 ? 'Review' : 'Result',
      'CAD',
      'Mass reconciliation',
      fmt(mass) +
        ' kg assembled · ' +
        fmt(p.mass) +
        ' kg in the replay. ' +
        zero +
        ' zero-mass parts.' +
        (ws.lab
          ? (linked ? ' Linked bench load ' : ' Independent bench load ') +
            fmt(ws.lab.mass) +
            ' kg.'
          : ''),
      mismatch
        ? 'Reapply the linked mass in Bench before solving.'
        : zero
          ? 'Enter measured masses or confirm exclusions.'
          : Math.abs(delta) > 1e-8
            ? 'Explain the difference, including any external payload, before starting a new flight.'
            : 'Check center of gravity, interference and structural margins separately.',
      'cad'
    )
    return mass
  }
  function stressText(value) {
    if (!value) return 'The extra-load trial is unavailable for this replay.'
    const { headroomW, upperW, bounded, exceptions, firstS, addedW } = value
    const extra = exceptions
      ? ' samples outside limits, first at ' + fmt(firstS) + ' s.'
      : ' samples outside limits.'
    // Round outwards to avoid overstating available capacity.
    const margin =
      headroomW == null
        ? ''
        : bounded
          ? ' Added load limit between ' +
            (Math.floor(headroomW * 100) / 100).toFixed(2) +
            ' and ' +
            (Math.ceil(upperW * 100) / 100).toFixed(2) +
            ' W.'
          : ' At least ' + fmt(headroomW) + ' W of extra demand tested within limits.'
    return '+' + addedW + ' W · ' + exceptions + extra + margin
  }
  function electrical(project, loads, add, options) {
    const C = node ? require('./compute') : Compute
    const { workspace: ws, rows } = project
    const bus = { ...ws.bus, ...loads }
    if (
      !Array.isArray(rows) ||
      rows.length < 2 ||
      rows.length > 20000 ||
      !rows.every(
        (r, i) =>
          number(r?.t) &&
          r.t >= 0 &&
          r.t <= 1801 &&
          (!i || r.t > rows[i - 1].t) &&
          number(r.bank) &&
          Math.abs(r.bank) <= 65
      )
    )
      throw Error(
        'Expected a time-ordered replay of 2 to 20,000 frames with bank in the model range.'
      )
    const frames = rows.map(({ t, bank }) => ({ t, bank }))
    const data = C.circuit(bus, frames, C.firmware).data
    const bad = (r) => !r.online || r.current > bus.limit || r.bus_v < bus.threshold
    const outside = data.filter(bad)
    const lost = data.filter((r) => !r.online).length
    const online = data.filter((r) => r.online)
    const peak = online.reduce((max, r) => Math.max(r.current, max), 0)
    const low = online.reduce((min, r) => Math.min(r.bus_v, min), Infinity)
    const summary = online.length
      ? 'Peak ' +
        fmt(peak) +
        ' / ' +
        fmt(bus.limit) +
        ' A · minimum ' +
        fmt(low) +
        ' / ' +
        fmt(bus.threshold) +
        ' V. '
      : 'No energized samples. '
    add(
      'power',
      outside.length || loads.cut_w ? 'Blocker' : 'Result',
      'Electrical',
      outside.length + ' of ' + data.length + ' samples outside limits',
      summary +
        (outside.length ? 'First excursion at ' + fmt(outside[0].t) + ' s. ' : '') +
        lost +
        ' offline · ' +
        fmt(loads.cut_w) +
        ' W disconnected.',
      lost || loads.cut_w
        ? 'Resolve disconnected loads and source loss first.'
        : outside.length
          ? 'Compare lower-loss supply models without relaxing the limits.'
          : 'Measure peak demand and voltage at the load.',
      'bus'
    )
    let valid = false,
      monitor = null
    try {
      const actual = C.circuit(bus, frames, ws.monitor).data
      const missed = actual.filter((r) => bad(r) && !r.values.warning)
      const extra = actual.filter((r) => !bad(r) && r.values.warning).length
      monitor = { missed: missed.length, extra }
      add(
        'monitor',
        missed.length ? 'Blocker' : extra ? 'Review' : 'Result',
        'Firmware',
        'Monitor coverage',
        missed.length +
          ' missed limit excursions' +
          (missed.length ? ' beginning at ' + fmt(missed[0].t) + ' s' : '') +
          ' · ' +
          extra +
          ' additional flags.',
        missed.length
          ? 'Review low voltage, overcurrent and supply-loss logic. Rebuild the monitor.'
          : 'Compare warnings on a separate recording with known faults. Branch trips need separate sensing.',
        'monitor'
      )
      valid = true
    } catch (e) {
      add(
        'monitor',
        'Blocker',
        'Firmware',
        'Monitor could not run',
        e.message,
        'Correct the expression and define a warning output.',
        'monitor'
      )
    }
    const search = node ? require('./move-search') : MoveSearch
    const stress = lost ? null : search.powerStress(bus, frames, outside.length)
    if (stress)
      add(
        'stress',
        stress.exceptions ? 'Review' : 'Result',
        'Electrical',
        'Extra load trial',
        stressText(stress),
        'A separate +2 W ideal load, with the original limits and recording. Confirm the actual accessory demand separately.' +
          (bus.backup ? ' Pack transfer prevents a monotone headroom estimate.' : ''),
        'test'
      )
    if (valid && outside.length && !lost && !loads.cut_w && rows.length <= 5000) {
      const result = search.power({ bus, frames, monitor: ws.monitor })
      for (const choice of result.choices)
        options.push({
          kind: 'power',
          title: choice.title,
          patch: choice.patch,
          stress: search.powerStress(
            { ...bus, ...choice.patch },
            frames,
            choice.metrics.Exceptions
          ),
          nominal: { exceptions: choice.metrics.Exceptions, peakA: choice.metrics['Peak A'] },
          detail:
            fmt(peak) +
            ' to ' +
            fmt(choice.metrics['Peak A']) +
            ' A · ' +
            choice.metrics.Exceptions +
            ' exceptions remain. Assumes new component performance. Confirm against datasheets.',
        })
    }
    return {
      samples: data.length,
      monitor,
      stress,
      trace: data.map((row) => ({
        t: row.t,
        current: row.current,
        bus_v: row.bus_v,
        online: !!row.online,
        warning: bad(row),
      })),
      peakA: online.length ? peak : null,
      minV: online.length ? low : null,
      exceptions: outside.length,
      firstS: outside[0]?.t ?? null,
      offline: lost,
      ...loads,
    }
  }
  function worksheet(ws, add) {
    const C = node ? require('./compute') : Compute
    const columns =
      't v h mass bank alpha lift drag thrust climb n q soc_pct ocv_v bus_v current remaining_ah warning'.split(
        ' '
      )
    const source = ws.scripts?.[0]
    if (!source?.trim())
      return add(
        'code',
        'Missing',
        'Software',
        'No replay worksheet',
        'No derived signals to inspect.',
        'Define a calculation using the replay channels.',
        'code'
      )
    const script = C.compile(source, columns)
    add(
      'code',
      'Result',
      'Software',
      'Worksheet syntax',
      script.keys.length + ' outputs · ' + script.keys.slice(0, 5).join(', ') + '.',
      'Run against the replay to check units and arithmetic. Imported datasets and native builds were not checked.',
      'code'
    )
  }
  function bench(ws, kg, add) {
    if (!ws.lab)
      return add(
        'lab',
        'Missing',
        'Bench',
        'No saved experiment',
        'The controller and electrical network have not been exercised together.',
        'Load the motorized slide or define a circuit.',
        'lab'
      )
    if (ws.lab.linkedMass && !number(kg)) throw Error('Rebuild the linked CAD load.')
    const cfg = { ...ws.lab, ...(ws.lab.linkedMass ? { mass: kg } : {}) }
    const C = node ? require('./circuit') : Circuit
    const R = node ? require('./review') : DesignReview
    const isMotor = C.parse(cfg.net).parts.some((p) => p.type === 'M')
    if (!isMotor || !ws.review?.limits) {
      const result = C.run(cfg)
      return add(
        'lab',
        'Review',
        'Bench',
        'Transient solved',
        result.rows.length + ' solver steps. No saved motor acceptance test applied.',
        'Inspect waveforms and compare against measured data.',
        'lab'
      )
    }
    const limits = Object.fromEntries(
      Object.entries(ws.review.limits).map(([k, v]) => [k, v === '' ? NaN : Number(v)])
    )
    const keys = [
      'peakA',
      'travelMm',
      'minSpeed',
      'atMs',
      'maxRise',
      'heatCapacity',
      'radiusMm',
      'usableWh',
    ]
    if (
      !keys.every((k) => number(limits[k]) && limits[k] >= 0) ||
      ['atMs', 'peakA', 'heatCapacity', 'maxRise', 'radiusMm', 'usableWh'].some(
        (k) => limits[k] === 0
      ) ||
      limits.atMs > cfg.duration * 1000 ||
      [limits.radiusMm, limits.usableWh, limits.heatCapacity, limits.maxRise].some((v) => v > 1e8)
    )
      throw Error('Check saved bench limits and the evaluation time.')
    const nominal = R.measure(cfg, limits)
    const refined = cfg.steps <= 5000 ? R.measure({ ...cfg, steps: cfg.steps * 2 }, limits) : null
    const observed = refined || nominal
    // Match Design Review's first-order backward Euler convergence check.
    const extrapolate = (key) => 2 * refined[key] - nominal[key]
    const projected =
      refined &&
      extrapolate('speed') >= limits.minSpeed &&
      extrapolate('riseK') <= limits.maxRise &&
      extrapolate('peakA') <= limits.peakA &&
      extrapolate('travelMm') >= limits.travelMm
    const sensitive = refined && (nominal.passed !== refined.passed || refined.passed !== projected)
    add(
      'lab',
      sensitive || !observed.passed || !nominal.passed ? 'Blocker' : refined ? 'Result' : 'Review',
      'Bench',
      !refined
        ? 'Single step size'
        : sensitive
          ? 'Step-sensitive result'
          : observed.passed
            ? 'Sampled limits met'
            : 'Bench limit exceeded',
      fmt(observed.peakA) +
        ' / ' +
        fmt(limits.peakA) +
        ' A · ' +
        fmt(observed.travelMm) +
        ' mm at ' +
        fmt(limits.atMs) +
        ' ms (minimum ' +
        fmt(limits.travelMm) +
        ' mm). ' +
        fmt(observed.speed) +
        ' m/s (minimum ' +
        fmt(limits.minSpeed) +
        ' m/s) · ' +
        fmt(observed.riseK) +
        ' K resistor rise (maximum ' +
        fmt(limits.maxRise) +
        ' K).' +
        (sensitive
          ? ' A limit changes status between the two resolutions or their zero-step estimate.'
          : ''),
      !refined
        ? 'Use at most 5,000 steps for a second run with half the time step.'
        : 'Compare alternatives with the same limits. This is an adiabatic heating estimate.',
      'joint'
    )
  }
  function mixer(ws, add, options) {
    if (!ws.processInputs)
      return add(
        'process',
        'Missing',
        'Process',
        'No process model',
        'No mixer inputs are attached to this project.',
        'Attach streams only if this design includes a compatible single-phase mixer.',
        'process'
      )
    const P = node ? require('./process-lab') : ProcessLab
    const r = P.solve(ws.processInputs)
    const gap = Math.abs(r.additionalKW) > 1e-8
    add(
      'process',
      gap ? 'Review' : 'Result',
      'Process',
      'Thermal balance',
      fmt(r.temperature) +
        ' °C outlet · ' +
        fmt(ws.processInputs[9]) +
        ' °C target · ' +
        fmt(r.additionalKW) +
        ' kW adjustment.',
      'Verify material compatibility, phase limits and heating capacity independently.',
      'process'
    )
    if (gap && Math.abs(r.requiredKW) <= 1e8) {
      const inputs = ws.processInputs.slice()
      inputs[8] = r.requiredKW
      const after = P.solve(inputs)
      if (Math.abs(after.additionalKW) <= 1e-8)
        options.push({
          kind: 'process',
          patch: { heatKW: r.requiredKW },
          title: 'Adjust mixer duty',
          detail:
            fmt(ws.processInputs[8]) +
            ' to ' +
            fmt(r.requiredKW) +
            ' kW · simulated outlet ' +
            fmt(after.temperature) +
            ' °C. No equipment capacity check.',
        })
    }
  }
  function inspect(project) {
    if (project?.version !== 'SWORT-1' || !project.workspace)
      throw Error('Open a FlightTrace project to review it.')
    const ws = project.workspace,
      findings = [],
      options = []
    const add = (id, level, area, title, evidence, next, action) =>
      findings.push({ id, level, area, title, evidence, next, action })
    function run(id, area, action, fn) {
      try {
        return fn()
      } catch (e) {
        add(
          id,
          'Blocker',
          area,
          'Calculation unavailable',
          String(e.message).slice(0, 220),
          'Correct the inputs, then repeat the review.',
          action
        )
      }
    }
    load(['compute', 'process-lab', 'dynamics', 'circuit', 'review', 'move-search'])
    const kg = run('mass', 'CAD', 'cad', () => mass(project.p, ws, add))
    const loads = run('feeds', 'PCB power', 'feed', () => boardLoads(ws, add))
    const metrics = loads
      ? run('power', 'Electrical', 'bus', () => electrical(project, loads, add, options))
      : undefined
    if (!metrics)
      add(
        'coverage',
        'Missing',
        'Firmware',
        'No coverage result',
        'Replay requires valid time samples, loads and a source.',
        'Resolve the supply inputs before checking the monitor.',
        'monitor'
      )
    run('code', 'Software', 'code', () => worksheet(ws, add))
    run('lab', 'Bench', 'lab', () => bench(ws, kg, add))
    run('process', 'Process', 'process', () => mixer(ws, add, options))
    run('pcb', 'PCB', 'pcb', () => pcb(ws.multilayer, add))
    add(
      'validation',
      'Missing',
      'Validation',
      'Physical evidence required',
      'This snapshot provides no independent calibration or test record.',
      'Align a measured signal with the simulation. Inspect time offset, error and uncertainty.',
      'test'
    )
    findings.sort((a, b) => levels.indexOf(a.level) - levels.indexOf(b.level))
    return {
      schema: 'SWORT-review-1',
      name: String(ws.name || 'Untitled').slice(0, 60),
      metrics,
      findings,
      options,
    }
  }
  function copyWithOption(project, option) {
    const copy = structuredClone(project)
    const ws = copy.workspace,
      patch = option?.patch
    if (
      option?.kind === 'power' &&
      number(patch?.efficiency) &&
      number(patch.resistance) &&
      patch.efficiency >= ws.bus.efficiency &&
      patch.efficiency <= 100 &&
      patch.resistance >= 0 &&
      patch.resistance <= ws.bus.resistance
    ) {
      ws.bus.efficiency = patch.efficiency
      ws.bus.resistance = patch.resistance
    } else if (option?.kind === 'process' && number(patch?.heatKW) && ws.processInputs) {
      const P = node ? require('./process-lab') : ProcessLab
      if (P.solve(ws.processInputs).requiredKW !== patch.heatKW)
        throw Error('Repeat the calculation first.')
      ws.processInputs[8] = patch.heatKW
      P.solve(ws.processInputs)
    } else throw Error('No eligible revision.')
    return copy
  }
  const E = node ? require('./review-evidence') : globalThis.ReviewEvidence
  function linkEvidence(report, ref, comparison, error) {
    if (!E) return
    const f = report.findings.find((v) => v.id === 'validation')
    const record = E.valid(comparison, ref) ? comparison : null
    report.evidence = ref ? { ...ref, comparison: record } : null
    report.measurements = E.next(report.metrics, record)
    if (error) f.evidence = error
    if (!record) return
    const independent = record.mode === 'independent'
    f.level = 'Review'
    f.title = independent
      ? 'Measurement linked · independence declared'
      : 'Consistency check · independence unresolved'
    f.evidence =
      record.signals
        .map(
          (s) =>
            s.count +
            ' samples · RMSE ' +
            fmt(s.rmse) +
            ' ' +
            s.unit +
            (s.bound == null
              ? ' · no band'
              : ' · ' + s.outside + ' outside ±' + fmt(s.bound) + ' ' + s.unit)
        )
        .join(' / ') +
      '. ' +
      record.power.paired +
      ' synchronous pairs · power RMSE ' +
      fmt(record.power.rmseW) +
      ' W, peak difference ' +
      fmt(record.power.peakW) +
      ' W at ' +
      fmt(record.power.peakS) +
      ' s. Source and calibration remain unverified.'
    f.next = report.measurements[0].why
    report.findings.sort((a, b) => levels.indexOf(a.level) - levels.indexOf(b.level))
  }
  function validate(report) {
    if (!report?.evidence || !report.metrics || report.metrics.offline || report.metrics.cut_w)
      throw Error('Open a replay with all branches energized before linking measurements.')
    E.packet(report.evidence, report.metrics.trace)
    location.assign('validate.html#project')
  }
  const tasks = new WeakMap()
  function render(container, project, onReport) {
    tasks.get(container)?.()
    const element = (parent, tag, text, cls) => {
      const item = document.createElement(tag)
      if (text != null) item.textContent = text
      if (cls) item.className = 'pr-' + cls
      parent.append(item)
      return item
    }
    const button = (parent, title, action) => {
      const b = element(parent, 'button', title)
      b.type = 'button'
      b.onclick = action
      return b
    }
    const link = (parent, action) => {
      const [title, href] = routes[action]
      const a = element(parent, 'a', title)
      a.href = href
      return a
    }
    container.replaceChildren()
    const status = element(container, 'div', null, 'info')
    status.setAttribute('role', 'status')
    if (!project?.workspace) {
      status.textContent = 'Open a project or choose an example to start a review.'
      link(status, 'flight')
      return
    }
    status.textContent = 'Replaying loads and checking the saved design…'
    let worker, timer, raw
    try {
      raw = DeviceProfile.storage().getItem(globalThis.Revisions.key)
    } catch {}
    const stop = () => {
      worker?.terminate()
      clearTimeout(timer)
      tasks.delete(container)
    }
    const fail = (message) => {
      stop()
      status.textContent = message + ' '
      onReport?.(null)
      button(status, 'Retry', () => render(container, project, onReport))
    }
    const done = (report, ref) => {
      stop()
      let comparison, problem
      if (ref) {
        try {
          comparison = E.read(ref)
        } catch {
          problem = 'Previous comparison unavailable or outdated. Compare the recording again.'
        }
      }
      linkEvidence(report, ref, comparison, problem)
      onReport?.(report)
      container.replaceChildren()
      const head = element(container, 'div', null, 'intro')
      element(head, 'strong', report.name)
      button(head, 'Download findings', () => {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(
          new Blob([JSON.stringify(report, (key, v) => (key === 'trace' ? undefined : v), 2)], {
            type: 'application/json',
          })
        )
        a.download = 'FlightTrace-review.json'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 5000)
      })
      element(
        container,
        'p',
        'Blockers identify failed limits or calculations. Missing inputs stay unresolved. This review cannot establish airworthiness, chemical safety or cybersecurity.',
        'caption'
      )
      const check = element(container, 'div', null, 'check')
      const top = element(check, 'div', null, 'checkHead')
      element(top, 'strong', 'Next measurement')
      if (report.evidence) {
        const { revision, model } = report.evidence
        element(top, 'span', model + ' · ' + revision.slice(0, 10), 'id')
      }
      const choices = (report.measurements || []).slice(0, 3)
      if (choices.length) {
        const steps = element(check, 'div', null, 'steps')
        for (const choice of choices) {
          const card = element(steps, 'div')
          element(
            card,
            'small',
            ['', 'Review records', 'Compare sources', 'New data'][choice.effort]
          )
          element(card, 'strong', choice.title)
          element(card, 'p', choice.why)
        }
      }
      const compare = element(check, 'div', null, 'compare')
      const evidenceStatus = element(check, 'p', null, 'caption')
      evidenceStatus.setAttribute('role', 'status')
      if (report.evidence && report.metrics && !report.metrics.offline && !report.metrics.cut_w) {
        button(compare, 'Compare measurements', () => {
          try {
            validate(report)
          } catch {
            evidenceStatus.textContent =
              'Handoff unavailable. Allow browser storage or export a shorter recording.'
          }
        })
        if (report.evidence.comparison) {
          button(compare, 'Unlink summary', () => {
            if (
              !confirm(
                'Remove this revision’s local measurement summary? Keep the original file to compare again.'
              )
            )
              return
            try {
              E.remove(report.evidence)
              location.reload()
            } catch {
              evidenceStatus.textContent = 'Storage unavailable.'
            }
          })
          element(
            compare,
            'span',
            report.evidence.comparison.power.paired + ' paired readings · review required'
          )
        } else {
          element(compare, 'span', 'No comparison for this revision')
        }
        evidenceStatus.textContent =
          'Use a recording of input current and bus voltage. Suggestions start with lower-effort checks. No price or fault probability is inferred.'
      } else {
        link(compare, 'test')
        evidenceStatus.textContent =
          report.metrics && (report.metrics.offline || report.metrics.cut_w)
            ? 'Resolve offline samples and disconnected loads before linking evidence.'
            : 'Only an energized replay in a secure browser can link measurements.'
      }
      const tools = element(container, 'div', null, 'tools')
      tools.setAttribute('role', 'group')
      tools.setAttribute('aria-label', 'Filter findings by severity')
      const list = element(container, 'div', null, 'list')
      const records = []
      for (const name of ['All', ...levels]) {
        const count = report.findings.filter((f) => name === 'All' || f.level === name).length
        const filter = button(tools, name + ' ' + count, () => {
          for (const node of tools.children)
            node.setAttribute('aria-pressed', String(node === filter))
          for (const [item, record] of records) {
            item.hidden = name !== 'All' && record.level !== name
            item.open = false
          }
          const first = records.find(([item]) => !item.hidden)
          if (first) first[0].open = true
        })
        filter.disabled = !count
        filter.setAttribute('aria-pressed', String(name === 'All'))
      }
      for (const f of report.findings) {
        const item = element(list, 'details')
        item.dataset.level = f.level
        const summary = element(item, 'summary')
        const issue = f.area + ', ' + f.title
        summary.setAttribute('aria-label', f.level + ', ' + issue)
        element(summary, 'span', f.level, 'level')
        element(summary, 'span', f.area, 'area')
        element(summary, 'strong', f.title)
        const text = element(item, 'div', null, 'body')
        element(text, 'p', f.evidence, 'evidence')
        element(text, 'p', f.next)
        let action
        if (
          f.action === 'test' &&
          report.evidence &&
          !report.metrics?.cut_w &&
          !report.metrics?.offline
        )
          action = button(text, 'Compare measurements', () => {
            try {
              validate(report)
            } catch {
              element(text, 'p', 'Unable to open this recording. Check available storage.')
            }
          })
        else action = link(text, f.action)
        action.setAttribute('aria-label', action.textContent + ', ' + issue)
        item.open = !records.length
        records.push([item, f])
      }
      if (!report.options.length) return
      const opts = element(container, 'div', null, 'options')
      element(opts, 'h3', 'Proposed revisions')
      element(
        opts,
        'p',
        'Each change starts from the same saved inputs. Restore a copy in Projects to try it. Your current settings and limits stay unchanged.',
        'caption'
      )
      const reply = element(opts, 'div', null, 'info')
      reply.setAttribute('role', 'status')
      for (const option of report.options) {
        const line = element(opts, 'div', null, 'option')
        const text = element(line, 'div')
        element(text, 'strong', option.title)
        element(text, 'p', option.detail)
        if (option.stress) element(text, 'p', stressText(option.stress), 'extra')
        const save = button(line, 'Save copy', async () => {
          save.disabled = true
          try {
            const api = globalThis.Revisions
            if (raw === undefined || !api) throw Error('Saving is unavailable on this device.')
            if (
              DeviceProfile.storage().getItem(api.key) !== raw ||
              (raw && JSON.stringify(JSON.parse(raw)) !== JSON.stringify(project))
            )
              throw Error('Working copy changed. Reload the workspace before saving a proposal.')
            const copy = copyWithOption(project, option)
            await api.add((option.title + ' · ' + report.name).slice(0, 70), JSON.stringify(copy))
            save.textContent = 'Saved'
            save.setAttribute('aria-label', 'Saved ' + option.title)
            reply.textContent = 'New revision saved locally. '
            element(reply, 'a', 'View projects').href = 'hub.html#projects'
          } catch (err) {
            reply.textContent = err.message
            save.disabled = false
          }
        })
        save.setAttribute('aria-label', 'Save copy of ' + option.title)
      }
    }
    try {
      worker = new Worker('review-board.js?v=66')
      tasks.set(container, stop)
      worker.onmessage = ({ data }) =>
        data.report ? done(data.report, data.ref) : fail(data.error)
      worker.onerror = () =>
        fail('Local review unavailable. Check the connection and reload this page.')
      timer = setTimeout(
        () => fail('Review exceeded 25 seconds. Inspect complex boards in the editor.'),
        25000
      )
      worker.postMessage(project)
    } catch {
      fail('This browser could not start the local review.')
    }
  }
  return { render, inspect, copyWithOption, linkEvidence, validate }
})()
if (typeof module !== 'undefined') module.exports = ProjectReview
else if (typeof importScripts === 'function')
  globalThis.onmessage = async ({ data }) => {
    try {
      const manufacturing = data?.kind === 'manufacture' && !data.version
      const project = manufacturing ? data.project : data
      const report = ProjectReview.inspect(project)
      let ref = null
      if ((report.metrics || manufacturing) && globalThis.crypto?.subtle) {
        try {
          importScripts('review-evidence.js?v=66')
          ref = report.metrics
            ? await ReviewEvidence.reference(project, report.metrics.trace)
            : { revision: await ReviewEvidence.digest(JSON.stringify(project)) }
        } catch {
          /* Unsupported Web Crypto must not prevent a simulation. */
        }
      }
      if (manufacturing) {
        let files = null
        const board = project.workspace.multilayer
        if (board?.parts?.length && typeof Layout !== 'undefined') {
          try {
            const pack = Layout.files(board)
            files = Object.fromEntries(
              ['layout.json', 'components.csv', 'connections.csv'].map((name) => [name, pack[name]])
            )
          } catch {
            // A malformed layout still needs its review finding and corrective action.
          }
        }
        postMessage({ report, ref, files })
      } else postMessage({ report, ref })
    } catch (error) {
      postMessage({ error: error.message })
    }
  }
