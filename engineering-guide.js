'use strict'

// All destinations and evidence are produced here. The optional local model can only pick a topic.
globalThis.EngineeringGuide = (() => {
  const node = typeof module !== 'undefined'
  const fmt = (n) => String(Number(n.toPrecision(5)))
  const saved = (text) => ({ text, evidence: true })
  const hint = (text) => ({ text, evidence: false })
  const topics = {
    privacy: [
      'Check the sharing boundary',
      'hub.html#projects',
      /\b(cyber\w*|privacy|private|secure\w*|security|confidential|secrets?|credentials?|safe to share)\b/,
    ],
    checks: [
      'Review the saved design',
      'hub.html#review',
      /\b(blunders?|check (?:my |the )?(?:project|design|system|everything)|readiness|safe|safety|risks?|blockers?|what (?:could|can) fail|what should i fix|audit|preflight|design review)\b/,
    ],
    explore: [
      'Compare project snapshots',
      'hub.html#explore',
      /\b(explore|collaborat\w*|peer review|public projects?|github|community)\b/,
    ],
    parts: [
      'Inspect a component',
      'index.html#layout',
      /\b(microcontrollers?|mcu|chips?|ic|ics|stm32\w*|datasheets?|package pins)\b/,
    ],
    account: [
      'Open project storage',
      'hub.html#projects',
      /\b(log ?in|sign ?in|account|save (?:my )?project|cloud storage)\b/,
    ],
    plans: [
      'Compare workspace plans',
      'hub.html#plans',
      /\b(plans|pricing|subscriptions?|paid plan|business plan|upgrade my account)\b/,
    ],
    install: [
      'Install FlightTrace',
      'hub.html#app',
      /\b(install|pwa|desktop app|download (?:the )?app|add to home screen)\b/,
    ],
    learn: [
      'Start a guided lesson',
      'learn.html',
      /\b(learn\w*|teach|tutorials?|courses?|practice|beginner|lessons?|quiz|onboard\w*)\b/,
    ],
    validate: [
      'Compare measured and simulated signals',
      'validate.html',
      /\b(measure(?:d|ments?)?|validat\w*|uncertaint\w*|residuals?|rmse|confidence|calibrat\w*|compare (?:my )?(?:data|logs?|traces?|recordings?|runs?))\b/,
    ],
    fabricate: [
      'Prepare the board for fabrication',
      'hub.html#fabricate',
      /\b(buy|order|fabricat\w*|manufacturer\w*|gerbers?|bom|quote|procure\w*|purchase)\b/,
    ],
    process: [
      'Balance two liquid streams',
      'hub.html#process',
      /\b(mix\w*|heat duty|process|chemical\w*|chemistry|solute|concentration|enthalpy|fluid|stream[s]?|coolant)\b/,
    ],
    history: [
      'Inspect saved revisions',
      'hub.html#projects',
      /\b(revisions?|history|restore|recover|version[s]?|rollback|undo)\b/,
    ],
    joint: [
      'Optimize the motorized slide',
      'index.html?coach=best&study=joint#bench',
      /\b(slide|springs?|coupled|multidisciplinary|electromechanical|motorized|servo travel|actuator|resistor and controller|optimi[zs]e (?:all|together))\b/,
    ],
    power: [
      'Check the accessory bus',
      'index.html?coach=best#electrical',
      /\b(power|batter\w*|brownout\w*|current|voltage|bus|watt\w*|overload\w*|energy|supply|amps?|endurance)\b/,
    ],
    geometry: [
      'Check assembly mass and geometry',
      'index.html#cad',
      /\b(cad|mass|weigh\w*|geometry|solids?|payload|assembl\w*|step|sketch\w*|extrud\w*|revolv\w*|boolean|bore|drill)\b/,
    ],
    wiring: [
      'Inspect schematic connectivity',
      'index.html#circuit',
      /\b(schematics?|netlists?|pinout|wiring|pins?)\b/,
    ],
    layout: [
      'Inspect board layout',
      'index.html#layout',
      /\b(pcb|board|impedance|router|routing|traces?|vias?|copper|clearance|footprints?)\b/,
    ],
    bench: [
      'Inspect the Bench circuit',
      'index.html#bench',
      /\b(spice|diodes?|transient|networks?|circuits?|resistors?|capacitors?|inductors?)\b/,
    ],
    software: [
      'Inspect software and signals',
      'index.html#code',
      /\b(code|scripts?|firmware|worksheet|formulas?|programming|software)\b/,
    ],
    flight: [
      'Open the flight deck',
      'deck.html',
      /\b(fly|flight|deck|airports?|cockpit|terrain|cities|globe|world|clouds?|aircraft|planes?|stall|replay|3d|airspeed|altitude)\b/,
    ],
    logs: [
      'Inspect a flight recording',
      'analyzer.html',
      /\b(telemetry|csv|logs?|ulog|dataflash|anomal\w*|spectrum|vibration)\b/,
    ],
    clarify: ['Choose an engineering task', 'learn.html', null],
  }
  function classify(text) {
    if (
      /\b(cad|assembly)\b.*\b(mass|weigh\w*)\b|\b(mass|weigh\w*)\b.*\b(cad|assembly)\b/.test(text)
    )
      return 'geometry'
    if (
      /\b(compare|validate|measured)\b/.test(text) &&
      /\b(simulat\w*|model|sensor|run|signals?)\b/.test(text)
    )
      return 'validate'
    if (/\b(telemetry|logs?|ulog|dataflash)\b/.test(text) && /\b(flight|aircraft)\b/.test(text))
      return 'logs'
    return Object.keys(topics).find((k) => topics[k][2]?.test(text)) || 'clarify'
  }
  function replay(project) {
    const rows = project?.rows
    if (
      !Array.isArray(rows) ||
      !rows.length ||
      rows.length > 20000 ||
      !rows.every(
        (r, i) =>
          Number.isFinite(r?.t) &&
          r.t >= 0 &&
          r.t <= 1801 &&
          (!i || r.t > rows[i - 1].t) &&
          Number.isFinite(r.bank) &&
          Math.abs(r.bank) <= 65
      )
    )
      return null
    return rows
  }
  function power(ws, rows) {
    const engine = node ? require('./compute') : typeof Compute !== 'undefined' && Compute
    if (!ws.bus || !engine)
      return hint(
        'Set pack voltage, capacity, harness resistance and limits in Electrical. Record a flight to compare accessory loads.'
      )
    try {
      engine.validate(ws.bus)
      const bus = { ...ws.bus, boards_w: 0, cut_w: 0, branch_loss_w: 0 }
      // Do not execute the saved monitor. Recalculate the built-in thresholds.
      const { data } = engine.circuit(bus, rows || [{ t: 0, bank: 0 }], engine.firmware)
      let max = 0,
        min = Infinity,
        offline = 0,
        flags = 0
      for (const d of data) {
        if (!d.online) offline++
        else {
          max = Math.max(max, d.current)
          min = Math.min(min, d.bus_v)
          if (d.current > bus.limit || d.bus_v < bus.threshold) flags++
        }
      }
      const scope = rows
        ? data.length === 1
          ? 'One replay sample.'
          : data.length + ' replay samples.'
        : 'Wings-level estimate at startup only.'
      const values =
        offline === data.length
          ? 'No online samples.'
          : 'Online peak ' +
            fmt(max) +
            ' A, minimum ' +
            fmt(min) +
            ' V. Margins ' +
            fmt(bus.limit - max) +
            ' A and ' +
            fmt(min - bus.threshold) +
            ' V. ' +
            (flags
              ? flags + ' outside limits. Negative margins indicate violations.'
              : 'No online violations.')
      return saved(
        scope +
          ' ' +
          values +
          ' Offline samples ' +
          offline +
          '. Base accessories only. Check linked boards in Electrical and assess propulsion separately.'
      )
    } catch {
      return hint(
        'Check the saved electrical settings, battery profile and limits before estimating bus margins.'
      )
    }
  }
  function geometry(ws) {
    const parts = ws.design?.parts
    if (!Array.isArray(parts) || !parts.length || parts.length > 10000)
      return hint(
        'Open CAD and select an assembly. Assign masses to imported parts before linking the assembly to Bench.'
      )
    if (!parts.every((p) => Number.isFinite(p?.mass) && p.mass >= 0 && p.mass < 1e12))
      return hint(
        'Resolve missing or invalid part masses in CAD before comparing the Bench payload.'
      )
    const mass = parts.reduce((total, p) => total + p.mass, 0),
      zeros = parts.filter((p) => !p.mass).length
    const load = ws.lab?.mass
    const message =
      Number.isFinite(load) && load > 0
        ? ' Bench ' +
          fmt(load) +
          ' kg (' +
          (ws.lab.linkedMass === true ? 'linked' : 'independent') +
          '). CAD minus Bench ' +
          fmt(mass - load) +
          ' kg.'
        : ''
    return saved(
      parts.length +
        (parts.length === 1 ? ' CAD part totals ' : ' CAD parts total ') +
        fmt(mass) +
        ' kg including hidden parts.' +
        message +
        ' ' +
        zeros +
        ' zero-mass ' +
        (zeros === 1 ? 'entry.' : 'entries.') +
        ' Verify densities and imported masses before sizing the load.'
    )
  }
  function advice(key, project) {
    const ws = project?.workspace || {}
    const rows = replay(project)
    switch (key) {
      case 'privacy': {
        const types = [
          rows && 'flight telemetry',
          ws.design?.parts?.length && 'assembly geometry',
          ws.multilayer?.parts?.length && 'PCB data',
          (ws.monitor || ws.scripts?.length) && 'code',
          ws.processInputs?.length && 'process inputs',
        ].filter(Boolean)
        const next =
          'Review exported JSON for location data, credentials and proprietary work before sharing. Use a quote brief for pricing. Local profiles do not encrypt browser data. No security certification is performed.'
        return types.length
          ? saved('This snapshot includes ' + types.join(', ') + '. ' + next)
          : hint(next)
      }
      case 'checks':
        return hint(
          'Check limits, firmware flags and missing evidence in the current snapshot. Review each proposed change separately. This cannot establish operational safety.'
        )
      case 'parts':
        return hint(
          'In the PCB Parts panel, choose a component and select Inspect footprint and pins. Filter by signal, verify the package and pin 1 with the datasheet, then place the part. This editor works with packaged components.'
        )
      case 'explore':
        return hint(
          'Explore reference projects or open Peer review to compare snapshots and save a separate revision. Inspect any file before sharing.'
        )
      case 'power':
        return power(ws, rows)
      case 'geometry':
        return geometry(ws)
      case 'joint': {
        const lab = ws.lab
        const help =
          'Use Motorized slide. Compare R1, spring and gains at fixed load and limits. Check passive return force before applying a lower-energy design.'
        if (
          !Number.isFinite(lab?.mass) ||
          lab.mass <= 0 ||
          !Number.isFinite(lab.spring) ||
          lab.spring < 0
        )
          return hint(help)
        return saved(
          'Bench load ' + fmt(lab.mass) + ' kg, spring ' + fmt(lab.spring) + ' N/m. ' + help
        )
      }
      case 'flight': {
        const note =
          'Inspect terrain and visibility in Flight deck. Treat the replay as simulation data.'
        if (!rows || !rows.every((r) => Number.isFinite(r.v) && r.v >= 0 && r.v <= 190))
          return hint(note)
        const speeds = rows.map((r) => r.v)
        return saved(
          'Saved airspeed range ' +
            fmt(Math.min(...speeds)) +
            ' to ' +
            fmt(Math.max(...speeds)) +
            ' m/s over ' +
            fmt(rows.at(-1).t - rows[0].t) +
            ' s. ' +
            note
        )
      }
      case 'validate': {
        const note =
          'Align clocks and units before comparing residuals. Include sensor and simulation uncertainty. A small average error can hide a transient.'
        return rows
          ? saved(
              (rows.length === 1
                ? 'One simulated sample in this replay. '
                : rows.length + ' simulated samples in this replay. ') + note
            )
          : hint(note)
      }
      case 'process': {
        const note =
          'Check constant heat capacities and single-phase, nonreactive mixing assumptions.'
        const model = node
          ? require('./process-lab')
          : typeof ProcessLab !== 'undefined' && ProcessLab
        if (model && ws.processInputs) {
          try {
            const m = model.solve(ws.processInputs)
            return saved(
              'Outlet ' +
                fmt(m.temperature) +
                ' °C at ' +
                fmt(m.rate) +
                ' kg/s. Total duty for target ' +
                fmt(m.requiredKW) +
                ' kW. ' +
                note
            )
          } catch {
            /* Incomplete project data cannot support an estimate. */
          }
        }
        return hint(
          'Enter both mass flows, inlet temperatures and target outlet temperature. ' + note
        )
      }
      case 'layout':
      case 'fabricate':
      case 'wiring': {
        const board = ws.multilayer
        const note = {
          fabricate:
            'Review drill maps, copper, stackup and supplier design rules before sharing any files. No order has been placed.',
          wiring:
            'Check power nets, pin assignments and intentional no-connects against each datasheet.',
          layout:
            'Run clearance and connectivity checks. Confirm stackup and impedance with the fabricator.',
        }[key]
        return board && Array.isArray(board.parts) && [2, 4, 6, 8].includes(board.layers)
          ? saved(
              board.parts.length +
                (board.parts.length === 1 ? ' placed component on ' : ' placed components on ') +
                board.layers +
                ' layers. ' +
                note
            )
          : hint(note)
      }
      case 'account':
        return hint(
          'Review the active project and destination before saving. A cloud copy includes the design, code and recorded flight.'
        )
      case 'plans':
        return hint(
          'Compare hosted storage allowances. All solvers are available in the local studio.'
        )
      case 'install':
        return hint(
          'Choose the install option for your device. Cloud access requires a network connection.'
        )
      case 'history':
        return hint(
          'Compare the saved revision with the active workspace. Keep a copy of unsaved changes before restoring.'
        )
      case 'bench':
        return hint(
          'Check the ground reference and branch values. Compare transient peaks after halving the time step.'
        )
      case 'software':
        return hint(
          'Choose the recorded dataset in Code. Inspect units and time alignment before adding derived signals.'
        )
      case 'logs':
        return hint(
          'Load a recording and inspect sampling gaps before attributing an anomaly to the vehicle.'
        )
      case 'learn':
        return hint('Start with a guided exercise, then repeat the check on a saved design.')
      default:
        return hint(
          'Name a component and a goal. Try “What is my bus margin?” or “Compare measured and simulated signals”.'
        )
    }
  }

  async function localTopic(text) {
    const lm = globalThis.LanguageModel
    if (!lm) return null
    const controller = new AbortController()
    const { signal } = controller
    let session, timer
    async function classifyLocally() {
      if ((await lm.availability()) !== 'available' || signal.aborted) return null
      session = await lm.create({ signal })
      if (signal.aborted) {
        session.destroy()
        return null
      }
      const choice = await session.prompt(
        'Classify this engineering request. Reply with one topic from ' +
          Object.keys(topics).join(', ') +
          '. Choose clarify if unclear.\n' +
          JSON.stringify(text),
        { signal }
      )
      return typeof choice === 'string' && Object.hasOwn(topics, choice.trim())
        ? choice.trim()
        : null
    }
    try {
      return await Promise.race([
        classifyLocally(),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve(null), 5000)
        }),
      ])
    } catch {
      return null
    } finally {
      clearTimeout(timer)
      controller.abort()
      session?.destroy?.()
    }
  }
  async function plan(prompt, projectOrNull, useOnDeviceAI = false) {
    const text = typeof prompt === 'string' ? prompt.slice(0, 800).trim().toLowerCase() : ''
    let topic = classify(text),
      inferred = false
    if (text && topic === 'clarify' && useOnDeviceAI === true) {
      const id = await localTopic(text)
      if (id && id !== 'clarify') {
        topic = id
        inferred = true
      }
    }
    const [title, url] = topics[topic]
    const { text: reason, evidence } = advice(topic, projectOrNull)
    const source =
      (inferred ? 'On-device topic · ' : '') + (evidence ? 'Project calculation' : 'Local guidance')
    return { title, reason, url, source }
  }
  return Object.freeze({ plan })
})()
if (typeof module !== 'undefined') module.exports = globalThis.EngineeringGuide
