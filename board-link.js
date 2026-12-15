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
  function parse(text) {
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
  function mesh({ w, h, thickness, components }) {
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
    for (const { pads, back } of components) {
      if (!pads.length) continue
      const bounds = pads.map(({ x, y, width, height, angle }) => {
        const r = (angle * Math.PI) / 180,
          a = Math.abs(Math.cos(r)),
          b = Math.abs(Math.sin(r)),
          dx = (a * width + b * height) / 2,
          dy = (a * height + b * width) / 2
        return [x - dx, x + dx, y - dy, y + dy]
      })
      const lo = (j) => Math.min(...bounds.map((p) => p[j])),
        hi = (j) => Math.max(...bounds.map((p) => p[j]))
      box(lo(0), lo(2), back ? -1 : thickness, hi(1) - lo(0), hi(3) - lo(2), 1)
    }
    return { points, index, tone: 120 }
  }
  return { parse, read, mesh }
})()
if (typeof module !== 'undefined') module.exports = BoardLink
