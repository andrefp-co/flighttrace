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
  function parse(text) {
    const b = tree(text)
    const thickness = number(get(get(b, 'general'), 'thickness')[1])
    requireBoard(thickness > 0 && thickness <= 25, 'Check board thickness')
    const edges = b.filter((x) => Array.isArray(x) && get(x, 'layer')[1] === 'Edge.Cuts')
    requireBoard(
      edges.length && edges.every((e) => ['gr_rect', 'gr_line', 'gr_poly'].includes(e[0])),
      'Use straight Edge.Cuts lines, polygons or rectangles. Curves are unsupported.'
    )
    const pts = edges.flatMap((e) =>
      e[0] === 'gr_poly'
        ? all(get(e, 'pts'), 'xy').map((a) => xy([a], 'xy'))
        : [xy(e, 'start'), xy(e, 'end')]
    )
    requireBoard(pts.length > 1 && pts.length <= 10000)
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]),
      x = Math.min(...xs),
      y = Math.min(...ys),
      w = Math.max(...xs) - x,
      h = Math.max(...ys) - y
    requireBoard(w > 0 && h > 0 && w <= 3000 && h <= 3000, 'Check Edge.Cuts dimensions')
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
    return { w, h, thickness, components, tracks }
  }
  function mesh(board) {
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
    box(0, 0, 0, w, h, thickness)
    for (const { g } of api.analyze(board)) {
      if (!g) continue
      const offset = points.length / 3
      for (let i = 0; i < g.points.length; i += 3)
        points.push(
          (g.points[i] - w / 2) / 1000,
          (h / 2 - g.points[i + 1]) / 1000,
          g.points[i + 2] / 1000
        )
      for (const j of g.index) index.push(j + offset)
    }
    return { points, index, tone: 120 }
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
  return { parse, read, mesh, refresh, limitedBytes, pinned, changes }
})()
if (typeof module !== 'undefined') module.exports = BoardLink
