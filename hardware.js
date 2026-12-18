'use strict'
const Hardware = (() => {
  const C = typeof module === 'undefined' ? Circuit : require('./circuit')
  const A = typeof module === 'undefined' ? Assembly : require('./assembly')
  const E = typeof module === 'undefined' ? Ecad : require('./ecad')
  const grid = 0.635,
    W = 80,
    H = 60
  function solid(kind, x, y, h, bore = 0, radius = 0) {
    if (
      ![x, y, h, bore].every(Number.isFinite) ||
      Math.min(x, y, h) < 0.01 ||
      Math.max(x, y, h) > 10000 ||
      bore < 0 ||
      bore >= Math.min(x, y)
    )
      throw Error('Check dimensions and bore in mm')
    if (
      kind === 'Plate' &&
      (!Number.isFinite(radius) || radius < 0 || 2 * radius >= Math.min(x, y))
    )
      throw Error('Corner radius must be less than half the shorter side')
    const points = [],
      index = [],
      n = kind === 'Plate' ? (radius ? 128 : 96) : kind === 'Block' ? 4 : kind === 'Hex' ? 6 : 72
    function vertex(...v) {
      points.push(...v.map((t) => t / 1000))
      return points.length / 3 - 1
    }
    function ring(d, z, inner = false) {
      return Array.from({ length: n }, (_, i) => {
        const t = (i * Math.PI * 2) / n
        if (kind === 'Plate') {
          // Same ray for each wall and bore point. Include the tangencies explicitly.
          const count = n / 4,
            q = Math.floor(i / count),
            u = i % count
          const a = x / 2,
            b = y / 2,
            r = radius
          const low = Math.atan2(b - r, a),
            high = Math.atan2(b, a - r)
          const k = q % 2 ? count - u : u
          const phi = !r
            ? k <= 12
              ? (low * k) / 12
              : low + ((Math.PI / 2 - low) * (k - 12)) / 12
            : k <= 12
              ? (low * k) / 12
              : k <= 20
                ? low + ((high - low) * (k - 12)) / 8
                : high + ((Math.PI / 2 - high) * (k - 20)) / 12
          const c = Math.cos(phi),
            s = Math.sin(phi)
          const proj = (a - r) * c + (b - r) * s,
            perp = (a - r) * s - (b - r) * c
          const distance = inner
            ? d / 2
            : !r
              ? Math.min(a / c, b / s)
              : k <= 12
                ? a / c
                : k >= 20
                  ? b / s
                  : proj + Math.sqrt(Math.max(0, r * r - perp * perp))
          return vertex(
            (q === 0 || q === 3 ? 1 : -1) * distance * c,
            (q < 2 ? 1 : -1) * distance * s,
            z
          )
        }
        return kind === 'Block'
          ? vertex(((i === 0 || i === 3 ? -1 : 1) * x) / 2, ((i < 2 ? -1 : 1) * y) / 2, z)
          : vertex((d * Math.cos(t)) / 2, (d * Math.sin(t)) / 2, z)
      })
    }
    function link(a, b) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        index.push(a[i], a[j], b[j], a[i], b[j], b[i])
      }
    }
    const low = ring(x, 0),
      high = ring(kind === 'Taper' ? y : x, h)
    link(low, high)
    if (bore && kind !== 'Block') {
      const top = ring(bore, h, true),
        bottom = ring(bore, 0, true)
      link(high, top)
      link(top, bottom)
      link(bottom, low)
    } else
      for (let i = 1; i < n - 1; i++)
        index.push(low[0], low[i + 1], low[i], high[0], high[i], high[i + 1])
    return { points, index }
  }
  const initial = {
    net: 'V1 in 0 5\nR1 in out 1k\nC1 out 0 1u\nR2 out 0 10k',
    pin: 8,
    on: 5,
    off: 5,
    layout: {},
  }
  function deckMatches(d, card) {
    return d.v === C.number(card.is) && d.n === card.n && d.rs === C.number(card.rs)
  }
  function compile(p) {
    const { on, off, pin } = p
    if (
      ![on, off, pin].every(Number.isInteger) ||
      pin < 2 ||
      pin > 12 ||
      Math.min(on, off) < 1 ||
      Math.max(on, off) > 1000
    )
      throw Error('D2 to D12, 1 to 1000 ms per phase')
    const { parts, nodes } = C.parse(p.net)
    const fixed = p.net.startsWith('* FT-DC\n')
    const rails = parts.filter((d) => d.type === 'V')
    if (
      parts.length > 24 ||
      !rails.length ||
      parts.some((d) => !'RLCDV'.includes(d.type) || d.mode !== 'fixed')
    )
      throw Error('Use up to 24 sources and R, L, C or D components in total.')
    const src = rails[0]
    if (fixed) {
      if (rails.some((d) => !/^V[1-9]\d?$/.test(d.name) || d.b !== -1 || !(d.v > 0 && d.v <= 48)))
        throw Error('DC rails require V1 to V99, return 0 and positive voltage up to 48 V.')
    } else if (rails.length !== 1 || src.name !== 'V1' || src.b !== -1 || ![3.3, 5].includes(src.v))
      throw Error('Use V1 in 0 5 or V1 in 0 3.3 for pulse mode. Use Schematic for DC rails.')
    const devices = parts.map((d, i) => {
      const pitch = d.type === 'V' ? 4 : d.type === 'C' ? 8 : 12
      const [x, y, r] = p.layout?.[d.name] ?? [
        parts.length <= 4
          ? [9, 34, 59, 34][i]
          : parts.length > 12
            ? 5 + 19 * (i % 4)
            : 9 + 24 * (i % 3),
        parts.length <= 4
          ? [30, 42, 30, 14][i]
          : parts.length > 12
            ? 53 - 9 * Math.floor(i / 4)
            : 51 - Math.floor(i / 3) * 14,
        parts.length <= 4 ? [3, 0, 3, 2][i] : 0,
      ]
      if (![x, y, r].every(Number.isInteger) || x < 0 || x > W || y < 0 || y > H || r < 0 || r > 3)
        throw Error('Invalid placement')
      const dx = [1, 0, -1, 0][r] * pitch,
        dy = [0, 1, 0, -1][r] * pitch
      const a = nodes[d.a] || '0',
        b = nodes[d.b] || '0'
      return {
        ...d,
        x,
        y,
        r,
        dx,
        dy,
        pitch,
        a,
        b,
        pads: [
          [x, y, a],
          [x + dx, y + dy, b],
        ],
        ref: d.type === 'V' ? 'J' + d.name.slice(1) : d.name,
        unit: { R: 'ohm', C: 'F', L: 'H', V: 'V', D: 'A Is' }[d.type],
      }
    })
    const duration = (on + off) / 1000,
      steps = 2 * (on + off) * Math.max(1, Math.ceil(400 / (on + off)))
    const net = p.net
      .split('\n')
      .map((s, i) => (!fixed && i === src.line ? 'V1 ' + nodes[src.a] + ' 0 DRIVE ' + src.v : s))
      .join('\n')
    const cfg = { ...C.presets.rc, net, duration, steps, code: 'command = t < ' + on / 1000 }
    // Backward Euler damps ringing, so solve on a step eight times finer than the display
    // and keep every eighth row. Against ngspice 42 this cut the worst error on the RLC
    // starter from 225 mV to 31 mV, and on the RC starter from 11.4 mV to 1.4 mV.
    const fine = 8,
      solved = C.run({ ...cfg, steps: steps * fine }),
      rows = solved.rows.filter((_, i) => (i + 1) % fine === 0)
    // Parts come from the shared library, checked against this pulse. A part outside its
    // rating is a warning: the board still routes, and the BOM and README carry the note.
    const plan = E.plan(cfg, solved, { mount: 'tht' })
    for (const d of devices) {
      d.part = plan.parts.find((r) => r.ref === d.name)
      // Pin 1 of a diode is the cathode, as in the KiCad standard diode. Other parts keep
      // the first node on pin 1. Pad positions do not move.
      d.pin = E.pinOrder(d.type, 1, 2)
      d.pins = E.pinOrder(d.type, d.a, d.b)
      d.label =
        d.type === 'D' && d.part.status !== 'select'
          ? d.part.text2
          : E.eng(d.v, d.unit).replace(' u', ' µ').replace('ohm', 'Ω')
      const vendor = p.net.split('\n')[d.line].match(/\/\/ vendor=(\w+)$/)?.[1]
      if (
        d.type === 'D' &&
        Object.hasOwn(C.vendorCards, vendor) &&
        deckMatches(d, C.vendorCards[vendor])
      ) {
        d.label = vendor
        d.part.text = vendor + ' simulation model, verify package separately'
        d.part.issues = ['Generic THT envelope. Select and verify a physical footprint separately.']
      }
      d.packageName = d.part.package || 'THT'
    }
    const warnings = plan.issues
      .filter((i) => i.status === 'over' || i.status === 'select')
      .map((i) => {
        const part = devices.find((d) => d.name === i.ref)
        return (
          i.ref.replace(/^V/, 'J') +
          ': ' +
          (part?.type === 'D' && Object.hasOwn(C.vendorCards, part.label)
            ? 'Model only. Verify footprint and ratings.'
            : i.text)
        )
      })
    const rawDeck = C.spice({ ...cfg, net: p.net })
    const deck = fixed
      ? rawDeck
      : rawDeck.replace(
          /^V1 .+$/m,
          'V1 ' + nodes[src.a] + ' 0 PULSE(0 ' + src.v + ' 0 1n 1n ' + on + 'm ' + (on + off) + 'm)'
        )
    const sketch = fixed
      ? null
      : [
          '// External buffered logic source to J1 pin 1, common ground pin 2.',
          '// Verify interface voltage, load and protection before connecting.',
          'constexpr int drivePin = ' + pin + ';',
          'void setup() { pinMode(drivePin, OUTPUT); }',
          'void loop() {',
          '  digitalWrite(drivePin, HIGH);',
          '  delay(' + on + ');',
          '  digitalWrite(drivePin, LOW);',
          '  delay(' + off + ');',
          '}',
          '',
        ].join('\n')
    // 0.32 mm of 35 um outer copper carries about 1.05 A for a 10 C rise (IPC-2221).
    for (const d of devices)
      if (d.type !== 'V' && d.part.stress?.peakA > 1.05)
        warnings.push(
          d.ref +
            ': ' +
            d.part.stress.peakA +
            ' A peak is above about 1.05 A for a 0.32 mm trace (IPC-2221, 10 C rise, 35 um copper).'
        )
    const routed = route(devices, p.returnLayer)
    for (const d of devices.filter((d) => d.type === 'V')) {
      const drawn = d.part.stress?.peakA
      if (drawn > 3)
        routed.errors.push(
          d.ref +
            ' would carry ' +
            drawn +
            ' A peak, above the 3 A header rating. Add series resistance'
        )
    }
    return { fixed, devices, rows, deck, sketch, cfg, warnings, ...routed }
  }
  function route(devices, returnLayer) {
    const errors = [],
      tracks = [],
      pads = devices.flatMap((d) => d.pads)
    devices.forEach((d, i) => {
      const l = Math.min(d.x, d.x + d.dx) - 2,
        r = Math.max(d.x, d.x + d.dx) + 2,
        b = Math.min(d.y, d.y + d.dy) - 2,
        t = Math.max(d.y, d.y + d.dy) + 2
      if (l < 1 || b < 1 || r > W - 1 || t > H - 1) errors.push(d.ref + ' at edge')
      for (const e of devices.slice(0, i))
        if (
          l <= Math.max(e.x, e.x + e.dx) + 2 &&
          r >= Math.min(e.x, e.x + e.dx) - 2 &&
          b <= Math.max(e.y, e.y + e.dy) + 2 &&
          t >= Math.min(e.y, e.y + e.dy) - 2
        )
          errors.push(d.ref + ' overlaps ' + e.ref)
    })
    if (errors.length) return { errors, tracks, pads }
    for (const net of new Set(pads.map((a) => a[2]))) {
      const layer = returnLayer === 'B.Cu' && net === '0' ? 'B.Cu' : 'F.Cu'
      const group = pads.filter((a) => a[2] === net)
      if (group.length < 2) errors.push('Unconnected ' + net)
      const id = ([x, y]) => y * W + x,
        xy = (i) => [i % W, Math.floor(i / W)]
      const blocked = new Set()
      for (const [x, y, n] of pads)
        if (net !== n)
          for (let u = -2; u <= 2; u++)
            for (let v = -2; v <= 2; v++) if (u * u + v * v <= 4) blocked.add(id([x + u, y + v]))
      for (const t of tracks)
        if (t.layer === layer && t.net !== net) for (const a of t.path) blocked.add(id(a))
      for (let j = 1; j < group.length; j++) {
        const start = id(group[j - 1]),
          end = id(group[j]),
          q = [start],
          prev = new Map([[start, null]])
        for (let k = 0; k < q.length && !prev.has(end); k++)
          for (const step of [1, -1, W, -W]) {
            const v = q[k] + step,
              [x, y] = xy(v)
            if (x < 2 || x >= W - 1 || y < 2 || y >= H - 1 || blocked.has(v) || prev.has(v))
              continue
            prev.set(v, q[k])
            q.push(v)
          }
        if (!prev.has(end)) {
          errors.push('Unrouted ' + net)
          continue
        }
        const path = []
        for (let i = end; i !== null; i = prev.get(i)) path.push(xy(i))
        tracks.push({ net, path, layer })
      }
    }
    return { tracks, pads, errors }
  }
  // Embedded footprints retain the generated pad centers. KiCad Y points down.
  function kicad(devices, tracks, project) {
    const names = [...new Set(devices.flatMap((d) => [d.a, d.b]))]
    const net = (n) => names.indexOf(n) + 1
    const mm = (t) => Number((t * grid).toFixed(5))
    const pt = ([x, y]) => mm(x) + ' ' + mm(H - y)
    const lines = [
      '(kicad_pcb (version 20221018) (generator flighttrace)',
      '(general (thickness 1.6)) (paper "A4")',
      '(layers (0 "F.Cu" signal) (31 "B.Cu" signal) (36 "B.SilkS" user "b.silkscreen") (37 "F.SilkS" user "f.silkscreen") (38 "B.Mask" user) (39 "F.Mask" user) (44 "Edge.Cuts" user))',
      '(setup (pad_to_mask_clearance 0.07))',
      '(net 0 "")',
      ...names.map((n) => '(net ' + net(n) + ' "' + n + '")'),
      '(gr_rect (start 0 0) (end 50.8 38.1) (stroke (width 0.1) (type default)) (fill none) (layer "Edge.Cuts"))',
    ]
    for (const [i, d] of devices.entries()) {
      const name = 'SWORT_THT_' + d.pitch
      const key = project?.key(d)
      function footprint(library) {
        const angle = library ? 0 : d.r * 90
        const rows = [
          library
            ? '(footprint "' +
              key +
              '" (version 20221018) (generator flighttrace) (layer "F.Cu") (attr through_hole)'
            : '(footprint "' +
              (project ? 'SWORT:' + key : name) +
              '" (layer "F.Cu") ' +
              (project ? '(path "/' + project.id(i + 1) + '") ' : '') +
              '(at ' +
              pt(d.pads[0]) +
              ' ' +
              angle +
              ') (attr through_hole)',
          '(fp_text reference "' +
            (library ? 'REF**' : d.ref) +
            '" (at ' +
            mm(d.pitch / 2) +
            ' -1.8 ' +
            angle +
            ') (layer "F.SilkS") (effects (font (size 0.8 0.8) (thickness 0.12))))',
          '(fp_text value "' +
            (library ? key : d.label) +
            '" (at 0 2) (layer "F.Fab") hide (effects (font (size 1 1) (thickness 0.15))))',
        ]
        if (d.type === 'D') {
          const mark = mm(d.pitch - 3)
          rows.push(
            '(fp_line (start ' +
              mark +
              ' -1) (end ' +
              mark +
              ' 1) (stroke (width 0.24) (type default)) (layer "F.SilkS"))'
          )
        }
        for (const [idx, n] of [d.a, d.b].entries()) {
          const tag = library ? '' : ' (net ' + net(n) + ' "' + n + '")'
          const rotation = project ? ' ' + angle : ''
          rows.push(
            '(pad "' +
              d.pin[idx] +
              '" thru_hole circle (at ' +
              mm(d.pitch * idx) +
              ' 0' +
              rotation +
              ') (size 1.8 1.8) (drill 1) (layers "*.Cu" "*.Mask")' +
              tag +
              ')'
          )
        }
        return rows.concat(')')
      }
      lines.push(...footprint(false))
      if (project) project.libs['SWORT.pretty/' + key + '.kicad_mod'] = footprint(true).join('\n')
    }
    for (const t of tracks) {
      let a = t.path[0]
      for (let j = 1; j < t.path.length; j++) {
        const b = t.path[j],
          c = t.path[j + 1]
        if (c && (c[0] === a[0] || c[1] === a[1])) continue
        lines.push(
          '(segment (start ' +
            pt(a) +
            ') (end ' +
            pt(b) +
            ') (width 0.32) (layer "' +
            t.layer +
            '") (net ' +
            net(t.net) +
            '))'
        )
        a = b
      }
    }
    return lines.concat(')', '').join('\n')
  }
  function files(p, project) {
    const { devices, tracks, pads, errors, deck, sketch, warnings } = compile(p)
    if (errors.length) throw Error(errors.join(', '))
    const pt = ([x, y]) => 'X' + Math.round(x * grid * 1e6) + 'Y' + Math.round(y * grid * 1e6)
    const layer = (diam, body) =>
      [
        'G04 FlightTrace engineering preview*',
        '%FSLAX46Y46*%',
        '%MOMM*%',
        ...diam.map((d, i) => '%ADD' + (10 + i) + 'C,' + d + '*%'),
        'G01*',
        'D10*',
        ...body,
        'M02*',
        '',
      ].join('\n')
    const line = (path) => path.map((v, i) => pt(v) + (i ? 'D01*' : 'D02*'))
    const flashes = pads.map((p) => pt(p) + 'D03*')
    const drill = [
      'M48',
      'METRIC',
      'T01C1.000',
      'G90',
      '%',
      'T01',
      ...pads.map(([x, y]) => 'X' + (x * grid).toFixed(3) + 'Y' + (y * grid).toFixed(3)),
      'M30',
      '',
    ].join('\n')
    const cell = (v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v)
    // Pin1 and Pin2 follow the pad numbers on the board. X1,Y1 locate pin 1. Rotation points from pin 1 to pin 2.
    const bom = [
      'Ref,Value,Unit,Pitch_mm,Pin1,Pin2,X1_mm,Y1_mm,Rotation_deg,Description,Package,Tolerance,Rating,Peak_V,Peak_A,Average_W,Status,Notes',
      ...devices.map((d) =>
        [
          d.ref,
          // A library diode is named by its type. Model values stay in the netlist.
          d.type === 'D' && d.part.status !== 'select' ? d.part.text2 : d.v,
          d.type === 'D' && d.part.status !== 'select' ? '' : d.unit,
          (d.pitch * grid).toFixed(2),
          ...d.pins,
          (d.pads[d.pin.indexOf(1)][0] * grid).toFixed(3),
          (d.pads[d.pin.indexOf(1)][1] * grid).toFixed(3),
          90 * ((d.r + (d.type === 'D' ? 2 : 0)) % 4),
          d.part.text,
          d.part.package,
          d.part.tolerance,
          d.part.rating,
          d.part.stress?.peakV ?? '',
          d.part.stress?.peakA ?? '',
          d.part.stress?.averageW ?? '',
          d.part.status,
          d.part.issues.join(' '),
        ]
          .map(cell)
          .join(',')
      ),
    ].join('\n')
    return {
      'board.kicad_pcb': kicad(devices, tracks, project),
      'board-F_Cu.gbr': layer(
        [1.8, 0.32],
        [
          ...flashes,
          'D11*',
          ...tracks.filter((t) => t.layer === 'F.Cu').flatMap((t) => line(t.path)),
        ]
      ),
      'board-B_Cu.gbr': layer(
        [1.8, 0.32],
        [
          ...flashes,
          'D11*',
          ...tracks.filter((t) => t.layer === 'B.Cu').flatMap((t) => line(t.path)),
        ]
      ),
      ...(devices.some((d) => d.type === 'D')
        ? {
            'board-F_SilkS.gbr': layer(
              [0.24],
              devices
                .filter((d) => d.type === 'D')
                .flatMap((d) => {
                  const u = d.dx / d.pitch,
                    v = d.dy / d.pitch
                  return line(
                    [-1, 1].map((side) => [
                      d.x + d.dx - 3 * u - (side * v) / grid,
                      d.y + d.dy - 3 * v + (side * u) / grid,
                    ])
                  )
                })
            ),
          }
        : {}),
      'board-F_Mask.gbr': layer([1.94], flashes),
      'board-B_Mask.gbr': layer([1.94], flashes),
      'board-Edge_Cuts.gbr': layer(
        [0.1],
        line([
          [0, 0],
          [W, 0],
          [W, H],
          [0, H],
          [0, 0],
        ])
      ),
      'board-PTH.drl': drill,
      'bom.csv': bom,
      ...(sketch ? { 'drive/drive.ino': sketch, 'pulse.cir': deck } : { 'rails.cir': deck }),
      'project.json': JSON.stringify(p, null, 2),
      'README.txt':
        'Prototype only. Verify all layers, component envelopes, polarity, power, clearances and drill fits independently. Board 50.8 x 38.1 mm, 1.6 mm substrate. All holes plated. In pulse mode J1 is a buffered input. In DC mode each J connector represents an external rail with common return on pin 2. Diode pin 1 is the cathode, as in the KiCad standard diode, and the netlist line names the anode first. Silk marks diode cathodes only. Recheck polarity on older projects. BOM parts are generic classes with usual ratings, checked against one simulated interval only. They are not purchasing codes.' +
        (warnings.length
          ? ' Rating warnings: ' + warnings.join(' ')
          : ' No rating warnings for this interval.'),
    }
  }
  // ZIP STORE, UTF-8, deterministic timestamp.
  function zip(entries) {
    const out = [],
      directory = [],
      enc = new TextEncoder()
    const le = (n, k = 2) => Array.from({ length: k }, (_, i) => (n >>> (i * 8)) & 255)
    for (const [name, text] of Object.entries(entries)) {
      const data = enc.encode(text),
        key = enc.encode(name),
        offset = out.length
      let crc = -1
      for (const b of data) {
        crc ^= b
        for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
      }
      const header = [
        20,
        0,
        0,
        8,
        0,
        0,
        0,
        0,
        33,
        0,
        ...le(~crc, 4),
        ...le(data.length, 4),
        ...le(data.length, 4),
        ...le(key.length),
        0,
        0,
      ]
      out.push(80, 75, 3, 4, ...header, ...key)
      for (const b of data) out.push(b)
      directory.push(80, 75, 1, 2, 20, 0, ...header, ...Array(10).fill(0), ...le(offset, 4), ...key)
    }
    const n = Object.keys(entries).length
    return Uint8Array.from([
      ...out,
      ...directory,
      80,
      75,
      5,
      6,
      0,
      0,
      0,
      0,
      ...le(n),
      ...le(n),
      ...le(directory.length, 4),
      ...le(out.length, 4),
      0,
      0,
    ])
  }
  function models(board) {
    function part(name, kind, x, y, h, u, v, z, r = 0) {
      return {
        ...A.make(7),
        name,
        role: 3,
        shape: solid(kind, x, y, h),
        rot: [0, 0, r],
        pos: [((u - 40) * grid) / 1000, ((v - 30) * grid) / 1000, z / 1000],
      }
    }
    return [
      part('PCB • 50.8 × 38.1', 'Block', 50.8, 38.1, 1.6, 40, 30, 0),
      ...board.devices.map((d) =>
        part(
          d.ref + ' • ' + d.label,
          'Block',
          d.pitch * grid - (d.type === 'V' ? -2.54 : 1.8),
          2.5,
          d.type === 'V' ? 5 : 2.5,
          d.x + d.dx / 2,
          d.y + d.dy / 2,
          1.6,
          d.r * 90
        )
      ),
      ...board.pads.map(([x, y, n], i) =>
        part('Pad ' + (i + 1) + ' • ' + n, 'Cylinder', 1.8, 1.8, 0.07, x, y, 1.6)
      ),
    ]
  }
  function preview(board) {
    const faces = A.build(models(board), Aero.defaults).faces
    const parts = []
    function addBox(w, h, x, y, z, depth = 0.035) {
      parts.push({
        ...A.make(7),
        shape: solid('Block', w, h, depth),
        pos: [((x - 40) * grid) / 1000, ((y - 30) * grid) / 1000, z / 1000],
      })
    }
    for (const { path, layer } of board.tracks) {
      let start = path[0]
      for (let i = 1; i < path.length; i++) {
        const [x, y] = path[i]
        if (
          i + 1 < path.length &&
          x - path[i - 1][0] === path[i + 1][0] - x &&
          y - path[i - 1][1] === path[i + 1][1] - y
        )
          continue
        addBox(
          Math.abs(x - start[0]) * grid + 0.32,
          Math.abs(y - start[1]) * grid + 0.32,
          (x + start[0]) / 2,
          (y + start[1]) / 2,
          layer === 'B.Cu' ? -0.036 : 1.602
        )
        start = path[i]
      }
    }
    for (const d of board.devices)
      for (const [x, y] of d.pads) {
        const pin = d.type === 'V'
        addBox(0.55, 0.55, x, y, -0.8, pin ? 12 : 3.6)
        if (!pin)
          addBox(
            d.dx ? 2 : 0.55,
            d.dy ? 2 : 0.55,
            x + (x === d.x ? 1 : -1) * Math.sign(d.dx),
            y + (y === d.y ? 1 : -1) * Math.sign(d.dy),
            2.45,
            0.55
          )
      }
    while (parts.length)
      for (const f of A.build(parts.splice(0, 48), Aero.defaults).faces) {
        f.id = board.devices.length + 1
        faces.push(f)
      }
    return faces
  }
  return { initial, compile, files, zip, models, solid, grid, W, H, preview }
})()
if (typeof module !== 'undefined') module.exports = Hardware
