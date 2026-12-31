'use strict'
// Headless FlightTrace: the same models the browser studio runs, behind one function.
// const ft = require('./api/flighttrace.cjs'); ft.run('simulate', { duration: 60 })
// Every command takes a plain object and returns a plain object, so the library,
// the command line (api/cli.cjs) and the HTTP server (api/server.cjs) share one contract.
const Aero = require('../dynamics')
const Compute = require('../compute')
const Circuit = require('../circuit')
const Ecad = require('../ecad')
const Flight = require('../engine')
const Inspector = require('../inspect')

const version = '1'
const round = (v) => (Number.isFinite(v) ? Number(v.toPrecision(7)) : v)
function fail(message) {
  const error = Error(message)
  error.user = true
  throw error
}
const object = (v, name) =>
  v && typeof v === 'object' && !Array.isArray(v) ? v : fail(name + ' must be an object')
function aircraftOf(input) {
  const p = { ...Aero.defaults, ...object(input.aircraft ?? {}, 'aircraft') }
  for (const key of Object.keys(input.aircraft ?? {}))
    if (!(key in Aero.limits)) fail('Unknown aircraft field ' + key)
  return Aero.check(p)
}
// A flight is either recorded rows passed in, or the settings to simulate one.
function flightOf(input) {
  if (Array.isArray(input.rows)) {
    if (!input.rows.length || input.rows.length > 100000) fail('rows must hold 1 to 100000 samples')
    for (const r of input.rows) if (!Number.isFinite(r?.t)) fail('Each row needs a numeric t')
    return input.rows.map((r) => ({ ...r }))
  }
  return simulate({ ...(input.flight ? object(input.flight, 'flight') : input), rows_out: true })
    .rows
}
function summary(p) {
  const d = Aero.design(p),
    t = Aero.trim(p)
  return {
    wing_area_m2: round(d.area),
    aspect_ratio: round(d.aspect ?? (p.span * p.span) / d.area),
    peak_lift_to_drag: round(d.ld),
    stall_speed_mps: round(t.stall),
    trim_alpha_deg: round(t.alpha),
    trim_throttle: round(t.throttle),
    level_trim_available: t.ok,
  }
}
function aircraft(input) {
  const p = aircraftOf(input)
  return {
    aircraft: Object.fromEntries(Object.keys(Aero.limits).map((k) => [k, p[k]])),
    summary: summary(p),
    polar: input.polar ? Aero.polar(p).map((r) => mapValues(r, round)) : undefined,
  }
}
const mapValues = (o, f) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]))
// Preserve the time axis when adjacent readings share seven significant digits.
function outputRow(row) {
  const values = mapValues(row, round)
  values.t = row.t
  return values
}

// Split a tick at the first contact. Recompute the complete state there so even
// a sparse export has a ground sample with consistent speed, lift and location.
function contact(p, prior, command, seconds, ground) {
  let lo = 0,
    hi = seconds
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (Aero.step(p, prior, command, mid).h > ground) lo = mid
    else hi = mid
  }
  return { ...Aero.step(p, prior, command, hi), h: ground }
}

