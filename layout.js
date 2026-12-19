'use strict'
const Layout = (() => {
  const browser = typeof module === 'undefined'
  const data = browser ? BoardData : require('./board-data')
  const catalog = browser ? PackageMeshes : require('./data/package-meshes')
  const model = (d) => (Object.hasOwn(catalog, d.kind) ? catalog[d.kind] : null)
  const lib = browser ? LayoutParts : require('./data/layout-parts')
  const clip = browser ? ClipperLib : require('./vendor/clipper')
  const triangulate = browser ? earcut : require('./vendor/earcut')
  const round = (x) => Math.round(x * 10000) / 10000
  const rotate = ([x, y], r) =>
    [
      [x, y],
      [-y, x],
      [-x, -y],
      [y, -x],
    ][r]
  const offset = ([x, y], p) => [round(x + p.x), round(y + p.y)]
  const layers = (b) => [
    'F.Cu',
    ...Array.from({ length: b.layers - 2 }, (_, i) => 'In' + (i + 1) + '.Cu'),
    'B.Cu',
  ]
  function blank() {
    return {
      layers: 4,
      thickness: 1.6,
      clearance: 0.15,
      outline: [
        [3, 0],
        [37, 0],
        [40, 3],
        [40, 37],
        [37, 40],
        [3, 40],
        [0, 37],
        [0, 3],
      ],
      parts: [],
      routes: [],
      vias: [],
      holes: [],
      zones: [],
      custom: [],
    }
  }
  const library = (b, d) =>
    Object.hasOwn(lib, d.kind) ? lib[d.kind] : b.custom.find((k) => (k.id || k.fp) === d.kind)
  function place(b, kind, x, y, nets = {}, value = kind, r = 0) {
    const p = library(b, { kind })
    if (!p) throw Error('Unknown footprint')
    let i = 1
    while (b.parts.some((d) => d.ref === p.prefix + i)) i++
    const d = { kind, ref: p.prefix + i, x, y, r, value, nets: { ...nets } }
    b.parts.push(d)
    return d
  }
  function pads(b) {
    return b.parts.flatMap((d) =>
      library(b, d).pads.map(([n, x, y, w, h]) => {
        const [a, c] = offset(rotate([x, y], d.r), d)
        return {
          ref: d.ref,
          n,
          x: a,
          y: c,
          w: d.r % 2 ? h : w,
          h: d.r % 2 ? w : h,
          net: d.nets[n] || '',
          name: library(b, d).pins[n] || n,
        }
      })
    )
  }
  function demo() {
    const b = blank()
    b.holes = [
      [4, 4],
      [36, 4],
      [36, 36],
      [4, 36],
    ].map(([x, y]) => ({ x, y, diameter: 3.2 }))
    place(b, 'STM32F405RGTx', 18, 18, {
      1: '3V3',
      5: 'OSC_IN',
      6: 'OSC_OUT',
      7: 'RESET',
      12: 'GND',
      13: '3V3',
      14: 'PWM1',
      15: 'PWM2',
      16: 'PWM3',
      17: 'PWM4',
      18: 'GND',
      19: '3V3',
      20: 'IMU_CS',
      21: 'SPI1_CLK',
      22: 'SPI1_MISO',
      23: 'SPI1_MOSI',
      24: 'IMU_INT',
      31: 'VCAP1',
      32: '3V3',
      33: 'FLASH_CS',
      34: 'SPI2_CLK',
      35: 'SPI2_MISO',
      36: 'SPI2_MOSI',
      42: 'TX1',
      43: 'RX1',
      44: 'USB_DM',
      45: 'USB_DP',
      46: 'SWDIO',
      47: 'VCAP2',
      48: '3V3',
      49: 'SWCLK',
      58: 'SCL',
      59: 'SDA',
      60: 'BOOT0',
      63: 'GND',
      64: '3V3',
    })
    place(b, 'ICM-20602', 17, 29, {
      1: '3V3',
      2: 'SPI1_CLK',
      3: 'SPI1_MOSI',
      4: 'SPI1_MISO',
      5: 'IMU_CS',
      6: 'IMU_INT',
      8: 'GND',
      9: 'GND',
      10: 'GND',
      11: 'GND',
      12: 'GND',
      13: 'GND',
      14: 'REGOUT',
      15: 'GND',
      16: '3V3',
    })
    place(b, 'BMP280', 7, 19, {
      1: 'GND',
      2: '3V3',
      3: 'SDA',
      4: 'SCL',
      5: 'GND',
      6: '3V3',
      7: 'GND',
      8: '3V3',
    })
    place(b, 'W25Q32JVSS', 31, 23, {
      1: 'FLASH_CS',
      2: 'SPI2_MISO',
      3: '3V3',
      4: 'GND',
      5: 'SPI2_MOSI',
      6: 'SPI2_CLK',
      7: '3V3',
      8: '3V3',
    })
    place(b, 'AP2112K-3.3', 8, 8, { 1: '5V', 2: 'GND', 3: '5V', 5: '3V3' })
    place(b, 'JST SH 4', 3.5, 27, { 1: '5V', 2: 'GND', 3: 'TX1', 4: 'RX1' }, 'UART1', 1)
    place(b, 'JST SH 4', 17, 3.5, { 1: 'GND', 2: '3V3', 3: 'SWCLK', 4: 'SWDIO' }, 'Debug', 2)
    place(
      b,
      'JST SH 6',
      26,
      36.5,
      { 1: 'GND', 2: 'PWM1', 3: 'PWM2', 4: 'PWM3', 5: 'PWM4', 6: '5V' },
      'Outputs'
    )
    place(b, 'JST SH 4', 36.5, 11, { 1: '5V', 2: 'USB_DM', 3: 'USB_DP', 4: 'GND' }, 'USB', 3)
    for (const [x, y, v = '100n', net = '3V3', r = 0] of [
      [8, 5, '1u', '5V'],
      [11, 8, '1u', '3V3', 1],
      [9.8, 14],
      [9.8, 16],
      [13, 26],
      [21, 26, '2.2u', 'VCAP1'],
      [25.5, 14, '2.2u', 'VCAP2', 1],
      [26.5, 16],
      [14, 10],
      [17, 10],
      [14, 29, '100n', '3V3', 1],
      [20, 29, '100n', 'REGOUT', 1],
      [7, 22],
      [31, 18],
      [7, 16],
      [9.8, 18, '100n', 'RESET'],
      [22, 10],
    ])
      place(b, 'C 0603', x, y, { 1: net, 2: 'GND' }, v, r)
    for (const [x, y, net, end, v] of [
      [7, 12, 'SCL', '3V3', '4.7k'],
      [7, 14, 'SDA', '3V3', '4.7k'],
      [20, 8, 'BOOT0', 'GND', '10k'],
      [9.8, 20, 'RESET', '3V3', '10k'],
      [31, 28, 'FLASH_CS', '3V3', '10k'],
    ])
      place(b, 'R 0603', x, y, { 1: net, 2: end }, v)
    place(b, 'Crystal 3225', 4, 9, { 1: 'OSC_IN', 2: 'GND', 3: 'OSC_OUT', 4: 'GND' }, '8 MHz')
    place(b, 'C 0402', 2, 12, { 1: 'OSC_IN', 2: 'GND' }, '12p')
    place(b, 'C 0402', 4, 12, { 1: 'OSC_OUT', 2: 'GND' }, '12p')
    b.zones = [
      { layer: 'In1.Cu', net: 'GND' },
      { layer: 'In2.Cu', net: '3V3' },
    ]
    return b
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const edges = (p) => p.map((a, i) => [a, p[(i + 1) % p.length]])
  const inside = (pt, p) => clip.Clipper.PointInPolygon(ip(pt), p.map(ip)) !== 0
  function intersects(a, b, c, d) {
    if (
      [0, 1].some(
        (k) =>
          Math.max(a[k], b[k]) < Math.min(c[k], d[k]) || Math.min(a[k], b[k]) > Math.max(c[k], d[k])
      )
    )
      return false
    return cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0
  }
  const netOK = (n) => typeof n === 'string' && /^[a-zA-Z0-9_+./:-]{1,48}$/.test(n)
  function validate(b) {
    function check(ok, msg = 'Invalid multilayer board') {
      if (!ok) throw Error(msg)
    }
    const num = (v, a, z) => Number.isFinite(v) && v >= a && v <= z
    const point = (p) => Array.isArray(p) && p.length === 2 && p.every((x) => num(x, -1000, 1000))
    const xy = (d) => d && point([d.x, d.y])
    check(
      b && [2, 4, 6, 8].includes(b.layers) && num(b.thickness, 0.4, 4) && num(b.clearance, 0.05, 2)
    )
    check(
      ['parts', 'holes', 'vias', 'zones', 'routes', 'outline', 'custom'].every((k) =>
        Array.isArray(b[k])
      )
    )
    check(
      JSON.stringify(b).length < 1800000 &&
        b.outline.length >= 3 &&
        b.outline.length <= 200 &&
        b.outline.every(point),
      'Check outline and project size'
    )
    const e = edges(b.outline)
    check(
      Math.abs(clip.Clipper.Area(b.outline.map(ip))) > 1e6 &&
        e.every(
          ([a, c], i) =>
            dist(a, c) > 0.01 &&
            e.every(
              ([u, v], j) =>
                j <= i + 1 || (i === 0 && j === e.length - 1) || !intersects(a, c, u, v)
            )
        ),
      'Outline must be a simple polygon without crossings'
    )
    if (b.traceStudy !== undefined) {
      const o = b.traceStudy
      check(
        o &&
          ['width', 'gap', 'er', 'h', 't'].every((k) => num(o[k], 0.000001, 100)) &&
          Array.isArray(o.nets) &&
          o.nets.length <= 2 &&
          o.nets.every(netOK),
        'Invalid trace study'
      )
    }
    data.validate(b)
    const names = new Set(),
      ls = layers(b)
    for (const k of b.custom)
      check(
        (k.id == null || (typeof k.id === 'string' && k.id.length < 200)) &&
          typeof k.fp === 'string' &&
          /^[A-Za-z0-9_:.+-]{1,150}$/.test(k.fp) &&
          /^[A-Z]$/.test(k.prefix) &&
          [k.w, k.h, k.z].every((x) => num(x, 0.01, 300)) &&
          k.pins &&
          Array.isArray(k.pads) &&
          k.pads.length &&
          k.pads.every(
            ([pin, x, y, w, h]) =>
              typeof pin === 'string' &&
              /^\w{1,16}$/.test(pin) &&
              point([x, y]) &&
              num(w, 0.01, 100) &&
              num(h, 0.01, 100)
          ),
        'Invalid pad map'
      )
    let total = 0
    for (const d of b.parts) {
      const part = library(b, d)
      if (d.model3d !== undefined) {
        const m = d.model3d
        check(
          m &&
            typeof m.name === 'string' &&
            m.name.length <= 120 &&
            (m.sha256 === undefined || /^[a-f0-9]{64}$/.test(m.sha256)) &&
            Array.isArray(m.points) &&
            m.points.length >= 9 &&
            m.points.length <= 90000 &&
            m.points.length % 3 === 0 &&
            m.points.every((x) => num(x, -500, 500)) &&
            Array.isArray(m.index) &&
            m.index.length >= 3 &&
            m.index.length <= 30000 &&
            m.index.length % 3 === 0 &&
            m.index.every((i) => Number.isInteger(i) && i >= 0 && i < m.points.length / 3),
          'Invalid component STEP mesh'
        )
      }
      check(
        (d.height == null || num(d.height, 0.01, 300)) &&
          part &&
          Array.isArray(part.pads) &&
          Object.keys(d.openPins || {}).every((n) => part.pads.some((p) => p[0] === n)) &&
          typeof d.ref === 'string' &&
          /^[A-Z]+[0-9]+$/.test(d.ref) &&
          !names.has(d.ref) &&
          xy(d) &&
          [0, 1, 2, 3].includes(d.r) &&
          typeof d.value === 'string' &&
          d.value.length <= 100 &&
          !/[\r\n]/.test(d.value) &&
          d.nets &&
          Object.entries(d.nets).every(([n, v]) => part.pads.some((p) => p[0] === n) && netOK(v)),
        'Invalid footprint, net or duplicate reference'
      )
      names.add(d.ref)
      total += part.pads.length
    }
    check(total < 12001, 'Project exceeds 12,000 pads')
    for (const h of b.holes) check(xy(h) && num(h.diameter, 0.2, 40), 'Invalid mounting hole')
    for (const v of b.vias) check(xy(v) && netOK(v.net), 'Assign a net to the via')
    const zoneLayers = new Set()
    for (const z of b.zones) {
      check(
        ls.includes(z.layer) && !zoneLayers.has(z.layer) && netOK(z.net),
        'One full pour per layer. Remove pours before deleting their layer.'
      )
      zoneLayers.add(z.layer)
    }
    for (const t of b.routes)
      check(
        ls.includes(t.layer) &&
          netOK(t.net) &&
          num(t.width, 0.08, 3) &&
          Array.isArray(t.path) &&
          t.path.length >= 2 &&
          t.path.every(point),
        'Check routing. Remove tracks before deleting their layer.'
      )
  }
  const ip = ([x, y]) => ({ X: Math.round(x * 1000), Y: Math.round(y * 1000) })
  const mm = (p) => [p.X / 1000, p.Y / 1000]
  const circle = (x, y, r) =>
    Array.from({ length: 32 }, (_, i) => [
      x + r * Math.cos((i * Math.PI) / 16),
      y + r * Math.sin((i * Math.PI) / 16),
    ])
  const rect = (x, y, w, h) => [
    [x - w / 2, y - h / 2],
    [x + w / 2, y - h / 2],
    [x + w / 2, y + h / 2],
    [x - w / 2, y + h / 2],
  ]
  function expand(paths, amount, open = false) {
    const co = new clip.ClipperOffset(2, 3),
      out = []
    for (const path of paths) {
      const p = path.map(ip)
      if (!open && !clip.Clipper.Orientation(p)) p.reverse()
      co.AddPath(
        p,
        clip.JoinType.jtRound,
        open ? clip.EndType.etOpenRound : clip.EndType.etClosedPolygon
      )
    }
    co.Execute(out, Math.round(amount * 1000))
    return out
  }
  function pour(b, z) {
    const boundary = expand([b.outline], -Math.max(0.5, b.clearance))
    const blocked = b.holes.map((p) =>
      circle(p.x, p.y, p.diameter / 2 + Math.max(0, 0.5 - b.clearance))
    )
    if (z.layer === 'F.Cu')
      for (const p of pads(b)) if (p.net !== z.net) blocked.push(rect(p.x, p.y, p.w, p.h))
    for (const v of b.vias) if (v.net !== z.net) blocked.push(circle(v.x, v.y, 0.3))
    const cut = expand(blocked, b.clearance)
    for (const t of b.routes)
      if (t.layer === z.layer && t.net !== z.net)
        cut.push(...expand([t.path], b.clearance + t.width / 2, true))
    const c = new clip.Clipper(),
      out = []
    c.AddPaths(boundary, clip.PolyType.ptSubject, true)
    c.AddPaths(cut, clip.PolyType.ptClip, true)
    c.Execute(
      clip.ClipType.ctDifference,
      out,
      clip.PolyFillType.pftNonZero,
      clip.PolyFillType.pftNonZero
    )
    return out.map((path) => path.map(mm))
  }
  function capacity(parts) {
    return (
      40000 -
      parts.reduce(
        (sum, p) => sum + (p?.type >= 6 && !p.layoutLink ? (p.shape?.index?.length || 0) / 3 : 0),
        0
      )
    )
  }
  function mesh(b, maximum = 40000, envelopes = false) {
    const points = [],
      index = [],
      xs = b.outline.map((p) => p[0]),
      ys = b.outline.map((p) => p[1])
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
      cy = (Math.min(...ys) + Math.max(...ys)) / 2
    function prism(path, z, h, holes = []) {
      const rings = [path, ...holes],
        all = rings.flat(),
        n = all.length,
        start = points.length / 3,
        first = []
      let offset = 0
      for (const r of rings) {
        if (offset) first.push(offset)
        offset += r.length
      }
      const tris = triangulate(all.flat(), first, 2)
      for (const height of [z, z + h])
        for (const [x, y] of all) points.push((x - cx) / 1000, (cy - y) / 1000, height / 1000)
      for (let i = 0; i < tris.length; i += 3) {
        const a = start + tris[i],
          c = start + tris[i + 1],
          d = start + tris[i + 2]
        index.push(a, c, d, a + n, d + n, c + n)
      }
      let j = start
      for (const r of rings) {
        const forward = clip.Clipper.Orientation(r.map(ip)) === (r === path)
        for (let i = 0; i < r.length; i++) {
          const k = j + i,
            l = j + ((i + 1) % r.length)
          if (forward) index.push(k, k + n, l, l, k + n, l + n)
          else index.push(k, l, k + n, l, l + n, k + n)
        }
        j += r.length
      }
    }
    prism(
      b.outline,
      0,
      b.thickness,
      b.holes
        .filter((p) => inside([p.x, p.y], b.outline))
        .map((p) => circle(p.x, p.y, p.diameter / 2))
    )
    const componentStart = index.length / 3,
      componentEnds = []
    if (componentStart > maximum)
      throw Error(
        'Board substrate exceeds available CAD capacity. Free room in the assembly first.'
      )
    // Preserve component-to-face identities, the complete electrical model and the
    // actual substrate. Large projects can show top surfaces instead of closed bodies.
    const tops = componentStart + 12 * b.parts.length > maximum
    const substrateOnly = componentStart + 2 * b.parts.length > maximum
    let previewNote = substrateOnly
      ? 'Reduced CAD preview · substrate only. Review all packages in PCB layout.'
      : tops
        ? 'Reduced CAD preview · package top faces only. Full parts and routing remain in PCB layout.'
        : envelopes
          ? 'Reduced CAD preview · package envelopes only. Full models remain in PCB layout.'
          : ''
    let budget = Math.max(
      0,
      25000 - b.parts.reduce((sum, p) => sum + (p.model3d?.index.length / 3 || 12), 0)
    )
    for (const d of b.parts) {
      const k = library(b, d)
      const w = d.r % 2 ? k.h : k.w,
        h = d.r % 2 ? k.w : k.h,
        z = d.height ?? k.z
      if (tops) {
        if (!substrateOnly) {
          // Project the actual bounds and maximum height of attached STEP geometry.
          const start = points.length / 3
          let u = -w / 2,
            v = -h / 2,
            U = w / 2,
            V = h / 2,
            Z = z
          if (d.model3d) {
            const xyz = d.model3d.points
            u = v = Infinity
            U = V = -Infinity
            Z = -Infinity
            for (let i = 0; i < xyz.length; i += 3) {
              const [x, y] = rotate([xyz[i], -xyz[i + 1]], d.r)
              u = Math.min(u, x)
              v = Math.min(v, y)
              U = Math.max(U, x)
              V = Math.max(V, y)
              Z = Math.max(Z, xyz[i + 2])
            }
          }
          for (const y of [V, v])
            for (const x of [u, U])
              points.push((d.x + x - cx) / 1000, (cy - d.y - y) / 1000, (b.thickness + Z) / 1000)
          index.push(start, start + 1, start + 3, start, start + 3, start + 2)
        }
        componentEnds.push(index.length / 3)
        continue
      }
      const detail = !envelopes && index.length < 48000 && b.parts.length < 350 && z > 0.1
      const source = model(d)
      const m = envelopes
        ? null
        : d.model3d ||
          (d.height == null && b.catalog !== false && source && budget >= source.index.length / 3
            ? source
            : null)
      if (m) {
        if (!d.model3d) budget -= m.index.length / 3 - 12
        const start = points.length / 3
        for (let i = 0; i < m.points.length; i += 3) {
          const [dx, dy] = rotate([m.points[i], -m.points[i + 1]], d.r)
          points.push(
            (d.x + dx - cx) / 1000,
            (cy - d.y - dy) / 1000,
            (b.thickness + m.points[i + 2]) / 1000
          )
        }
        for (const v of m.index) index.push(start + v)
      } else if (detail && k.pads.length > 4) {
        const cut = Math.min(0.48, w * 0.15, h * 0.15)
        const outline = [
          [-k.w / 2 + cut, -k.h / 2],
          [k.w / 2, -k.h / 2],
          [k.w / 2, k.h / 2],
          [-k.w / 2, k.h / 2],
          [-k.w / 2, -k.h / 2 + cut],
        ]
        prism(
          outline.map((p) => offset(rotate(p, d.r), d)),
          b.thickness + 0.04,
          z - 0.04
        )
        if (k.fp.includes('QFP') || k.fp.includes('SOIC'))
          for (const [pin, x, y, pw, ph] of k.pads) {
            if (index.length > 54000) break
            const [a, c] = offset(rotate([x, y], d.r), d)
            prism(
              rect(a, c, (d.r % 2 ? ph : pw) * 0.85, (d.r % 2 ? pw : ph) * 0.85),
              b.thickness + 0.035,
              Math.min(z - 0.04, 0.15)
            )
          }
      } else if (detail && k.pads.length === 2 && /^[RC] /.test(d.kind)) {
        const t = k.w * 0.18
        prism(
          rect(d.x, d.y, d.r % 2 ? w : w - 2 * t, d.r % 2 ? h - 2 * t : h),
          b.thickness + 0.04,
          z - 0.04
        )
        for (const sign of [-1, 1]) {
          const [a, c] = offset(rotate([(sign * (k.w - t)) / 2, 0], d.r), d)
          prism(rect(a, c, d.r % 2 ? w : t, d.r % 2 ? t : h), b.thickness, z)
        }
      } else prism(rect(d.x, d.y, w, h), b.thickness, z)
      componentEnds.push(index.length / 3)
    }
    if (index.length / 3 > maximum) return mesh(b, maximum, true)
    const allPads = tops || envelopes ? [] : pads(b)
    if (index.length + allPads.length * 36 < Math.min(maximum * 3 + 1, 74000))
      for (const p of allPads) prism(rect(p.x, p.y, p.w, p.h), b.thickness, 0.035)
    if (!tops && !envelopes && index.length < 74000)
      for (const t of b.routes) {
        if (t.layer !== 'F.Cu' && t.layer !== 'B.Cu') continue
        for (
          let i = 1;
          i < t.path.length && index.length < 82000 && index.length + 36 <= maximum * 3;
          i++
        ) {
          const [x, y] = t.path[i - 1],
            [u, v] = t.path[i],
            len = Math.hypot(u - x, v - y)
          if (!len) continue
          const a = (((v - y) / len) * t.width) / 2,
            h = (((x - u) / len) * t.width) / 2
          prism(
            [
              [x + a, y + h],
              [u + a, v + h],
              [u - a, v - h],
              [x - a, y - h],
            ],
            t.layer === 'F.Cu' ? b.thickness : -0.035,
            0.035
          )
        }
      }
    return {
      points,
      index,
      tone: 115,
      ...(previewNote ? { previewNote } : {}),
      componentEnds,
      componentStart,
      componentCount: b.parts.length,
    }
  }
  function pointDist(p, a, b) {
    const u = b[0] - a[0],
      v = b[1] - a[1],
      t = Math.max(0, Math.min(1, ((p[0] - a[0]) * u + (p[1] - a[1]) * v) / (u * u + v * v || 1)))
    return dist(p, [a[0] + t * u, a[1] + t * v])
  }
  function gap(a, c, u, v) {
    return intersects(a, c, u, v)
      ? 0
      : Math.min(pointDist(u, a, c), pointDist(v, a, c), pointDist(a, u, v), pointDist(c, u, v))
  }
  function inspect(b) {
    const pp = pads(b),
      items = [],
      errors = new Set(),
      air = [],
      groups = new Map()
    function add(net, layer, poly, r, name, pad) {
      const xs = poly.map((p) => p[0]),
        ys = poly.map((p) => p[1])
      const node = {
        net,
        layer,
        poly,
        r,
        name,
        pad,
        lo: Math.min(...xs) - r,
        hi: Math.max(...xs) + r,
        y0: Math.min(...ys) - r,
        y1: Math.max(...ys) + r,
      }
      node.parent = node
      items.push(node)
      return node
    }
    const root = (q) => {
      while (q.parent !== q) q = q.parent
      return q
    }
    for (const p of pp) {
      const node = add(p.net, 'F.Cu', rect(p.x, p.y, p.w, p.h), 0, p.ref + '.' + p.n, p)
      if (!p.net) continue
      if (!groups.has(p.net)) groups.set(p.net, [])
      groups.get(p.net).push(node)
    }
    for (const v of b.vias) add(v.net, '*', [[v.x, v.y]], 0.3, 'Via ' + v.net)
    for (const p of b.holes) add('', '*', [[p.x, p.y]], p.diameter / 2, 'Hole')
    for (const t of b.routes) {
      if (t.width < 0.15) errors.add(t.net + ' · below 0.15 mm project track minimum')
      for (let j = 1; j < t.path.length; j++)
        add(t.net, t.layer, [t.path[j - 1], t.path[j]], t.width / 2, t.net + ' ' + t.layer)
    }
    const outline = edges(b.outline)
    items.sort((a, b) => a.lo - b.lo)
    const clearance = b.clearance - 1e-7
    const edgeClearance = Math.max(0.4999999, clearance)
    for (const [i, a] of items.entries()) {
      const seg = edges(a.poly)
      if (
        !inside(a.poly[0], b.outline) ||
        outline.some(([x, y]) =>
          seg.some(
            ([u, v]) =>
              gap(x, y, u, v) <
              (a.name === 'Hole' ? clearance : Math.max(0.4999999, clearance)) + a.r
          )
        )
      )
        errors.add(a.name + ' near or outside board edge')
      for (let j = i + 1; j < items.length; j++) {
        const d = items[j]
        // Later items may include a mounting cutout even if this one is ordinary copper.
        if (d.lo - a.hi >= edgeClearance) break
        const required = a.name === 'Hole' || d.name === 'Hole' ? edgeClearance : clearance
        if (
          d.lo - a.hi >= required ||
          d.y0 - a.y1 >= required ||
          a.y0 - d.y1 >= required ||
          (a.layer !== d.layer && a.layer !== '*' && d.layer !== '*')
        )
          continue
        let min = Infinity
        for (const [x, y] of seg)
          for (const [u, v] of edges(d.poly)) min = Math.min(min, gap(x, y, u, v))
        if ((a.pad && inside(d.poly[0], a.poly)) || (d.pad && inside(a.poly[0], d.poly))) min = 0
        min -= a.r + d.r
        if (a.net && a.net === d.net) {
          if (min <= 1e-6) root(a).parent = root(d)
        } else if (min < required)
          errors.add(
            a.name + ' / ' + d.name + ' · ' + (min <= 0 ? 'overlap' : min.toFixed(3) + ' mm')
          )
      }
    }
    // Join same-net pads/vias only when they touch the same filled island.
    for (const z of b.zones) {
      const paths = pour(b, z).map((poly) => poly.map(ip))
      const islands = paths.filter((p) => clip.Clipper.Orientation(p)),
        voids = paths.filter((p) => !clip.Clipper.Orientation(p))
      for (const island of islands) {
        let first = null
        for (const node of items) {
          if (node.net !== z.net || (node.layer !== '*' && node.layer !== z.layer)) continue
          const test = node.pad ? [[node.pad.x, node.pad.y]] : node.poly
          if (
            !test.some(
              (v) =>
                clip.Clipper.PointInPolygon(ip(v), island) &&
                !voids.some((h) => clip.Clipper.PointInPolygon(ip(v), h))
            )
          )
            continue
          if (first) root(node).parent = root(first)
          else first = node
        }
      }
    }
    for (const item of [...b.routes, ...b.vias, ...b.zones]) {
      if (!groups.has(item.net)) errors.add('Copper without assigned pins · ' + item.net)
    }
    for (const [net, nodes] of groups) {
      if (nodes.length === 1) errors.add('Single pad · ' + net)
      const seen = new Set()
      let prev
      for (const n of nodes) {
        const r = root(n)
        if (seen.has(r)) continue
        seen.add(r)
        if (prev) air.push({ net, from: prev.pad, to: n.pad })
        prev = n
      }
    }
    return { errors: [...errors], air, unassigned: pp.filter((p) => !p.net && p.n !== 'MP').length }
  }
  function file(b) {
    validate(b)
    const ls = layers(b),
      nets = [
        ...new Set(
          [...pads(b), ...b.routes, ...b.zones, ...b.vias].map((p) => p.net).filter(Boolean)
        ),
      ]
    const id = (n) => nets.indexOf(n) + 1
    const q = (s) => JSON.stringify(s)
    const pos = ([x, y]) => round(x) + ' ' + round(y)
    const out = [
      '(kicad_pcb (version 20240108) (generator "flighttrace")',
      '(general (thickness ' + b.thickness + '))',
      '(paper "A4")',
      '(layers ' +
        ls.map((l, i) => '(' + (i === ls.length - 1 ? 31 : i) + ' ' + q(l) + ' signal)').join(' ') +
        ' (35 "F.Paste" user) (37 "F.SilkS" user) (39 "F.Mask" user) (44 "Edge.Cuts" user) (49 "F.Fab" user))',
      '(setup (pad_to_mask_clearance 0))',
      '(net 0 "")',
      ...nets.map((n) => '(net ' + id(n) + ' ' + q(n) + ')'),
    ]
    for (const [a, c] of edges(b.outline))
      out.push(
        '(gr_line (start ' +
          pos(a) +
          ') (end ' +
          pos(c) +
          ') (stroke (width 0.05) (type default)) (layer "Edge.Cuts"))'
      )
    for (const h of b.holes)
      out.push(
        '(gr_circle (center ' +
          pos([h.x, h.y]) +
          ') (end ' +
          pos([h.x + h.diameter / 2, h.y]) +
          ') (stroke (width 0.05) (type default)) (fill none) (layer "Edge.Cuts"))'
      )
    for (const d of b.parts) {
      const k = library(b, d),
        rot = -90 * d.r
      out.push(
        '(footprint ' +
          q(k.fp) +
          ' (layer "F.Cu") (at ' +
          pos([d.x, d.y]) +
          ' ' +
          rot +
          ') (attr smd)',
        '(property "Reference" ' +
          q(d.ref) +
          ' (at 0 ' +
          (-k.h / 2 - 1.8) +
          ') (layer "F.Fab") (effects (font (size 0.9 0.9) (thickness 0.11))))',
        '(property "Value" ' +
          q(d.value) +
          ' (at 0 0) (layer "F.Fab") (effects (font (size 0.9 0.9) (thickness 0.1))))'
      )
      for (const [pin, x, y, w, h] of k.pads) {
        const n = d.nets[pin]
        out.push(
          '(pad ' +
            q(pin) +
            ' smd rect (at ' +
            pos([x, y]) +
            ' ' +
            rot +
            ') (size ' +
            w +
            ' ' +
            h +
            ') (layers "F.Cu" "F.Paste" "F.Mask")' +
            (n ? ' (net ' + id(n) + ' ' + q(n) + ')' : '') +
            ')'
        )
      }
      out.push(')')
    }
    for (const v of b.vias)
      out.push(
        '(via (at ' +
          pos([v.x, v.y]) +
          ') (size 0.6) (drill 0.3) (layers "F.Cu" "B.Cu") (net ' +
          id(v.net) +
          '))'
      )
    for (const t of b.routes)
      for (let j = 1; j < t.path.length; j++)
        out.push(
          '(segment (start ' +
            pos(t.path[j - 1]) +
            ') (end ' +
            pos(t.path[j]) +
            ') (width ' +
            t.width +
            ') (layer ' +
            q(t.layer) +
            ') (net ' +
            id(t.net) +
            '))'
        )
    for (const z of b.zones)
      out.push(
        '(zone (net ' +
          id(z.net) +
          ') (net_name ' +
          q(z.net) +
          ') (layer ' +
          q(z.layer) +
          ') (hatch edge 0.5) (connect_pads yes (clearance ' +
          b.clearance +
          ')) (min_thickness 0.15) (fill yes (thermal_gap 0.3) (thermal_bridge_width 0.3)) (polygon (pts ' +
          b.outline.map((p) => '(xy ' + pos(p) + ')').join(' ') +
          ')))'
      )
    return out.join('\n') + '\n)\n'
  }
  // Follow only endpoints actually landed on the moving front pads.
  // Never pull a via or a shared junction away from its original position.
  function follow(before, next) {
    if (!before.routes.length || before.parts.length !== next.parts.length) return ''
    const moved = next.parts.filter(
      (p, i) =>
        p.uid === before.parts[i].uid && ['x', 'y', 'r'].some((k) => p[k] !== before.parts[i][k])
    )
    if (moved.length !== 1) return ''
    const part = moved[0],
      old = before.parts[next.parts.indexOf(part)]
    const local = (p) => pads({ ...next, parts: [p] })
    const from = local(old),
      to = local(part),
      fixes = []
    for (const t of next.routes) {
      if (t.layer !== 'F.Cu') continue
      for (const j of [0, t.path.length - 1]) {
        const q = t.path[j],
          i = from.findIndex(
            (p) =>
              p.net === t.net && Math.abs(q[0] - p.x) <= p.w / 2 && Math.abs(q[1] - p.y) <= p.h / 2
          )
        if (i < 0 || next.vias.some((v) => dist(q, [v.x, v.y]) < 0.001)) continue
        if (
          next.routes.some(
            (r) =>
              r !== t &&
              r.layer === t.layer &&
              r.path.some((a, k) => k && pointDist(q, a, r.path[k - 1]) < 0.001)
          )
        )
          continue
        fixes.push([t, j, q])
        t.path[j] = [to[i].x, to[i].y]
      }
    }
    if (!fixes.length) return ''
    try {
      validate(next)
      const result = inspect(next)
      if (!result.errors.length && !result.air.length)
        return ' · ' + fixes.length + ' track ends followed'
    } catch {}
    for (const [t, j, q] of fixes) t.path[j] = q
    return ' · Tracks held. Review routing.'
  }
  function example() {
    const routes = browser ? ControllerRoutes : require('./data/controller-routes')
    const b = { ...demo(), ...structuredClone(routes) }
    for (const p of pads(b))
      if (!p.net && p.n !== 'MP') {
        const d = b.parts.find((d) => d.ref === p.ref)
        if ((p.ref === 'U1' && /^P[A-D]\d+$/.test(p.name)) || p.name === 'NC' || p.name === 'RESV')
          (d.openPins ??= {})[p.n] =
            p.name === 'RESV' ? 'Reserved' : p.name === 'NC' ? 'NC' : 'Unused I/O'
      }
    return b
  }
  function files(b) {
    const name = 'controller',
      pcb = file(b)
    const project = {
      meta: { filename: name + '.kicad_pro', version: 1 },
      board: {
        design_settings: {
          rules: {
            min_clearance: b.clearance,
            min_track_width: 0.15,
            min_via_diameter: 0.6,
            min_through_hole_diameter: 0.3,
            min_copper_edge_clearance: 0.5,
          },
        },
      },
      net_settings: {
        classes: [
          {
            name: 'Default',
            clearance: b.clearance,
            track_width: 0.15,
            via_diameter: 0.6,
            via_drill: 0.3,
          },
        ],
        meta: { version: 3 },
      },
    }
    const result = {
      'netlist.json': JSON.stringify(data.netlist(b, library), null, 2),
      'controller.kicad_pro': JSON.stringify(project, null, 2),
      'layout.json': JSON.stringify(b),
      'fp-lib-table':
        '(fp_lib_table (version 7) (lib (name "FlightTrace")(type "KiCad")(uri "${KIPRJMOD}/FlightTrace.pretty")(options "")(descr "Local pad maps")))',
      'README.txt':
        'Unverified engineering draft. Open controller.kicad_pro in KiCad and refill all zones. Local footprints reproduce the rectangular pad maps used here. Check land patterns, mask, paste, pin mapping, power, timing, impedance, mounting and thermal limits independently. Library data derived from KiCad Library Team under CC BY-SA 4.0 with the KiCad exception. See https://www.kicad.org/libraries/license/ .',
    }
    const cell = (s) =>
      '"' +
      String(s)
        .replace(/^([=+@-])/, "'$1")
        .replaceAll('"', '""') +
      '"'
    result['components.csv'] = [
      'Reference,Value,Source footprint,X_mm,Y_mm,Clockwise_deg',
      ...b.parts.map((d) =>
        [d.ref, cell(d.value), cell(library(b, d).fp), d.x, d.y, d.r * 90].join(',')
      ),
    ].join('\r\n')
    result['connections.csv'] = [
      'Reference,Pin,Signal,Net',
      ...pads(b).map((p) => [p.ref, cell(p.n), cell(p.name), cell(p.net)].join(',')),
    ].join('\r\n')
    let text = pcb
    const used = new Map()
    for (const d of b.parts) {
      const k = library(b, d)
      if (used.has(k.fp)) continue
      const key = k.fp.replace(/[^a-zA-Z0-9_.-]/g, '_') + '_' + (used.size + 1)
      used.set(k.fp, key)
      text = text.replaceAll(
        '(footprint ' + JSON.stringify(k.fp) + ' ',
        '(footprint "FlightTrace:' + key + '" '
      )
      result['FlightTrace.pretty/' + key + '.kicad_mod'] = [
        '(footprint "' +
          key +
          '" (version 20240108) (generator "flighttrace") (layer "F.Cu") (attr smd)',
        ...k.pads.map(
          ([n, x, y, w, h]) =>
            '(pad "' +
            n +
            '" smd rect (at ' +
            x +
            ' ' +
            y +
            ') (size ' +
            w +
            ' ' +
            h +
            ') (layers "F.Cu" "F.Paste" "F.Mask"))'
        ),
        ')',
      ].join('\n')
    }
    result['controller.kicad_pcb'] = text
    return result
  }
  return {
    model,
    follow,
    example,
    files,
    lib,
    blank,
    place,
    demo,
    pads,
    layers,
    library,
    inspect,
    capacity,
    mesh,
    validate,
    pour,
    file,
    netOK,
    round,
    dist,
    pointDist,
    gap,
    inside,
  }
})()
if (typeof module !== 'undefined') module.exports = Layout
