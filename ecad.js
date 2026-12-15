'use strict'
// Electrical CAD export for Bench circuits: a parts plan with ratings, a bill of materials,
// and a KiCad netlist. Parts are generic classes with ratings that are standard for the
// package or type. They are starting points for a designer, not qualified components.
const Ecad = (() => {
  const Solver = typeof Circuit !== 'undefined' ? Circuit : require('./circuit')
  // Thick film chip resistors, 1 percent. Power at 70 C ambient and limiting element voltage.
  const resistors = [
    { pkg: '0603', watts: 0.1, volts: 75, footprint: 'Resistor_SMD:R_0603_1608Metric' },
    { pkg: '0805', watts: 0.125, volts: 150, footprint: 'Resistor_SMD:R_0805_2012Metric' },
    { pkg: '1206', watts: 0.25, volts: 200, footprint: 'Resistor_SMD:R_1206_3216Metric' },
    { pkg: '2512', watts: 1, volts: 200, footprint: 'Resistor_SMD:R_2512_6332Metric' },
  ]
  // Capacitors by the largest value each class commonly offers at its voltage rating.
  const capacitors = [
    {
      kind: 'X7R ceramic',
      pkg: '0603',
      max: 100e-9,
      volts: 50,
      tol: 10,
      use: 0.5,
      footprint: 'Capacitor_SMD:C_0603_1608Metric',
    },
    {
      kind: 'X7R ceramic',
      pkg: '0805',
      max: 1e-6,
      volts: 50,
      tol: 10,
      use: 0.5,
      footprint: 'Capacitor_SMD:C_0805_2012Metric',
    },
    {
      kind: 'X7R ceramic',
      pkg: '1206',
      max: 10e-6,
      volts: 25,
      tol: 10,
      use: 0.5,
      footprint: 'Capacitor_SMD:C_1206_3216Metric',
    },
    {
      kind: 'Aluminium electrolytic',
      pkg: 'Radial 5 mm',
      max: 100e-6,
      volts: 25,
      tol: 20,
      use: 0.8,
      polar: true,
      footprint: 'Capacitor_THT:CP_Radial_D5.0mm_P2.00mm',
    },
    {
      kind: 'Aluminium electrolytic',
      pkg: 'Radial 8 mm',
      max: 470e-6,
      volts: 25,
      tol: 20,
      use: 0.8,
      polar: true,
      footprint: 'Capacitor_THT:CP_Radial_D8.0mm_P3.50mm',
    },
    {
      kind: 'Aluminium electrolytic',
      pkg: 'Radial 10 mm',
      max: 2200e-6,
      volts: 25,
      tol: 20,
      use: 0.8,
      polar: true,
      footprint: 'Capacitor_THT:CP_Radial_D10.0mm_P5.00mm',
    },
  ]
  // Through-hole classes for the hardware editor's board: 7.62 mm axial parts and 5 mm
  // radial capacitors. The board's own capacitor pitch is 5.08 mm, which these leads fit.
  const leaded = {
    resistors: [
      {
        text: 'Metal film axial resistor',
        pkg: 'Axial 0.25 W',
        watts: 0.25,
        volts: 250,
        tol: 1,
        footprint: 'Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P7.62mm_Horizontal',
      },
    ],
    capacitors: [
      {
        kind: 'X7R leaded ceramic',
        pkg: 'Radial 5 mm pitch',
        max: 1e-6,
        volts: 50,
        tol: 10,
        use: 0.5,
        footprint: 'Capacitor_THT:C_Disc_D5.0mm_W2.5mm_P5.00mm',
      },
      {
        kind: 'Aluminium electrolytic',
        pkg: 'Radial 10 mm, 5 mm pitch',
        max: 2200e-6,
        volts: 25,
        tol: 20,
        use: 0.8,
        polar: true,
        footprint: 'Capacitor_THT:CP_Radial_D10.0mm_P5.00mm',
      },
    ],
  }
  // Diode types with their standard ratings. IS and N are commonly published SPICE values
  // for the type, not a manufacturer guarantee. RS is an example parameter, not a fitted manufacturer model.
  const diodes = {
    '1N4148': {
      text: 'Small signal switching diode',
      is: 2.52e-9,
      n: 1.752,
      rs: 0.568,
      vrrm: 100,
      amps: 0.15,
      pkg: 'DO-35',
      footprint: 'Diode_THT:D_DO-35_SOD27_P7.62mm_Horizontal',
    },
    '1N4007': {
      text: 'General purpose rectifier',
      is: 7.02767e-9,
      n: 1.80803,
      rs: 0.034,
      vrrm: 1000,
      amps: 1,
      pkg: 'DO-41',
      footprint: 'Diode_THT:D_DO-41_SOD81_P10.16mm_Horizontal',
      leaded: 'Diode_THT:D_DO-41_SOD81_P7.62mm_Horizontal',
    },
    '1N5819': {
      text: 'Schottky rectifier',
      is: 3.17e-5,
      n: 1.373,
      rs: 0.051,
      vrrm: 40,
      amps: 1,
      pkg: 'DO-41',
      footprint: 'Diode_THT:D_DO-41_SOD81_P10.16mm_Horizontal',
      leaded: 'Diode_THT:D_DO-41_SOD81_P7.62mm_Horizontal',
    },
  }
  const header = 'Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical'
  const e24 = [
    10, 11, 12, 13, 15, 16, 18, 20, 22, 24, 27, 30, 33, 36, 39, 43, 47, 51, 56, 62, 68, 75, 82, 91,
  ]
  const e12 = e24.filter((_, i) => i % 2 === 0)
  // Nearest preferred value and how far the requested value is from it, in percent.
  function preferred(value, series) {
    const decade = 10 ** Math.floor(Math.log10(value) - 1)
    let best = series[0] * decade
    for (const k of [decade, decade * 10])
      for (const s of series) if (Math.abs(s * k - value) < Math.abs(best - value)) best = s * k
    best = Number(best.toPrecision(3))
    return { value: best, offPercent: Number((((value - best) / best) * 100).toPrecision(3)) }
  }
  // Plain ASCII so the text survives spreadsheets and layout tools: 100 uF, 1 kOhm.
  function eng(v, unit) {
    if (!v) return '0 ' + unit
    const i = Math.max(-4, Math.min(3, Math.floor(Math.log10(Math.abs(v)) / 3)))
    return (
      Number((v / 10 ** (3 * i)).toPrecision(4)) +
      ' ' +
      ['p', 'n', 'u', 'm', '', 'k', 'M', 'G'][i + 4] +
      unit
    )
  }
  // Schematic value in the compact form layout tools expect: 1k, 100u, 3m.
  const short = (v) => eng(v, '').replace(' ', '')
  // Annotations live in the netlist comment, so the solver ignores them: R1 a b 10k // pkg=1206
  function notes(net) {
    const out = {}
    for (const raw of net.split('\n')) {
      const [code, ...comment] = raw.split('//'),
        name = code.trim().split(/\s+/)[0]
      if (!name) continue
      out[name] = {}
      for (const m of comment.join('//').matchAll(/\b(part|pkg)=([\w.-]{1,24})/g))
        out[name][m[1]] = m[2]
    }
    return out
  }
  // Electrical stress on each branch over a solved run: voltage across it and current through it.
  function stress(result) {
    const out = {}
    if (!result?.rows?.length) return out
    const { rows, parts, nodes } = result
    for (const p of parts) {
      const at = (r, n) => (n < 0 ? 0 : r['v_' + nodes[n]])
      let vMax = -Infinity,
        vMin = Infinity,
        iPeak = 0,
        energy = 0,
        charge = 0,
        span = 0
      for (let k = 0; k < rows.length; k++) {
        const r = rows[k],
          v = at(r, p.a) - at(r, p.b),
          i = r['i_' + p.name]
        if (!Number.isFinite(v) || !Number.isFinite(i)) continue
        vMax = Math.max(vMax, v)
        vMin = Math.min(vMin, v)
        iPeak = Math.max(iPeak, Math.abs(i))
        const dt = k ? r.t - rows[k - 1].t : 0
        energy += Math.abs(v * i) * dt
        charge += Math.max(0, i) * dt
        span += dt
      }
      if (vMax === -Infinity) continue
      out[p.name] = {
        vMax,
        vMin,
        vPeak: Math.max(Math.abs(vMax), Math.abs(vMin)),
        iPeak,
        // One sample (a DC solution) has no duration, so the instantaneous value stands in.
        watts: span ? energy / span : Math.abs(vMax * iPeak),
        forwardAmps: span ? charge / span : Math.max(0, rows[0]['i_' + p.name]),
      }
    }
    return out
  }
  // Parsed values carry rounding, so 100n must still fit a 100 nF ceiling.
  const holds = (c, v) => v <= c.max * (1 + 1e-9)
  function choose(p, note, s, mount) {
    const rs = mount === 'tht' ? leaded.resistors : resistors,
      cs = mount === 'tht' ? leaded.capacitors : capacitors
    const issues = [],
      base = {
        ref: p.name,
        type: p.type,
        value: p.v,
        tolerance: '',
        rating: '',
        package: '',
        footprint: '',
      }
    const done = (extra) => ({ ...base, ...extra, issues })
    if (p.type === 'R') {
      const pref = preferred(p.v, e24)
      if (Math.abs(pref.offPercent) > 1)
        issues.push('Not a standard E24 value. Nearest is ' + eng(pref.value, 'Ohm') + '.')
      const carries = (r) => !s || (s.watts * 2 <= r.watts && s.vPeak <= r.volts),
        smallest = rs.find(carries)
      const pinned = rs.find((r) => r.pkg === note.pkg)
      let fit = pinned ? (carries(pinned) ? pinned : null) : smallest
      if (note.pkg && !rs.some((r) => r.pkg === note.pkg))
        issues.push(
          'Unknown package ' + note.pkg + '. Use ' + rs.map((r) => r.pkg).join(', ') + '.'
        )
      if (!fit && s) {
        issues.push(
          'Dissipates ' +
            eng(s.watts, 'W') +
            ' average with ' +
            eng(s.vPeak, 'V') +
            ' peak. ' +
            (pinned && smallest
              ? 'Package ' + note.pkg + ' is too small. ' + smallest.pkg + ' fits.'
              : 'No ' +
                (mount === 'tht' ? 'leaded' : 'chip') +
                ' resistor in the library carries this with 50 percent derating.' +
                ' Choose a power resistor, or treat this value as a winding or wiring resistance.')
        )
        return done({
          text: pinned ? 'Thick film chip resistor' : 'Resistor, select a power part',
          symbol: 'Device:R',
          status: 'over',
          ...(pinned && {
            package: pinned.pkg,
            footprint: pinned.footprint,
            tolerance: '1%',
            rating: pinned.watts + ' W, ' + pinned.volts + ' V',
          }),
          short: short(p.v),
          text2: eng(p.v, 'Ohm'),
        })
      }
      fit ||= rs[Math.min(1, rs.length - 1)]
      if (!s) issues.push('Not stress checked. Run the circuit first.')
      return done({
        text: rs[0].text || 'Thick film chip resistor',
        symbol: 'Device:R',
        text2: eng(p.v, 'Ohm'),
        short: short(p.v),
        package: fit.pkg,
        footprint: fit.footprint,
        tolerance: (fit.tol || 1) + '%',
        rating: fit.watts + ' W, ' + fit.volts + ' V',
      })
    }
    if (p.type === 'C') {
      const pref = preferred(p.v, e12)
      if (Math.abs(pref.offPercent) > 1)
        issues.push('Not a standard E12 value. Nearest is ' + eng(pref.value, 'F') + '.')
      const fit = cs.find((c) => holds(c, p.v) && (!s || s.vPeak <= c.volts * c.use))
      if (!fit) {
        issues.push(
          s && cs.some((c) => holds(c, p.v))
            ? 'Sees ' +
                eng(s.vPeak, 'V') +
                ' peak. No library capacitor of this value carries that with derating.'
            : 'Larger than any capacitor in the library.'
        )
        return done({
          text: 'Capacitor, select a part',
          symbol: 'Device:C',
          status: 'over',
          text2: eng(p.v, 'F'),
          short: short(p.v),
        })
      }
      if (fit.polar && s && s.vMin < -0.5)
        issues.push(
          'Voltage reverses to ' +
            eng(s.vMin, 'V') +
            ' across a polarized capacitor. Positive is the first node.'
        )
      if (!s) issues.push('Not stress checked. Run the circuit first.')
      return done({
        text: fit.kind + ' capacitor',
        symbol: fit.polar ? 'Device:C_Polarized' : 'Device:C',
        text2: eng(p.v, 'F'),
        short: short(p.v),
        package: fit.pkg,
        footprint: fit.footprint,
        tolerance: fit.tol + '%',
        rating: fit.volts + ' V, used to ' + fit.use * 100 + '%',
        status: issues.some((t) => t.startsWith('Voltage reverses')) ? 'over' : undefined,
      })
    }
    if (p.type === 'L') {
      issues.push(
        s
          ? 'Choose an inductor with saturation current above ' +
              eng(s.iPeak * 1.3, 'A') +
              ' (peak ' +
              eng(s.iPeak, 'A') +
              ' plus 30 percent).'
          : 'Choose an inductor by saturation current. Run the circuit first to see the peak.'
      )
      return done({
        text: 'Inductor, select by saturation current',
        symbol: 'Device:L',
        text2: eng(p.v, 'H'),
        short: short(p.v),
        status: 'select',
      })
    }
    if (p.type === 'D') {
      const name =
          note.part ||
          Object.keys(diodes).find(
            (k) => Math.abs(diodes[k].is / p.v - 1) < 0.01 && Math.abs(diodes[k].n / p.n - 1) < 0.01
          ),
        d = diodes[name]
      if (!d) {
        issues.push(
          (note.part
            ? 'Unknown part ' + note.part + '. '
            : 'Model values match no library diode. ') +
            'Library: ' +
            Object.keys(diodes).join(', ') +
            '.'
        )
        return done({
          text: 'Diode, select a part',
          symbol: 'Device:D',
          text2: 'IS ' + p.v.toExponential(2) + ' A, N ' + p.n,
          status: 'select',
        })
      }
      if (Math.abs(d.is / p.v - 1) > 0.01 || Math.abs(d.n / p.n - 1) > 0.01)
        issues.push(
          'Simulated with IS=' +
            p.v +
            ' N=' +
            p.n +
            '. The usual model for ' +
            name +
            ' is IS=' +
            d.is +
            ' N=' +
            d.n +
            '.'
        )
      let status
      if (s) {
        if (-s.vMin > d.vrrm * 0.8) {
          issues.push(
            'Reverse voltage ' +
              eng(-s.vMin, 'V') +
              ' exceeds 80 percent of the ' +
              d.vrrm +
              ' V rating.'
          )
          status = 'over'
        }
        if (s.forwardAmps > d.amps) {
          issues.push(
            'Average forward current ' +
              eng(s.forwardAmps, 'A') +
              ' exceeds the ' +
              d.amps +
              ' A rating.'
          )
          status = 'over'
        }
      } else issues.push('Not stress checked. Run the circuit first.')
      return done({
        text: name + ' ' + d.text.toLowerCase(),
        symbol: 'Device:D',
        text2: name,
        package: d.pkg,
        footprint: (mount === 'tht' && d.leaded) || d.footprint,
        rating: d.vrrm + ' V reverse, ' + d.amps + ' A average',
        status,
      })
    }
    if (p.type === 'M')
      return done({
        text: 'DC motor, off board. Two pin header',
        symbol: 'Motor:Motor_DC',
        text2: p.v + ' N/A',
        package: 'Header 1x02',
        footprint: header,
        rating: s ? 'Peak ' + eng(s.iPeak, 'A') : '',
      })
    const source =
      p.mode === 'SIN'
        ? 'sine ' + eng(p.v, p.type === 'V' ? 'V' : 'A') + ' at ' + eng(p.hz, 'Hz')
        : p.mode === 'DRIVE'
          ? 'driver up to ' + eng(p.v, 'V')
          : eng(p.v, p.type === 'V' ? 'V' : 'A')
    if (s && s.iPeak > 3)
      issues.push(
        'Carries ' + eng(s.iPeak, 'A') + ' peak. A 2.54 mm header pin is commonly rated near 3 A.'
      )
    return done({
      text: (p.type === 'V' ? 'Voltage' : 'Current') + ' source, off board. Two pin header',
      symbol: 'Connector_Generic:Conn_01x02',
      text2: source,
      package: 'Header 1x02',
      footprint: header,
      rating: s ? 'Peak ' + eng(s.iPeak, 'A') : '',
      status: issues.length ? 'over' : undefined,
    })
  }
  // cfg: { net }. result: an optional Circuit.run result for the same netlist.
  // mount 'tht' picks from the through-hole classes the hardware editor's board uses.
  const pinOrder = (type, a, b) => (type === 'D' ? [b, a] : [a, b])
  function plan(cfg, result, { mount = 'smd' } = {}) {
    const { parts, nodes } = Solver.parse(cfg.net),
      note = notes(cfg.net),
      load = stress(result)
    const net = (n) => (n < 0 ? 'GND' : nodes[n])
    const rows = parts.map((p) => {
      const s = load[p.name],
        row = choose(p, note[p.name] || {}, s, mount)
      // KiCad pin 1 of a diode is the cathode. Every other part puts the first node on pin 1.
      row.pins = pinOrder(p.type, net(p.a), net(p.b))
      row.nodes = [net(p.a), net(p.b)]
      row.stress = s
        ? {
            peakV: Number(s.vPeak.toPrecision(5)),
            peakA: Number(s.iPeak.toPrecision(5)),
            // An ideal capacitor or inductor stores energy and dissipates none.
            averageW: 'CL'.includes(p.type) ? null : Number(s.watts.toPrecision(5)),
          }
        : null
      row.status ||= row.issues.some((t) => t.startsWith('Not stress checked')) ? 'unchecked' : 'ok'
      return row
    })
    return {
      checked: !!result,
      parts: rows,
      nets: ['GND', ...nodes],
      issues: rows.flatMap((r) => r.issues.map((text) => ({ ref: r.ref, status: r.status, text }))),
    }
  }
  // Component tolerance study. Every toleranced part is moved to both ends of its band.
  // Up to six parts all corners are run; beyond that each part is moved alone and the
  // result says so, because one-at-a-time changes can miss the worst combination.
  function tolerance(cfg, probe, dc = false) {
    const base = plan(cfg),
      lines = cfg.net.split('\n'),
      { parts } = Solver.parse(cfg.net)
    const vary = parts
      .map((p) => {
        const row = base.parts.find((r) => r.ref === p.name),
          tol = p.type === 'L' ? 20 : parseFloat(row.tolerance)
        return 'RCL'.includes(p.type) && tol > 0 ? { p, tol: tol / 100 } : null
      })
      .filter(Boolean)
    if (!vary.length) throw Error('No resistor, capacitor or inductor to vary.')
    const solve = (signs) => {
      const text = lines.slice()
      vary.forEach(({ p, tol }, i) => {
        const [code, ...comment] = text[p.line].split('//'),
          t = code.trim().split(/\s+/)
        t[3] = String(p.v * (1 + signs[i] * tol))
        text[p.line] = [t.join(' '), ...comment].join(' //')
      })
      const rows = Solver.run({ ...cfg, net: text.join('\n') }, dc).rows
      if (!(probe in rows[0])) throw Error('Unknown signal ' + probe + '.')
      let lo = Infinity,
        hi = -Infinity
      for (const r of rows) {
        lo = Math.min(lo, r[probe])
        hi = Math.max(hi, r[probe])
      }
      return { final: rows.at(-1)[probe], min: lo, max: hi }
    }
    const full = vary.length <= 6,
      cases = []
    if (full)
      for (let k = 0; k < 1 << vary.length; k++)
        cases.push(vary.map((_, i) => ((k >> i) & 1 ? 1 : -1)))
    else
      for (let i = 0; i < vary.length; i++)
        for (const s of [-1, 1]) cases.push(vary.map((_, j) => (j === i ? s : 0)))
    const nominal = solve(vary.map(() => 0)),
      span = {}
    for (const key of ['final', 'min', 'max']) span[key] = [nominal[key], nominal[key]]
    for (const signs of cases) {
      const r = solve(signs)
      for (const key in span)
        span[key] = [Math.min(span[key][0], r[key]), Math.max(span[key][1], r[key])]
    }
    return {
      probe,
      method: full ? 'all corners' : 'one part at a time',
      runs: cases.length + 1,
      varied: vary.map(({ p, tol }) => ({ ref: p.name, percent: tol * 100 })),
      nominal,
      span,
    }
  }
  const cell = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  function bom(p) {
    const lines = [
      [
        'Reference',
        'Value',
        'Description',
        'Package',
        'Tolerance',
        'Rating',
        'KiCad symbol',
        'KiCad footprint',
        'Node 1',
        'Node 2',
        'Peak V',
        'Peak A',
        'Average W',
        'Status',
        'Notes',
      ],
      ...p.parts.map((r) => [
        r.ref,
        r.text2,
        r.text,
        r.package,
        r.tolerance,
        r.rating,
        r.symbol,
        r.footprint,
        r.nodes[0],
        r.nodes[1],
        r.stress?.peakV ?? '',
        r.stress?.peakA ?? '',
        r.stress?.averageW ?? '',
        r.status,
        r.issues.join(' '),
      ]),
    ]
    return lines.map((l) => l.map(cell).join(',')).join('\n') + '\n'
  }
  const q = (s) => '"' + String(s).replace(/[\\"]/g, '\\$&') + '"'
  // KiCad netlist, the s-expression format Pcbnew imports with File, Import, Netlist.
  function kicad(p, meta = {}) {
    const out = [
      '(export (version "E")',
      '  (design',
      '    (source ' + q(meta.source || 'FlightTrace Bench') + ')',
      '    (date ' + q(meta.date || '') + ')',
      '    (tool "SWORT FlightTrace"))',
      '  (components',
    ]
    for (const r of p.parts) {
      const [lib, part] = r.symbol.split(':')
      out.push(
        '    (comp (ref ' + q(r.ref) + ')',
        '      (value ' + q(r.short || r.text2) + ')',
        ...(r.footprint ? ['      (footprint ' + q(r.footprint) + ')'] : []),
        '      (description ' + q(r.text) + ')',
        '      (fields',
        '        (field (name "Rating") ' + q(r.rating) + ')',
        '        (field (name "Tolerance") ' + q(r.tolerance) + ')',
        '        (field (name "Status") ' + q(r.status) + '))',
        '      (libsource (lib ' +
          q(lib) +
          ') (part ' +
          q(part) +
          ') (description ' +
          q(r.text) +
          ')))'
      )
    }
    out.push('  )', '  (nets')
    p.nets.forEach((name, i) => {
      const pins = p.parts.flatMap((r) =>
        r.pins.map((n, k) => (n === name ? [r.ref, k + 1] : null)).filter(Boolean)
      )
      if (!pins.length) return
      out.push(
        '    (net (code ' + q(i + 1) + ') (name ' + q(name) + ')',
        ...pins.map(
          ([ref, pin], k) =>
            '      (node (ref ' +
            q(ref) +
            ') (pin ' +
            q(pin) +
            ') (pintype "passive"))' +
            (k === pins.length - 1 ? ')' : '')
        )
      )
    })
    out.push('  ))', '')
    return out.join('\n')
  }
  // Ready-made netlist lines for the diode types, with the annotation that selects the part.
  const lines = Object.fromEntries(
    Object.entries(diodes).map(([k, d]) => [
      k,
      'IS=' + d.is + ' N=' + d.n + ' RS=' + d.rs + ' // part=' + k,
    ])
  )
  return {
    plan,
    bom,
    kicad,
    stress,
    preferred,
    tolerance,
    eng,
    pinOrder,
    library: { resistors, capacitors, leaded, diodes, lines },
  }
})()
if (typeof module !== 'undefined') module.exports = Ecad
