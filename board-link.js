'use strict'
const BoardLink = (() => {
  const limit = 12 * 1024 * 1024
  function requireBoard(pass, msg = 'Invalid KiCad board') {
    if (!pass) throw Error(msg)
  }
  async function read(file) {
    const zip = /\.zip$/i.test(file.name)
    requireBoard(
      file.size <= (zip ? 64000000 : limit),
      'File too large. Open a PCB up to 12 MiB or a ZIP up to 64 MB.'
    )
    const bytes = new Uint8Array(await file.arrayBuffer()),
      decode = (b) => new TextDecoder('utf-8', { fatal: true }).decode(b)
    if (!zip) return parse(decode(bytes))
    const v = new DataView(bytes.buffer),
      u = (i) => v.getUint16(i, true),
      l = (i) => v.getUint32(i, true)
    let end = bytes.length - 22
    while (end >= 0 && end >= bytes.length - 65557 && l(end) !== 0x06054b50) end--
    requireBoard(end >= 0 && l(end) === 0x06054b50, 'Invalid ZIP directory')
    let p = l(end + 16),
      entry
    for (let i = 0; i < u(end + 10); i++) {
      requireBoard(l(p) === 0x02014b50, 'Invalid ZIP record')
      const name = decode(bytes.subarray(p + 46, p + 46 + u(p + 28)))
      if (/\.kicad_pcb$/i.test(name) && !/(^|\/)(__MACOSX|\._|~|_autosave-)/.test(name)) {
        requireBoard(!entry, 'Multiple boards found. Select one .kicad_pcb file instead.')
        entry = p
      }
      p += 46 + u(p + 28) + u(p + 30) + u(p + 32)
    }
    requireBoard(entry, 'No .kicad_pcb in this ZIP')
    const h = l(entry + 42),
      method = u(entry + 10),
      size = l(entry + 24)
    requireBoard(
      size <= limit && !(u(entry + 8) & 1) && [0, 8].includes(method) && l(h) === 0x04034b50,
      'Unsupported or oversized ZIP entry'
    )
    const off = h + 30 + u(h + 26) + u(h + 28),
      packed = bytes.subarray(off, off + l(entry + 20))
    let out = packed
    if (method === 8) {
      out = new Uint8Array(size)
      let n = 0
      for await (const chunk of new Blob([packed])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'))) {
        out.set(chunk, n)
        n += chunk.length
      }
      requireBoard(n === size)
    }
    let crc = -1
    for (const b of out) {
      crc ^= b
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
    requireBoard(out.length === size && ~crc >>> 0 === l(entry + 16), 'Damaged board entry')
    return parse(decode(out))
  }
  const all = (a, k) => a.filter((x) => Array.isArray(x) && x[0] === k),
    get = (a, k) => a.find((x) => Array.isArray(x) && x[0] === k) || []
  function number(x) {
    const n = Number(x)
    requireBoard(
      typeof x === 'string' && x.trim() && Number.isFinite(n) && Math.abs(n) < 100000,
      'Invalid board coordinate'
    )
    return n
  }
  function xy(a, k) {
    const v = get(a, k)
    return [number(v[1]), number(v[2])]
  }
  function tree(text) {
    requireBoard(text.length <= limit)
    let stack = [[]],
      count = 0
    for (const [t] of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"|[()]|[^\s()"]+|"/g)) {
      requireBoard(
        ++count < 1500000 && stack.length < 100 && t !== '"',
        'Malformed or overly complex board'
      )
      const top = stack.at(-1)
      if (t === '(') {
        const a = []
        top.push(a)
        stack.push(a)
      } else if (t === ')') {
        requireBoard(stack.length > 1)
        stack.pop()
      } else top.push(t[0] === '"' ? t.slice(1, -1).replace(/\\(["\\])/g, '$1') : t)
    }
    const b = stack[0][0]
    requireBoard(stack.length === 1 && stack[0].length === 1 && b?.[0] === 'kicad_pcb')
    return b
  }
  const area = (loop) =>
    loop.reduce((sum, [x, y], i) => {
      const p = loop[(i + 1) % loop.length]
      return sum + x * p[1] - y * p[0]
    }, 0) / 2
  function contains(loop, [x, y]) {
    let inside = false
    for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
      const [a, b] = loop[i],
        [u, v] = loop[j]
      if (b > y !== v > y && x < a + ((u - a) * (y - b)) / (v - b)) inside = !inside
    }
    return inside
  }
  // Join unordered KiCad segments by their endpoints. An open or branching
  // line set cannot define a board and must never become a rectangular proxy.
  function edgeCuts(b) {
    const loops = [],
      holes = [],
      lines = new Map()
    const fail = 'Use a single closed Edge.Cuts outline with separate internal cutouts.'
    const connect = (p, q) => {
      const key = p.join()
      if (!lines.has(key)) lines.set(key, { p, neighbors: [] })
      lines.get(key).neighbors.push(q.join())
    }
    for (const e of b) {
      if (!Array.isArray(e)) continue
      if (e[0] === 'footprint')
        requireBoard(
          !e.some((f) => Array.isArray(f) && get(f, 'layer')[1] === 'Edge.Cuts'),
          'Flatten footprint cuts to board Edge.Cuts before import.'
        )
      if (get(e, 'layer')[1] !== 'Edge.Cuts') continue
      if (e[0] === 'gr_circle') {
        const [x, y] = xy(e, 'center'),
          [a, c] = xy(e, 'end')
        const diameter = 2 * Math.hypot(x - a, y - c)
        requireBoard(diameter > 0, fail)
        holes.push({ x, y, diameter })
      } else if (e[0] === 'gr_poly') {
        const vertices = get(e, 'pts').slice(1)
        requireBoard(
          vertices.every((p) => p[0] === 'xy'),
          'Curved Edge.Cuts segments are unsupported.'
        )
        const points = vertices.map((p) => xy([p], 'xy'))
        if (points.length && points[0].join() === points.at(-1).join()) points.pop()
        loops.push(points)
      } else if (e[0] === 'gr_rect') {
        const [x, y] = xy(e, 'start'),
          [u, v] = xy(e, 'end')
        loops.push([
          [x, y],
          [u, y],
          [u, v],
          [x, v],
        ])
      } else if (e[0] === 'gr_line') {
        const p = xy(e, 'start'),
          q = xy(e, 'end')
        connect(p, q)
        connect(q, p)
      } else throw Error('Use straight lines, polygons, rectangles or round cutouts on Edge.Cuts.')
    }
    const seen = new Set()
    for (const start of lines.keys()) {
      if (seen.has(start)) continue
      const points = []
      let key = start,
        previous
      do {
        const { p, neighbors } = lines.get(key)
        requireBoard(!seen.has(key) && neighbors.length === 2, fail)
        seen.add(key)
        points.push(p)
        const next = neighbors[0] === previous ? neighbors[1] : neighbors[0]
        previous = key
        key = next
      } while (key !== start)
      loops.push(points)
    }
    requireBoard(
      loops.length > 0 &&
        loops.length + holes.length <= 512 &&
        loops.reduce((n, loop) => n + loop.length, holes.length * 48) <= 9500,
      fail
    )
    const allSegments = []
    const turn = ([a, b], [x, y], [u, v]) => (x - a) * (v - b) - (u - a) * (y - b)
    const cmp = ([a, b], [x, y]) => a - x || b - y
    for (const loop of loops) {
      requireBoard(loop.length >= 3 && Math.abs(area(loop)) > 1e-9, fail)
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i],
          d = loop[(i + 1) % loop.length],
          p = loop[(i + loop.length - 1) % loop.length]
        requireBoard(
          cmp(a, d) !== 0 &&
            (turn(p, a, d) !== 0 ||
              (p[0] - a[0]) * (d[0] - a[0]) + (p[1] - a[1]) * (d[1] - a[1]) < 0),
          fail
        )
        allSegments.push({
          a,
          d,
          lo: Math.min(a[0], d[0]),
          hi: Math.max(a[0], d[0]),
          top: Math.min(a[1], d[1]),
          bottom: Math.max(a[1], d[1]),
        })
      }
    }
    allSegments.sort((a, b) => a.lo - b.lo)
    for (const [i, s] of allSegments.entries()) {
      for (let j = i + 1; j < allSegments.length && allSegments[j].lo <= s.hi; j++) {
        const t = allSegments[j]
        if (t.top > s.bottom || t.bottom < s.top || t.a === s.d || t.d === s.a) continue
        requireBoard(
          turn(s.a, s.d, t.a) * turn(s.a, s.d, t.d) > 0 ||
            turn(t.a, t.d, s.a) * turn(t.a, t.d, s.d) > 0,
          fail
        )
      }
    }
    loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))
    const [outer, ...inner] = loops
    for (const cut of inner)
      requireBoard(
        contains(outer, cut[0]) && !inner.some((other) => other !== cut && contains(other, cut[0])),
        fail
      )
    for (const h of holes) {
      const p = [h.x, h.y]
      requireBoard(contains(outer, p) && !inner.some((loop) => contains(loop, p)), fail)
      for (const { a, d } of allSegments) {
        const dx = d[0] - a[0],
          dy = d[1] - a[1]
        const f = Math.max(
          0,
          Math.min(1, ((h.x - a[0]) * dx + (h.y - a[1]) * dy) / (dx * dx + dy * dy))
        )
        requireBoard(Math.hypot(h.x - a[0] - f * dx, h.y - a[1] - f * dy) > h.diameter / 2, fail)
      }
      requireBoard(
        !holes.some(
          (c) => h !== c && Math.hypot(h.x - c.x, h.y - c.y) <= (h.diameter + c.diameter) / 2
        ),
        fail
      )
    }
    const xs = outer.map((p) => p[0]),
      ys = outer.map((p) => p[1]),
      x = Math.min(...xs),
      y = Math.min(...ys)
    const w = Math.max(...xs) - x,
      h = Math.max(...ys) - y
    requireBoard(w > 0 && h > 0 && w <= 3000 && h <= 3000, 'Check Edge.Cuts dimensions')
    // Normalize winding and the first vertex so reordering lines cannot create a false revision.
    function ring(loop) {
      if (area(loop) < 0) loop.reverse()
      const start = loop.indexOf(loop.reduce((a, b) => (cmp(a, b) < 0 ? a : b)))
      return loop.slice(start).concat(loop.slice(0, start))
    }
    return {
      x,
      y,
      w,
      h,
      outline: ring(outer),
      cutouts: inner.map(ring).sort((a, b) => cmp(a[0], b[0])),
      holes: holes.sort((a, b) => a.x - b.x || a.y - b.y),
    }
  }
  const rings = (b) => [
    b.outline || [
      [0, 0],
      [b.w, 0],
      [b.w, b.h],
      [0, b.h],
    ],
    ...(b.cutouts || []),
    ...(b.holes || []).map(({ x, y, diameter }) =>
      Array.from({ length: 48 }, (_, i) => {
        const a = (Math.PI * 2 * i) / 48
        return [x + (diameter * Math.cos(a)) / 2, y + (diameter * Math.sin(a)) / 2]
      })
    ),
  ]
  function parse(text) {
    const b = tree(text)
    const thickness = number(get(get(b, 'general'), 'thickness')[1])
    requireBoard(thickness > 0 && thickness <= 25, 'Check board thickness')
    const { x, y, w, h, outline, cutouts, holes } = edgeCuts(b)
    const local = (ring) => ring.map(([a, d]) => [a - x, d - y])
    const nets = new Map(all(b, 'net').map((n) => [n[1], n[2]]))
    let total = 0
    const components = all(b, 'footprint').map((f) => {
      const [cx, cy] = xy(f, 'at'),
        angle = number(get(f, 'at')[3] ?? '0'),
        r = (-angle * Math.PI) / 180
      const field = (k) =>
        all(f, 'property').find((p) => p[1] === k)?.[2] ??
        all(f, 'fp_text').find((p) => p[1] === k.toLowerCase())?.[2] ??
        ''
      const pads = all(f, 'pad').map((p) => {
        requireBoard(++total <= 12000, 'Over 12,000 pads')
        const [a, b] = xy(p, 'at'),
          [width, height] = xy(p, 'size'),
          net = get(p, 'net')
        requireBoard(width > 0 && height > 0)
        return {
          x: cx - x + a * Math.cos(r) - b * Math.sin(r),
          y: cy - y + a * Math.sin(r) + b * Math.cos(r),
          width,
          height,
          angle: number(get(p, 'at')[3] ?? '0'),
          pin: p[1],
          round: p[3] === 'circle',
          drill: /^[0-9.]+$/.test(get(p, 'drill')[1]) ? number(get(p, 'drill')[1]) : 0,
          net: net[2] ?? nets.get(net[1]) ?? net[1] ?? '',
        }
      })
      return {
        ref: field('Reference'),
        value: field('Value'),
        footprint: f[1],
        x: cx - x,
        y: cy - y,
        angle,
        back: get(f, 'layer')[1] === 'B.Cu',
        pads,
      }
    })
    requireBoard(components.length <= 1500, 'Over 1,500 footprints')
    const tracks = all(b, 'segment').map((t) => {
      const [a, b] = xy(t, 'start'),
        [c, d] = xy(t, 'end')
      return [a - x, b - y, c - x, d - y, number(get(t, 'width')[1]), get(t, 'layer')[1]]
    })
    requireBoard(tracks.length <= 20000, 'Over 20,000 track segments')
    return {
      w,
      h,
      thickness,
      components,
      tracks,
      outline: local(outline),
      cutouts: cutouts.map(local),
      holes: holes.map((c) => ({ ...c, x: c.x - x, y: c.y - y })),
    }
  }
  function mesh(board, capacity = 40000) {
    const { w, h, thickness } = board,
      api = typeof module === 'undefined' ? Packaging : require('./packaging')
    const points = [],
      index = []
    function box(x, y, z, a, b, c) {
      const i = points.length / 3
      for (const dz of [0, c])
        for (const dy of [0, b])
          for (const dx of [0, a])
            points.push((x + dx - w / 2) / 1000, (h / 2 - y - b + dy) / 1000, (z + dz) / 1000)
      for (const [u, v, s, t] of [
        [0, 2, 3, 1],
        [4, 5, 7, 6],
        [0, 1, 5, 4],
        [2, 6, 7, 3],
        [0, 4, 6, 2],
        [1, 3, 7, 5],
      ])
        index.push(i + u, i + v, i + s, i + u, i + s, i + t)
    }
    const paths = rings(board)
    if (
      paths.length === 1 &&
      paths[0].length === 4 &&
      paths[0].every(([x, y]) => (x === 0 || x === w) && (y === 0 || y === h))
    )
      box(0, 0, 0, w, h, thickness)
    else {
      const triangulate = typeof module === 'undefined' ? earcut : require('./vendor/earcut')
      const flat = paths.flat(),
        n = flat.length,
        holes = []
      let j = 0
      for (const loop of paths) {
        if (j) holes.push(j)
        const outer = loop === paths[0]
        const forward = area(loop) > 0 === outer
        for (let i = 0; i < loop.length; i++) {
          const a = j + i,
            d = j + ((i + 1) % loop.length)
          if (forward) index.push(a, a + n, d, d, a + n, d + n)
          else index.push(a, d, a + n, d, d + n, a + n)
        }
        j += loop.length
      }
      for (const z of [0, thickness])
        for (const [x, y] of flat) points.push((x - w / 2) / 1000, (h / 2 - y) / 1000, z / 1000)
      const coords = flat.flat(),
        t = triangulate(coords, holes)
      requireBoard(
        t.length && triangulate.deviation(coords, holes, 2, t) < 1e-6,
        'Cannot triangulate board outline'
      )
      for (let i = 0; i < t.length; i += 3) {
        const [a, d, e] = [t[i], t[i + 1], t[i + 2]]
        index.push(a, d, e, a + n, e + n, d + n)
      }
    }
    requireBoard(
      index.length / 3 <= capacity,
      'Board contour exceeds remaining CAD capacity. Free room in the assembly first.'
    )
    const items = api.analyze(board)
    let previewNote
    let remaining = capacity - index.length / 3
    let packages = items.filter((a) => a.g).length
    for (const { g, f } of items) {
      if (!g) continue
      packages--
      if (g.index.length / 3 + 12 * packages > remaining) {
        previewNote =
          'Reduced CAD preview · package detail limited by the assembly budget. Check all components in Board Link.'
        if (remaining >= 12) {
          box(g.x, g.y, f.back ? -g.h : thickness, g.X - g.x, g.Y - g.y, g.h)
          remaining -= 12
        }
        continue
      }
      remaining -= g.index.length / 3
      const offset = points.length / 3
      for (let i = 0; i < g.points.length; i += 3)
        points.push(
          (g.points[i] - w / 2) / 1000,
          (h / 2 - g.points[i + 1]) / 1000,
          g.points[i + 2] / 1000
        )
      for (const j of g.index) index.push(j + offset)
    }
    return { points, index, tone: 120, ...(previewNote ? { previewNote } : {}) }
  }
  // Only refresh the matching front-side pad maps of a FlightTrace export.
  function refresh(board, text, L) {
    const b = tree(text),
      next = structuredClone(board)
    const check = (ok) =>
      requireBoard(
        ok,
        'Use the matching FlightTrace board with front-side footprints, orthogonal rotations and straight tracks.'
      )
    const nets = new Map(all(b, 'net').map((n) => [n[1], n[2]]))
    const net = (v) => {
      const n = get(v, 'net')
      if (!n.length) return ''
      if (n.length > 2) return n[2]
      return nets.has(n[1]) ? nets.get(n[1]) : n[1]
    }
    const edges = edgeCuts(b)
    requireBoard(
      !edges.cutouts.length,
      'Use Board Link for polygonal cutouts. The editable layout accepts round cutouts only.'
    )
    // Preserve editable vertex indices and hole order on an unchanged reimport.
    // KiCad can reorder or reverse loops, and the radius uses two coordinates.
    const near = (a, b) => Math.abs(a - b) < 1e-7
    const samePoint = (a, b) => near(a[0], b[0]) && near(a[1], b[1])
    const n = next.outline.length
    const start = next.outline.findIndex((p) => samePoint(p, edges.outline[0]))
    const sameLoop =
      n === edges.outline.length &&
      start >= 0 &&
      [1, -1].some((direction) =>
        edges.outline.every((p, i) => samePoint(p, next.outline[(start + direction * i + n) % n]))
      )
    if (!sameLoop) next.outline = edges.outline
    const original = [...next.holes].sort((a, b) => a.x - b.x || a.y - b.y)
    if (
      original.length !== edges.holes.length ||
      edges.holes.some((p, i) => !['x', 'y', 'diameter'].every((k) => near(original[i][k], p[k])))
    )
      next.holes = edges.holes
    next.thickness = number(get(get(b, 'general'), 'thickness')[1])
    const parts = new Map(next.parts.map((p) => [p.ref, p]))
    check(parts.size > 0 && !all(b, 'arc').length)
    const ids = new Map()
    for (const p of next.parts) {
      const k = L.library(next, p)
      if (!ids.has(k.fp))
        ids.set(k.fp, 'FlightTrace:' + k.fp.replace(/[^a-zA-Z0-9_.-]/g, '_') + '_' + (ids.size + 1))
    }
    for (const f of all(b, 'footprint')) {
      const prop = (name) => all(f, 'property').find((p) => p[1] === name)?.[2]
      const ref = prop('Reference'),
        d = parts.get(ref)
      check(d && get(f, 'layer')[1] === 'F.Cu')
      parts.delete(ref)
      const k = L.library(next, d),
        at = get(f, 'at'),
        angle = number(at[3] ?? '0')
      check((ids.get(k.fp) === f[1] || k.fp === f[1]) && angle % 90 === 0)
      d.x = number(at[1])
      d.y = number(at[2])
      d.r = ((-(angle / 90) % 4) + 4) % 4
      d.value = prop('Value')
      d.nets = {}
      const expected = k.pads.slice()
      for (const p of all(f, 'pad')) {
        const [x, y] = xy(p, 'at'),
          [w, h] = xy(p, 'size')
        const idx = expected.findIndex(
          ([n, a, c, u, v]) =>
            n === p[1] &&
            Math.max(Math.abs(x - a), Math.abs(y - c), Math.abs(w - u), Math.abs(h - v)) < 0.0001
        )
        check(idx >= 0 && p[2] === 'smd' && p[3] === 'rect')
        expected.splice(idx, 1)
        const name = net(p)
        if (name) {
          d.nets[p[1]] = name
          if (d.openPins) delete d.openPins[p[1]]
        }
      }
      check(!expected.length)
    }
    check(!parts.size)
    next.routes = all(b, 'segment').map((t) => ({
      layer: get(t, 'layer')[1],
      net: net(t),
      width: number(get(t, 'width')[1]),
      path: [xy(t, 'start'), xy(t, 'end')],
    }))
    next.vias = all(b, 'via').map((v) => {
      check(
        number(get(v, 'size')[1]) === 0.6 &&
          number(get(v, 'drill')[1]) === 0.3 &&
          get(v, 'layers').slice(1).join(' ') === 'F.Cu B.Cu'
      )
      const [x, y] = xy(v, 'at')
      return { x, y, net: net(v) }
    })
    const zones = all(b, 'zone')
    check(zones.length === board.zones.length)
    for (const z of zones) {
      const zone = next.zones.find((n) => n.layer === get(z, 'layer')[1])
      check(zone)
      zone.net = get(z, 'net_name')[1] || net(z)
    }
    L.validate(next)
    return next
  }
  // The raw endpoint may stream decompressed bytes. A declared length only
  // provides an early rejection and is never trusted as an allocation limit.
  async function limitedBytes(response) {
    const reader = response.body?.getReader()
    if (!reader) throw Error('Cannot safely stream this board.')
    let buffer = new Uint8Array(65536)
    let total = 0
    const check = (size) => {
      if (size > limit) throw Error('Board exceeds 12 MiB. Watch stopped.')
    }
    try {
      check(Number(response.headers.get('content-length')))
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        const end = total + value.byteLength
        check(end)
        if (end > buffer.length) {
          const grown = new Uint8Array(Math.min(limit, Math.max(buffer.length * 2, end)))
          grown.set(buffer)
          buffer = grown
        }
        buffer.set(value, total)
        total = end
      }
    } catch (error) {
      await reader.cancel().catch(() => {})
      throw error
    } finally {
      reader.releaseLock()
    }
    return buffer.length === total ? buffer.buffer : buffer.buffer.slice(0, total)
  }
  function pinned(source) {
    return /^[a-f0-9]{40}$/i.test(source?.commit) && /^[a-f0-9]{64}$/.test(source?.digest)
  }
  function changes(old, next) {
    const packaging = typeof module === 'undefined' ? Packaging : require('./packaging')
    const lines = []
    const size = (b) => [b.w, b.h, b.thickness].map((n) => +n.toFixed(4)).join(' × ') + ' mm'
    const alertList = (b) =>
      packaging.analyze(b).flatMap(({ f, issues }) => issues.map((issue) => f.ref + ' · ' + issue))
    const alerts = alertList(next)
    if (!old) return [size(next), alerts.length + ' fit or thermal warnings', ...alerts]
    const prev = alertList(old)
    const oldSet = new Set(prev),
      newSet = new Set(alerts)
    lines.push(size(old) + ' → ' + size(next))
    if (!old.outline || !next.outline)
      lines.push('Outline comparison unavailable for a legacy board. Reimport the PCB.')
    else if (JSON.stringify(old.outline) !== JSON.stringify(next.outline))
      lines.push('Board outline changed · review Edge.Cuts')
    if (JSON.stringify([old.holes, old.cutouts]) !== JSON.stringify([next.holes, next.cutouts]))
      lines.push('Board cutouts changed · review holes and slots')
    lines.push('Fit and thermal warnings · ' + prev.length + ' → ' + alerts.length)
    for (const issue of alerts) if (!oldSet.has(issue)) lines.push('+ ' + issue)
    for (const issue of prev) if (!newSet.has(issue)) lines.push('Resolved · ' + issue)
    const collect = (b) => {
      const result = new Map()
      for (const f of b.components) {
        const key = f.ref || '(unnamed)'
        if (!result.has(key)) result.set(key, [])
        result.get(key).push(f)
      }
      return result
    }
    const before = collect(old),
      after = collect(next)
    const pose = (f) => [f.x, f.y, f.angle, f.back ? 'back' : 'front'].join(', ')
    let netChanges = 0
    for (const ref of new Set([...before.keys(), ...after.keys()])) {
      const a = before.get(ref) || [],
        b = after.get(ref) || []
      if (a.length > 1 || b.length > 1) lines.push(ref + ' · duplicate reference. Verify manually.')
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const f = a[i],
          g = b[i]
        if (!f || !g) lines.push(ref + (f ? ' removed' : ' added'))
        else {
          if (pose(f) !== pose(g))
            lines.push(ref + ' XY mm, °, side · ' + pose(f) + ' → ' + pose(g))
          if (f.value !== g.value || f.footprint !== g.footprint)
            lines.push(
              ref + ' · ' + f.footprint + ' ' + f.value + ' → ' + g.footprint + ' ' + g.value
            )
          const pads = (f) => JSON.stringify(f.pads.map(({ net, ...shape }) => shape))
          if (pads(f) !== pads(g)) lines.push(ref + ' · pad geometry or order changed')
        }
        const pins = (f) => {
          const map = new Map()
          for (const p of f?.pads || []) {
            if (!map.has(p.pin)) map.set(p.pin, new Set())
            map.get(p.pin).add(p.net || '(unassigned)')
          }
          return map
        }
        const first = pins(f),
          second = pins(g)
        for (const pin of new Set([...first.keys(), ...second.keys()])) {
          const nets = (m) => (m.has(pin) ? [...m.get(pin)].sort().join(', ') : '(absent)')
          if (nets(first) !== nets(second)) {
            netChanges++
            lines.push(ref + '.' + pin + ' · ' + nets(first) + ' → ' + nets(second))
          }
        }
      }
    }
    lines.splice(2, 0, netChanges + ' pin net changes')
    if (JSON.stringify(old.tracks) !== JSON.stringify(next.tracks))
      lines.push(
        'Trace geometry or order changed · ' +
          old.tracks.length +
          ' → ' +
          next.tracks.length +
          ' segments'
      )
    return lines
  }
  return { parse, read, mesh, refresh, limitedBytes, pinned, changes, contains, rings }
})()
if (typeof module !== 'undefined') module.exports = BoardLink