// Point-mass flight on a flat datum. The browser adds terrain.
function simulate(input) {
  const {
    duration = 60,
    sample_hz: rate = 10,
    maneuver = 'banked-turn',
    controls,
    ground_m: ground = 0,
    bank_deg: bankDeg = 28,
  } = input
  if (!Number.isFinite(duration) || duration <= 0 || duration > 600)
    fail('duration must be positive and no more than 600 s')
  if (![1, 2, 5, 10, 25, 50].includes(rate)) fail('sample_hz must be 1, 2, 5, 10, 25 or 50')
  if (!Number.isFinite(ground)) fail('ground_m must be finite')
  if (!Number.isFinite(bankDeg) || Math.abs(bankDeg) > 65)
    fail('bank_deg must be between -65 and 65 degrees')
  if (!['level', 'banked-turn', 'controls'].includes(maneuver))
    fail('maneuver must be level, banked-turn or controls')
  if (maneuver === 'controls') {
    if (!Array.isArray(controls) || !controls.length || controls.length > 1000)
      fail('controls must list 1 to 1000 steps of { t, bank, alpha, throttle }')
    let previous = -1
    for (const c of controls) {
      for (const k of ['t', 'bank', 'alpha', 'throttle'])
        if (!Number.isFinite(c?.[k])) fail('Each control step needs numeric ' + k)
      if (c.t < 0 || c.t <= previous)
        fail('Control times must be nonnegative and strictly increasing')
      if (Math.abs(c.bank) > 65) fail('Control bank must be between -65 and 65 degrees')
      if (c.alpha < -7 || c.alpha > 23) fail('Control alpha must be between -7 and 23 degrees')
      if (c.throttle < 0 || c.throttle > 1) fail('Control throttle must be between 0 and 1')
      previous = c.t
    }
  }
  const p = aircraftOf(input),
    initial = Aero.start(p),
    level = Aero.trim(p)
  const maxBank = (Math.acos(Math.min(1, level.stall ** 2 / p.speed ** 2)) / Aero.rad) * 0.85
  const peak = Aero.clamp(bankDeg, -maxBank, maxBank)
  const hz = Math.round(1 / Aero.dt),
    every = hz / rate
  const rows = input.rows_out === false ? undefined : []
  let s = initial,
    ended = Aero.stop(s, ground) || null,
    samples = 0,
    maxBankSeen = 0,
    maxLoad = -Infinity,
    minSpeed = Infinity,
    tick = 1,
    at = 0
  function observe(emit) {
    const loads = Aero.loads(p, s)
    maxBankSeen = Math.max(maxBankSeen, Math.abs(s.bank))
    maxLoad = Math.max(maxLoad, loads.n)
    minSpeed = Math.min(minSpeed, s.v)
    if (!emit) return
    samples++
    if (rows) rows.push(outputRow({ ...s, ...loads }))
  }
  observe(true)
  while (!ended && s.t < duration) {
    // Anchor integration to integer ticks. Output cadence never changes the physics.
    const boundary = tick / hz
    let until = Math.min(duration, boundary)
    let command = initial
    if (maneuver === 'controls') {
      while (at < controls.length && controls[at].t <= s.t) at++
      if (at) command = controls[at - 1]
      if (at < controls.length) until = Math.min(until, controls[at].t)
    } else if (maneuver === 'banked-turn') {
      const bank = peak * Math.sin((s.t * Math.PI) / 30) * Math.sin((s.t * Math.PI) / 60),
        trim = Aero.trim(p, initial.h, initial.v, bank)
      command = {
        bank,
        alpha: Aero.clamp(trim.alpha, -7, 23),
        throttle: Math.min(1, trim.throttle),
      }
    }
    const prior = s,
      seconds = until - prior.t
    s = Aero.step(p, prior, command, seconds)
    s.t = until
    if (s.h <= ground) s = contact(p, prior, command, seconds, ground)
    ended = Aero.stop(s, ground) || null
    observe(ended || s.t === duration || (until === boundary && tick % every === 0))
    if (until === boundary) tick++
  }
  return {
    model: 'Point mass, 50 Hz integration, flat datum. Simulation only.',
    ended,
    samples,
    duration_s: s.t,
    summary: {
      ...summary(p),
      max_bank_deg: round(maxBankSeen),
      max_load_g: round(maxLoad),
      min_speed_mps: round(minSpeed),
      height_change_m: round(s.h - initial.h),
    },
    rows,
  }
}
function bus(input) {
  const settings = { ...Compute.defaults, ...object(input.bus ?? {}, 'bus') },
    monitor = input.monitor ?? Compute.firmware,
    { data } = Compute.circuit(settings, flightOf(input), monitor)
  const flagged = data.filter((r) => r.values.warning !== 0),
    offline = data.filter((r) => !r.online)
  return {
    model: 'Accessory bus with assumed loads. The servo load follows bank angle. Simulation only.',
    bus: settings,
    summary: {
      frames: data.length,
      flagged_frames: flagged.length,
      first_flag_s: flagged.length ? flagged[0].t : null,
      supply_lost_s: offline.length ? offline[0].t : null,
      peak_current_a: round(Math.max(...data.map((r) => r.current))),
      min_bus_v: round(Math.min(...data.map((r) => r.bus_v))),
      remaining_ah: round(data.at(-1).remaining_ah),
      over_current_limit: Math.max(...data.map((r) => r.current)) > settings.limit,
    },
    rows:
      input.rows_out === false
        ? undefined
        : data.map(({ values, ...r }) => outputRow({ ...r, ...values })),
  }
}
function worksheet(input) {
  if (typeof input.script !== 'string') fail('script must be text, one assignment per line')
  const rows = flightOf(input),
    names = Object.keys(rows[0]),
    compiled = Compute.compile(input.script, names),
    header = input.cpp ? compiled.header({ includeNames: false }) : undefined
  const out = rows.map((r) => ({ t: r.t, ...compiled.run({ ...r }) }))
  return {
    outputs: compiled.keys,
    statistics: Object.fromEntries(
      compiled.keys.map((k) => {
        const values = out.map((r) => r[k])
        return [
          k,
          {
            min: round(Math.min(...values)),
            mean: round(values.reduce((a, b) => a + b, 0) / values.length),
            max: round(Math.max(...values)),
            final: round(values.at(-1)),
          },
        ]
      })
    ),
    cpp_header: header,
    cpp_inputs: input.cpp ? names.map((name, i) => ({ id: 'v' + i, name })) : undefined,
    rows: input.rows_out === false ? undefined : out.map(outputRow),
  }
}
function circuit(input) {
  const preset = input.preset ?? (input.net ? null : 'stage')
  if (preset && !Circuit.presets[preset])
    fail('preset must be one of ' + Object.keys(Circuit.presets).join(', '))
  const cfg = { ...Circuit.presets[preset || 'rc'] }
  for (const k of ['net', 'code', 'duration', 'steps', 'mass', 'friction', 'spring'])
    if (input[k] !== undefined) cfg[k] = input[k]
  const dc = input.analysis === 'dc',
    result = Circuit.run(cfg, dc),
    last = result.rows.at(-1)
  const keys = Object.keys(last).filter((k) => k !== 't')
  return {
    analysis: dc ? 'dc' : 'transient',
    nodes: result.nodes,
    timestep_s: dc ? null : round(result.dt),
    samples: result.rows.length,
    final: mapValues(last, round),
    extrema: Object.fromEntries(
      keys.map((k) => {
        const values = result.rows.map((r) => r[k])
        return [k, { min: round(Math.min(...values)), max: round(Math.max(...values)) }]
      })
    ),
    rows: input.rows_out === false ? undefined : result.rows.map((r) => mapValues(r, round)),
  }
}
// Electrical CAD export. The circuit is solved first so ratings are checked against its stress.
function ecad(input) {
  const preset = input.preset ?? (input.net ? null : 'stage')
  if (preset && !Circuit.presets[preset])
    fail('preset must be one of ' + Object.keys(Circuit.presets).join(', '))
  const cfg = { ...Circuit.presets[preset || 'rc'] }
  for (const k of ['net', 'code', 'duration', 'steps', 'mass', 'friction', 'spring'])
    if (input[k] !== undefined) cfg[k] = input[k]
  const plan = Ecad.plan(cfg, input.check === false ? undefined : Circuit.run(cfg, false))
  // The SPICE deck covers electrical parts only, so a motor circuit has none.
  let spice = null,
    spiceNote
  try {
    spice = Circuit.spice(cfg)
  } catch (e) {
    spiceNote = e.message
  }
  return {
    note: 'Parts are generic classes with standard ratings, not qualified components. Confirm every choice against a manufacturer datasheet.',
    checked: plan.checked,
    parts: plan.parts,
    issues: plan.issues,
    kicad_netlist: Ecad.kicad(plan, { date: input.date }),
    bom_csv: Ecad.bom(plan),
    spice,
    spice_note: spiceNote,
    tolerance:
      typeof input.tolerance === 'string' ? Ecad.tolerance(cfg, input.tolerance) : undefined,
  }
}
function logOf(input) {
  if (typeof input.csv === 'string') return Flight.csv(input.csv)
  if (typeof input.ulog_base64 === 'string') {
    const bytes = Buffer.from(input.ulog_base64, 'base64')
    return Flight.ulog(Uint8Array.from(bytes).buffer)
  }
  if (typeof input.dataflash_base64 === 'string')
    return Flight.dataflash(Uint8Array.from(Buffer.from(input.dataflash_base64, 'base64')).buffer)
  fail('Provide csv text, dataflash_base64 or ulog_base64')
}
function log(input) {
  const data = logOf(input)
  return {
    source: data.source,
    duration_s: round(data.duration),
    notes: data.notes,
    events: (data.events || []).slice(0, 200),
    channels: Object.fromEntries(
      Object.entries(data.signals).map(([name, s]) => {
        let lo = Infinity,
          hi = -Infinity,
          sum = 0
        for (const v of s.v) {
          lo = Math.min(lo, v)
          hi = Math.max(hi, v)
          sum += v
        }
        return [
          name,
          { samples: s.v.length, min: round(lo), mean: round(sum / s.v.length), max: round(hi) },
        ]
      })
    ),
  }
}
function scan(input) {
  const data = logOf(input),
    names = Object.keys(data.signals)
  if (!Object.hasOwn(data.signals, input.channel ?? ''))
    fail('channel must be one of: ' + names.join(', '))
  const result = Inspector.scan(data.signals[input.channel], {
    start: 0,
    end: data.duration,
    threshold: input.threshold ?? 5,
    floor: input.floor ?? 0,
  })
  return {
    source: data.source,
    channel: input.channel,
    method: 'Rolling robust statistics. A flag is a statistical outlier, not a diagnosed fault.',
    note: result.evaluated
      ? undefined
      : 'Nothing was evaluated. The scan needs more than 12 time bins of history, so this is not a clean result.',
    ...result,
  }
}
// The review checks report bad input as { ok: false, reason }. Here that becomes an error.
function checked(result) {
  if (!result.ok) fail(result.reason)
  const { ok, ...rest } = result
  return rest
}
const plain = (grid) => grid.map((cells) => Array.from(cells))
function mask(input) {
  const Mask = require('../sensor-mask')
  if (!Array.isArray(input.meshes)) fail('meshes must be a list')
  let meshes
  try {
    meshes = input.meshes.map((m) => {
      if (m?.stl_base64 === undefined && m?.stl === undefined) return m
      const data = m.stl ?? Buffer.from(String(m.stl_base64), 'base64')
      return { ...Mask.fromStl(data, m.scale ?? 1), name: m.name, added: m.added }
    })
  } catch (e) {
    fail(e.message)
  }
  const compare = meshes.some((m) => m?.added)
  const r = checked(Mask[compare ? 'compare' : 'compute']({ ...input, meshes }))
  // The full ray grid is large. Return it only on request.
  const trim = ({ grid, rows, ...rest }) =>
    input.grid_out ? { ...rest, rows, grid: plain(grid) } : rest
  if (!compare) return trim(r)
  return { ...r, before: trim(r.before), after: trim(r.after) }
}
function altimeter(input) {
  const S = require('../height-sensors')
  let ground
  try {
    ground = Number.isFinite(input.ground ?? 0)
      ? () => input.ground ?? 0
      : S.grid(object(input.ground, 'ground'))
  } catch (e) {
    fail(e.message)
  }
  const radar = checked(S.radar({ ...input, ground }))
  const out = { ...radar }
  if (input.other !== undefined) {
    // A second height source over the same track, to compare against the radar reading.
    const other = checked(
      S.radar({
        track: input.track,
        ground,
        halfAnglesDeg: [0.01, 0.01],
        rings: 1,
        mode: 'nadir',
        ...object(input.other, 'other'),
      })
    )
    out.other = other
    out.disagreement = checked(
      S.disagreement(radar.readings, other.readings, input.gateM ?? fail('gateM is required'))
    )
  }
  if (input.rows_out === false) {
    delete out.readings
    if (out.other) delete out.other.readings
  }
  return out
}
// The catalogue is the contract: names, what each does and the inputs it reads.
const commands = {
  isolation: {
    summary: 'Rank observations or compare measured harness drop against two models.',
    input: {
      a: 'Harness A in mΩ',
      b: 'Harness B in mΩ',
      total: 'Total series mΩ',
      error: 'Combined error bound in mV',
      current: 'Load in A for planning',
      csv: 'Optional t,current_a,bus_v,pack_v',
      jsonl: 'Optional same-clock CSIA state log',
    },
    run(input) {
      const I = require('../isolation')
      return input.csv === undefined ? I.plan(input) : I.evidence(input)
    },
  },
  csia: {
    summary: 'Summarize one CSIA state JSONL recording without executing actions.',
    input: { jsonl: 'State log text' },
    run: (input) => require('../isolation').csia(input.jsonl).summary,
  },
  adapt: {
    summary: 'Score a DXC10 ADAPT-Lite recording before revealing its annotated fault.',
    input: { scenario: 'SCN file text' },
    run: (input) => require('../adapt-monitor').scenario(input.scenario),
  },
  coverage: {
    summary: 'Repeat a pairwise diagnostic coverage check across two revision reports.',
    input: { before: 'Reference report', after: 'Candidate report' },
    run: (input) => require('../isolation').compare(input.before, input.after),
  },
  study: {
    run: (input) => require('../studies').solve(input),
    summary: 'Beam FEA or laminar channel verification',
    input: { kind: 'beam or channel', n: '2 to 64 elements' },
  },
  board: {
    run: (input) => {
      const H = require('../hardware'),
        { devices, tracks, errors, warnings, deck, sketch } = H.compile({
          ...H.initial,
          ...input,
        })
      return { devices, tracks, errors, warnings, deck, sketch }
    },
    summary: 'Route a through-hole test board and generate firmware',
    input: {
      net: 'Fixed V1 and passive netlist',
      on: 'High duration ms',
      off: 'Low duration ms',
      pin: 'Arduino digital pin',
    },
  },
  atmosphere: {
    run: ({ altitude = 0, speed = 0, offset = 0 }) =>
      require('../atmosphere').at(altitude, speed, offset),
    summary: 'Standard atmosphere and ideal-gas Mach indicators, no aerodynamic performance model.',
    input: {
      altitude: 'Geometric metres',
      speed: 'True airspeed m/s',
      offset: 'Temperature adjustment K at fixed pressure',
    },
  },
  diagnose: {
    run: (input) => {
      const analysis = require('../diagnostics')
      const data = logOf(input),
        result = analysis.run(data, input)
      if (input.compare) result.comparison = analysis.compare(data, logOf(input.compare))
      return result
    },
    summary:
      'Review CSV, PX4 ULog or ArduPilot DataFlash evidence. Optional second run aligned by elapsed seconds.',
    input: {
      csv: 'text',
      ulog_base64: 'PX4 binary',
      dataflash_base64: 'ArduPilot binary',
      minV: 'optional volts',
      maxA: 'optional absolute amps',
      compare: 'second log input',
    },
  },
  review: {
    run: (input) => {
      const review = require('../review'),
        result = review.run(input)
      if (input.tune === true) result.gains = review.tune(result)
      return result
    },
    summary: 'Compare a motorized slide change with its baseline at two step sizes.',
    input: {
      base: 'Bench configuration, defaults to stage',
      request: 'Mass 5 kg, R1 3 ohm or Increase payload by 30%',
      tune: 'true tests nine controller gain pairs on the original slide',
      limits: 'peakA, travelMm, atMs, minSpeed, radiusMm, usableWh, heatCapacity, maxRise',
    },
  },
  aircraft: {
    run: aircraft,
    summary: 'Check an aircraft definition and return area, stall speed, trim and peak L/D.',
    input: {
      aircraft: 'Optional overrides of the default touring aircraft',
      polar: 'true adds the speed polar',
    },
  },
  simulate: {
    run: simulate,
    summary: 'Fly a point-mass simulation and return sampled states and loads.',
    input: {
      aircraft: 'Optional aircraft overrides',
      duration: 'Seconds, up to 600. Default 60',
      maneuver: 'level, banked-turn (default) or controls',
      bank_deg: 'Signed peak bank in degrees, -65 to 65. Default 28, reduced near stall',
      controls:
        '1 to 1000 steps, strictly increasing t >= 0 s, bank -65 to 65°, alpha -7 to 23°, throttle 0 to 1. Trim until first step.',
      sample_hz: '1, 2, 5, 10 (default), 25 or 50. Always includes the final state.',
      ground_m: 'Ground height that ends the flight. Default 0',
      rows_out: 'false omits per-sample rows',
    },
  },
  bus: {
    run: bus,
    summary: 'Run the accessory power bus and monitor logic against a flight.',
    input: {
      bus: 'Optional overrides: volts, ah, resistance, harness (round-trip mΩ), boards_w, efficiency, computer, sensors, radio, servos, limit, threshold',
      monitor: 'Optional monitor script that defines warning',
      rows: 'Recorded flight rows with t and bank, or omit and pass simulate settings',
      rows_out: 'false omits per-frame rows',
    },
  },
  worksheet: {
    run: worksheet,
    summary: 'Evaluate a worksheet script on every flight sample and return statistics.',
    input: {
      script: 'One assignment per line, for example speed_kmh = v * 3.6',
      rows: 'Rows to evaluate, or omit and pass simulate settings',
      cpp: 'true adds a C++17 header that implements the script',
      rows_out: 'false omits per-sample rows',
    },
  },
  ecad: {
    run: ecad,
    summary:
      'Choose library parts for a netlist, check their ratings against the solved run, and return a KiCad netlist, a bill of materials and a SPICE deck.',
    input: {
      preset: Object.keys(Circuit.presets).join(', '),
      net: 'Netlist text. Optional comments pick parts: R1 a b 10k // pkg=1206, D1 a k IS=2.52e-9 N=1.752 // part=1N4148',
      check: 'false skips the transient run and the rating check',
      tolerance: 'Optional signal such as v_out. Runs every tolerance corner and returns its span',
      duration: 'Seconds',
      steps: 'Number of time steps',
      date: 'Optional date text written into the netlist header',
    },
  },
  circuit: {
    run: circuit,
    summary: 'Solve a netlist, transient or DC, with an optional motor and controller.',
    input: {
      preset: Object.keys(Circuit.presets).join(', '),
      net: 'Netlist text, for example V1 vin 0 5. Parts V, I, R, C, L, M and D (D1 a k IS=1e-14 N=1)',
      code: 'Controller script that defines command',
      analysis: 'transient (default) or dc',
      duration: 'Seconds',
      steps: 'Number of time steps',
      mass: 'Load in kg',
      friction: 'Damping in N s/m',
      spring: 'Spring rate in N/m',
      rows_out: 'false omits per-step rows',
    },
  },
  log: {
    run: log,
    summary: 'Parse a CSV or PX4 ULog recording and summarize every channel.',
    input: { csv: 'CSV text', ulog_base64: 'A ULog file, base64 encoded' },
  },
  bay: {
    run: (input) => checked(require('../bay-thermal').estimate(input)),
    summary: 'Steady air temperature inside an electronics bay from power, airflow and walls.',
    input: {
      powerW: 'Heat released inside the bay',
      ambientC: 'Outside air temperature',
      pressurePa: 'Outside pressure. Default 101325',
      flowM3s: 'Outside air passing through the bay. Default 0',
      wallAreaM2: 'Wall area that conducts to outside air. Default 0',
      wallThicknessM: 'Wall thickness, needed with wallAreaM2',
      wallConductivityWmK: 'Wall conductivity, needed with wallAreaM2',
      insideH: 'Inside film coefficient in W/m²K. Default 5',
      outsideH: 'Outside film coefficient, or give airspeedMps and lengthM for a flat plate',
      solarWm2: 'Sunlight on the skin, with absorptivity and sunlitAreaM2',
      parts: 'Optional [{ name, powerW, thetaCA }] for case temperatures',
      limitC: 'Optional temperature limit for a margin',
    },
  },
  radome: {
    run: (input) => checked(require('../radome').review(input)),
    summary: 'Loss through a flat dielectric wall across frequency, permittivity and angle.',
    input: {
      frequencyHz: 'One frequency or [low, high]',
      permittivity: 'Relative permittivity, one value or [low, high]',
      lossTangent: 'Default 0',
      angleDeg: 'Incidence angle from the wall normal, one value or [low, high]. Default 0',
      polarization: 'TE or TM. Both are checked when omitted',
      limitDb: 'Allowed one-way loss. Default 0.5',
      thicknessM: 'Optional wall to judge against the limit',
      minPrintableM: 'Optional thinnest wall the process can make',
      maxThicknessM: 'Upper end of the thickness sweep. Default 0.01',
    },
  },
  drag: {
    run: (input) => checked(require('../drag-area').change(input)),
    summary: 'Drag, power and lift to drag before and after adding or fairing external parts.',
    input: {
      areaM2: 'Wing reference area',
      cd0: 'Zero-lift drag coefficient before the change',
      massKg: 'Flight mass',
      spanM: 'Wing span',
      speedMps: 'True airspeed',
      densityKgM3: 'Air density. Default 1.225',
      oswald: 'Span efficiency. Default 0.8',
      efficiency: 'Propulsive efficiency for the power change. Default 1',
      items: '[{ name, dragAreaM2 or frontalAreaM2 and cd, covers: the same fields }]',
    },
  },
  heights: {
    run: (input) => checked(require('../height-sources').analyze(input)),
    summary: 'Which error causes a set of height sources share, and what a cross-check can catch.',
    input: {
      sources: '[{ name, causes: [text], sigmaM, weight }], at least two',
      estimator: 'median, mean or weighted. Default median',
      gateM: 'Disagreement that raises a flag',
      biasM: 'Size of the error each cause is assumed to inject',
    },
  },
  mask: {
    run: mask,
    summary: 'Directions of a sensor view blocked by aircraft geometry, before and after add-ons.',
    input: {
      originM: 'Sensor origin [x, y, z] in the mesh frame',
      forward: 'Boresight direction',
      right: 'Direction of positive azimuth, perpendicular to forward',
      azDeg: '[min, max, step]',
      elDeg: '[min, max, step]. Positive toward forward x right',
      meshes:
        '[{ name, points, index } or { name, stl_base64, scale }]. added: true marks an add-on',
      minRangeM: 'Ignore hits nearer than this. Default 0',
      maxRangeM: 'Ignore hits beyond this',
      grid_out: 'true returns every ray',
    },
  },
  altimeter: {
    run: altimeter,
    summary: 'Simulated radar altimeter readings over terrain, optionally against a second source.',
    input: {
      track: '[{ t, x, y, z, yawRad }] with z above the terrain datum',
      ground: 'A height in m, or { originM, stepM, heightsM } as a grid',
      halfAnglesDeg: '[along, across] beam half angles',
      mode: 'nearest, nadir or mean return. Default nearest',
      biasM: 'Default 0',
      sigmaM: 'Noise standard deviation. Default 0',
      seed: 'Noise seed. Default 1',
      dropouts: '[[start, end]] in s',
      minM: 'Shortest reportable range',
      maxM: 'Longest reportable range',
      other: 'Optional second source { biasM, sigmaM, seed, dropouts } read at nadir',
      gateM: 'Disagreement gate, needed with other',
      rows_out: 'false omits the readings',
    },
  },
  camera: {
    run: (input) => checked(require('../height-sensors').camera(input)),
    summary: 'Footprint, ground sample distance, motion blur and overlap of a nadir camera.',
    input: {
      aglM: 'Height above ground',
      focalMm: 'Focal length',
      sensorWidthMm: 'Sensor width, across track',
      sensorHeightMm: 'Sensor height, along track',
      widthPx: 'Image width',
      heightPx: 'Image height',
      speedMps: 'Optional ground speed',
      exposureS: 'Optional exposure time, for blur',
      frameHz: 'Optional frame rate, for forward overlap',
    },
  },
  scan: {
    run: scan,
    summary: 'Scan one channel of a recording for statistical outliers.',
    input: {
      csv: 'CSV text',
      ulog_base64: 'A ULog file, base64 encoded',
      channel: 'Exact channel name from the log command',
      threshold: 'Robust score that raises a finding. Default 5',
      floor: 'Scale floor in channel units. Default 0',
    },
  },
}
function describe() {
  return {
    name: 'SWORT FlightTrace API',
    version,
    notice: 'Simulation and post-flight review only. Not for operational decisions.',
    commands: mapValues(commands, ({ summary, input }) => ({ summary, input })),
  }
}
function run(name, input = {}) {
  if (!Object.hasOwn(commands, name))
    fail('Unknown command ' + name + '. Use one of: ' + Object.keys(commands).join(', '))
  return commands[name].run(object(input, 'input'))
}
module.exports = { version, run, describe, commands: Object.keys(commands) }
