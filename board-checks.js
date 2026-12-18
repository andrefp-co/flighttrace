'use strict'
// Independent review of FlightTrace's round pads and orthogonal, round-ended
// tracks. All distance calculations are in mm in the board's lower-left frame.
const BoardChecks = (() => {
  const H = typeof module === 'undefined' ? Hardware : require('./hardware')
  const grid = H.grid,
    width = H.W * grid,
    height = H.H * grid
  const limits = {
    copper: ['Copper gap', 0.2],
    edge: ['Copper to edge', 0.3],
    hole: ['Hole gap', 0.25],
    ring: ['Annular ring', 0.15],
    line: ['Track width', 0.2],
    mask: ['Mask web', 0.1],
  }
  const defaults = Object.fromEntries(Object.entries(limits).map(([k, x]) => [k, x[1]]))
  function erc(sheet) {
    const issues = [],
      nets = new Map(),
      rails = new Map()
    for (const d of sheet.parts) {
      const voltage = d.ref.startsWith('V')
      for (const k of ['a', 'b']) {
        const n = d[k],
          pin = (k === 'a') !== d.ref.startsWith('D') ? 1 : 2
        if (!n) {
          issues.push([d.ref, 'Pin ' + pin + ' is open'])
          continue
        }
        if (!nets.has(n)) nets.set(n, [])
        nets.get(n).push(d.ref)
      }
      if (d.a && d.a === d.b) issues.push([d.ref, 'Both terminals on ' + d.a])
      if (voltage) {
        if (d.b !== '0') issues.push([d.ref, 'Source return must be 0'])
        if (d.a && rails.has(d.a))
          issues.push([d.ref, 'Rail ' + d.a + ' is also driven by ' + rails.get(d.a)])
        if (d.a) rails.set(d.a, d.ref)
      }
    }
    if (!rails.size) issues.push(['', 'Add a voltage source'])
    for (const [net, refs] of nets)
      if (new Set(refs).size === 1) issues.push([refs[0], 'Net ' + net + ' has one component'])
    const seen = new Set(['0'])
    for (let pass = 0; pass < sheet.parts.length; pass++)
      for (const d of sheet.parts)
        if (d.a && d.b && (seen.has(d.a) || seen.has(d.b))) {
          seen.add(d.a)
          seen.add(d.b)
        }
    for (const d of sheet.parts)
      if (d.a && d.b && !seen.has(d.a)) issues.push([d.ref, 'No connection path to return'])
    return issues
  }
  function shape(a, b, r, net, layer, ref) {
    return {
      x: [Math.min(a[0], b[0]) * grid, Math.max(a[0], b[0]) * grid],
      y: [Math.min(a[1], b[1]) * grid, Math.max(a[1], b[1]) * grid],
      r,
      net,
      layer,
      ref,
    }
  }
  function geometry(board) {
    const pads = board.devices.flatMap((d) =>
      d.pads.map((p, i) => shape(p, p, 0.9, p[2], 'Both', d.ref + '.' + d.pin[i]))
    )
    const tracks = []
    for (const t of board.tracks) {
      let a = t.path[0]
      for (let i = 1; i < t.path.length; i++) {
        const b = t.path[i],
          c = t.path[i + 1]
        if (a[0] !== b[0] && a[1] !== b[1]) throw Error('Review requires orthogonal traces')
        if (c && (a[0] === c[0] || a[1] === c[1])) continue
        tracks.push(shape(a, b, 0.16, t.net, t.layer, t.net + ' ' + t.layer))
        a = b
      }
    }
    return { pads, tracks }
  }
  function closest(a, b) {
    const from = [],
      to = []
    for (const k of ['x', 'y']) {
      const u = a[k],
        v = b[k]
      if (u[1] < v[0]) {
        from.push(u[1])
        to.push(v[0])
      } else if (v[1] < u[0]) {
        from.push(u[0])
        to.push(v[1])
      } else {
        const x = Math.max(u[0], v[0])
        from.push(x)
        to.push(x)
      }
    }
    return { points: [from, to], distance: Math.hypot(from[0] - to[0], from[1] - to[1]) }
  }
  function inspect(board, rules = defaults) {
    const { pads, tracks } = geometry(board),
      all = [...pads, ...tracks],
      measures = {},
      errors = [...board.errors]
    function record(key, value, pair, points) {
      if (!measures[key] || value < measures[key].value)
        measures[key] = {
          key,
          value,
          pair,
          points,
          min: rules[key],
          fail: value + 1e-9 < rules[key],
        }
    }
    // A plated pad bridges layers. Copper on opposite faces does not.
    const parent = all.map((_, i) => i)
    const root = (i) => {
      while (i !== parent[i]) i = parent[i]
      return i
    }
    all.forEach((a, i) => {
      const [x, y] = [a.x[0], a.y[0]]
      const pt = [x, y]
      if (a.layer === 'Both') record('ring', a.r - 0.5, a.ref, [pt, [x + a.r, y]])
      else record('line', 2 * a.r, a.ref, [pt, [a.x[1], a.y[1]]])
      for (const [u, v] of [
        [pt, [0, y]],
        [pt, [x, 0]],
        [
          [a.x[1], y],
          [width, y],
        ],
        [
          [x, a.y[1]],
          [x, height],
        ],
      ])
        record('edge', Math.hypot(u[0] - v[0], u[1] - v[1]) - a.r, a.ref, [u, v])
      for (let j = 0; j < i; j++) {
        const b = all[j]
        if (a.layer !== 'Both' && b.layer !== 'Both' && a.layer !== b.layer) continue
        const { distance, points } = closest(a, b)
        const gap = distance - a.r - b.r,
          pair = a.ref + ' / ' + b.ref
        if (a.net !== b.net) record('copper', gap, pair, points)
        else if (gap < 1e-9) parent[root(i)] = root(j)
        if (a.layer === 'Both' && b.layer === 'Both') {
          record('hole', distance - 1, pair, points)
          record('mask', distance - 1.94, pair, points)
        }
      }
    })
    const groups = new Map()
    all.forEach((a, i) => {
      if (!groups.has(a.net)) groups.set(a.net, new Set())
      groups.get(a.net).add(root(i))
    })
    for (const [name, set] of groups)
      if (set.size !== 1) errors.push(name + ' has ' + set.size + ' disconnected copper groups')
    for (const item of Object.values(measures))
      if (item.fail) errors.push(limits[item.key][0] + ' below minimum at ' + item.pair)
    return { measures, errors, nets: groups.size }
  }
  function spec(d) {
    return JSON.stringify([d.type, d.v, d.n, d.rs, d.label, d.pitch, d.packageName])
  }
  function valid(config) {
    if (
      !config ||
      !config.limits ||
      !Array.isArray(config.parts) ||
      config.parts.length > 24 ||
      JSON.stringify(config).length > 10000
    )
      throw Error('Invalid board review')
    for (const key of Object.keys(defaults)) {
      const n = config.limits[key]
      if (!Number.isFinite(n) || n < 0 || n > 10) throw Error('Rule must be 0 to 10 mm')
    }
    for (const x of config.parts)
      if (
        !x ||
        typeof x.fitted !== 'boolean' ||
        !['ref', 'spec', 'location', 'maker', 'mpn'].every(
          (k) => typeof x[k] === 'string' && x[k].length <= 300 && !/[\r\n]/.test(x[k])
        )
      )
        throw Error('Invalid assembly item')
  }
  function reconcile(board, prior) {
    if (prior) valid(prior)
    return {
      limits: { ...(prior?.limits || defaults) },
      parts: board.devices.map((d) => {
        const prev = prior?.parts.find((x) => x.ref === d.ref && x.spec === spec(d))
        const location = JSON.stringify([d.x, d.y, d.r, ...d.pins])
        return {
          ref: d.ref,
          spec: spec(d),
          location,
          maker: prev?.maker || '',
          mpn: prev?.mpn || '',
          fitted: !!prev?.fitted && prev.location === location,
        }
      }),
    }
  }
  function rows(board, config) {
    return board.devices.map((d, i) => ({
      ...config.parts[i],
      value: d.label,
      package: d.packageName,
      pitch: d.pitch * grid,
      x: (d.x + d.dx / 2) * grid,
      y: (d.y + d.dy / 2) * grid,
      angle: 90 * ((d.r + (d.type === 'D' ? 2 : 0)) % 4),
      pins: d.pins,
    }))
  }
  function groups(items) {
    const map = new Map()
    for (const d of items) {
      const key = JSON.stringify([d.spec, d.maker, d.mpn])
      if (!map.has(key)) map.set(key, { ...d, refs: [] })
      map.get(key).refs.push(d.ref)
    }
    return [...map.values()]
  }
  function csv(lines) {
    return lines
      .map((row) =>
        row
          .map((value) => {
            if (typeof value === 'number') return value
            const s = String(value)
            return '"' + (/^\s*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
          })
          .join(',')
      )
      .join('\r\n')
  }
  function outputs(board, config) {
    valid(config)
    const report = inspect(board, config.limits)
    if (report.errors.length) throw Error(report.errors.join('\n'))
    const items = rows(board, config)
    return {
      'purchasing.csv': csv([
        ['Quantity', 'References', 'Value', 'Package', 'Pitch_mm', 'Manufacturer', 'MPN', 'Review'],
        ...groups(items).map((d) => [
          d.refs.length,
          d.refs.join(' '),
          d.value,
          d.package,
          +d.pitch.toFixed(3),
          d.maker,
          d.mpn,
          d.maker && d.mpn ? 'Verify fit' : 'Unassigned',
        ]),
      ]),
      'placement.csv': csv([
        ['Ref', 'X_mm', 'Y_mm', 'Rotation_deg', 'Side', 'Pin1', 'Pin2', 'Fitted'],
        ...items.map((d) => [
          d.ref,
          +d.x.toFixed(4),
          +d.y.toFixed(4),
          d.angle,
          'Top',
          ...d.pins,
          d.fitted ? 'Yes' : 'No',
        ]),
      ]),
      'board-checks.json': JSON.stringify(
        {
          ...report,
          warnings: board.warnings,
          limits: config.limits,
          unassigned: items.filter((x) => !x.maker || !x.mpn).map((x) => x.ref),
        },
        null,
        2
      ),
      'assembly-notes.txt':
        'Engineering review only. Placement uses pad midpoint, mm from lower left, top view, CCW degrees from +X along pin 1 to 2. Verify footprint, part selection and machine origin. Rules use nominal geometry. No fabrication approval or supplier verification.',
    }
  }
  return {
    limits,
    defaults,
    erc,
    inspect,
    geometry,
    reconcile,
    rows,
    groups,
    outputs,
    valid,
    width,
    height,
  }
})()
if (typeof module !== 'undefined') module.exports = BoardChecks
