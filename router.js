'use strict'
const TraceRouter = (() => {
  const L = typeof module === 'undefined' ? Layout : require('./layout')
  const xy = (p) => [p.x, p.y],
    plus = (a, v, k = 1) => [a[0] + v[0] * k, a[1] + v[1] * k],
    sub = (a, b) => plus(a, b, -1),
    unit = (a, b) => sub(b, a).map((x) => x / L.dist(a, b)),
    normal = (v) => [-v[1], v[0]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1],
    length = (pts) => pts.reduce((s, p, i) => (i ? s + L.dist(p, pts[i - 1]) : 0), 0)
  function impedance({ width, gap, h, t, er }) {
    if (
      ![width, gap, h, t, er].every(Number.isFinite) ||
      Math.min(width, gap, h, t) <= 0 ||
      er < 1 ||
      er > 20
    )
      throw Error('Enter positive dimensions and a dielectric constant between 1 and 20.')
    const single = (87 / Math.sqrt(er + 1.41)) * Math.log((5.98 * h) / (0.8 * width + t))
    if (single <= 0) throw Error('Width or copper thickness exceeds this model’s range.')
    return { single, pair: 2 * single * (1 - 0.48 * Math.exp((-0.96 * gap) / h)) }
  }
  function solve(o, target, differential) {
    if (!Number.isFinite(target) || target <= 0) throw Error('Enter a positive impedance target.')
    impedance({ ...o, width: 0.15 })
    const factor = differential ? 2 * (1 - 0.48 * Math.exp((-0.96 * o.gap) / o.h)) : 1
    const width =
      ((5.98 * o.h) / Math.exp((target * Math.sqrt(o.er + 1.41)) / (87 * factor)) - o.t) / 0.8
    if (!(width >= 0.15 && width <= 3))
      throw Error('Target needs a width outside 0.15 to 3 mm. Adjust the stackup.')
    return width
  }
  function coupon() {
    const b = L.blank()
    L.place(b, 'JST SH 2', 20, 34, { 1: 'DATA_P', 2: 'DATA_N' }, 'Input')
    L.place(b, 'JST SH 2', 20, 6, { 2: 'DATA_P', 1: 'DATA_N' }, 'Output', 2)
    b.holes.push({ x: 20, y: 20, diameter: 4 })
    return b
  }
  // Conservative keepouts, indexed in 3 mm buckets. Segment tests include corners.
  function obstacles(b, ignore, width, layer = 'F.Cu') {
    const bins = new Map(),
      margin = b.clearance + width / 2
    function cells(a, z, r, visit) {
      for (
        let i = Math.floor((Math.min(a[0], z[0]) - r) / 3);
        i <= Math.floor((Math.max(a[0], z[0]) + r) / 3);
        i++
      )
        for (
          let j = Math.floor((Math.min(a[1], z[1]) - r) / 3);
          j <= Math.floor((Math.max(a[1], z[1]) + r) / 3);
          j++
        )
          if (visit(i * 100000 + j)) return true
      return false
    }
    let count = 0
    function add(a, z, r, rect) {
      const item = { a, z, r: r - 1e-7, rect }
      cells(a, z, r, (key) => {
        if (++count > 250000) throw Error('Routing area too complex. Use manual routing.')
        if (!bins.has(key)) bins.set(key, [])
        bins.get(key).push(item)
      })
    }
    const edges = (p) => p.map((a, i) => [a, p[(i + 1) % p.length]])
    for (const [a, z] of edges(b.outline)) add(a, z, Math.max(0.5, b.clearance) + width / 2)
    for (const p of b.holes)
      add(xy(p), xy(p), p.diameter / 2 + Math.max(0.5, b.clearance) + width / 2)
    for (const v of b.vias) if (!ignore.includes(v.net)) add(xy(v), xy(v), 0.3 + margin)
    if (layer === 'F.Cu')
      for (const p of L.pads(b))
        if (!ignore.includes(p.net)) {
          const a = [p.x - p.w / 2, p.y - p.h / 2],
            z = [p.x + p.w / 2, p.y + p.h / 2]
          add(a, z, margin, edges([a, [z[0], a[1]], z, [a[0], z[1]]]))
        }
    for (const t of b.routes)
      if (t.layer === layer && !ignore.includes(t.net))
        t.path.slice(1).forEach((p, i) => add(t.path[i], p, t.width / 2 + margin))
    return (a, z) =>
      !cells(a, z, 0, (k) =>
        bins
          .get(k)
          ?.some((o) =>
            o.rect
              ? (a[0] >= o.a[0] && a[0] <= o.z[0] && a[1] >= o.a[1] && a[1] <= o.z[1]) ||
                o.rect.some(([x, y]) => L.gap(a, z, x, y) < o.r)
              : L.gap(a, z, o.a, o.z) < o.r
          )
      )
  }
  function clean(points) {
    const out = []
    for (const point of points) {
      const v = point.map(L.round)
      if (out.length && L.dist(out.at(-1), v) < 0.0001) continue
      if (out.length > 1 && dot(unit(out.at(-2), out.at(-1)), unit(out.at(-1), v)) > 0.99999999)
        out.pop()
      out.push(v)
    }
    return out
  }
  function search(start, end, clear, step) {
    const queue = [],
      best = new Map()
    function push(q) {
      let i = queue.length
      while (i && queue[(i - 1) >> 1].f > q.f) {
        queue[i] = queue[(i - 1) >> 1]
        i = (i - 1) >> 1
      }
      queue[i] = q
    }
    function pop() {
      const root = queue[0],
        last = queue.pop()
      if (queue.length) {
        let i = 0
        while (i * 2 + 1 < queue.length) {
          let j = i * 2 + 1
          if (queue[j + 1]?.f < queue[j].f) j++
          if (queue[j].f >= last.f) break
          queue[i] = queue[j]
          i = j
        }
        queue[i] = last
      }
      return root
    }
    const dirs = [
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
      [0, -1],
      [1, -1],
    ]
    push({ p: start, x: 0, y: 0, g: 0, f: 0 })
    for (let iter = 0; queue.length && iter < 22000; iter++) {
      let q = pop()
      if (q.g > best.get(q.key)) continue
      if (L.dist(q.p, end) < step * 1.6 && clear(q.p, end)) {
        const path = [end]
        for (; q; q = q.parent) path.push(q.p)
        return clean(path.reverse())
      }
      for (const d of dirs) {
        const x = q.x + d[0],
          y = q.y + d[1],
          key = x * 100000 + y,
          g = q.g + step * (Math.hypot(...d) + (q.dir && q.dir !== d ? 1.6 : 0))
        if (best.get(key) <= g) continue
        const p = plus(start, [x, y], step)
        if (!clear(q.p, p)) continue
        best.set(key, g)
        push({ p, x, y, g, key, f: g + 1.1 * L.dist(p, end), dir: d, parent: q })
      }
    }
    throw Error(
      'No clear path found within search budget. Try a narrower trace or change placement.'
    )
  }
  function offset(path, k) {
    return path.map((p, i) => {
      const a = unit(path[Math.max(0, i - 1)], path[Math.max(1, i)]),
        v = unit(path[Math.min(i, path.length - 2)], path[Math.min(i + 1, path.length - 1)])
      if (dot(a, v) < -0.01) throw Error('Tight turn. Move the endpoints or reduce pair spacing.')
      return plus(p, normal(plus(a, v)), k / (1 + dot(a, v)))
    })
  }
  function plan(board, { nets, width, gap, step = 0.2, replace = false, layer = 'F.Cu' }) {
    if (
      ![0.1, 0.2, 0.25, 0.5].includes(step) ||
      !Number.isFinite(width) ||
      width < 0.15 ||
      width > 3 ||
      !Number.isFinite(gap) ||
      gap < board.clearance ||
      gap > 3
    )
      throw Error('Minimum width 0.15 mm. Pair gap must meet board clearance.')
    if (![1, 2].includes(nets.length) || new Set(nets).size !== nets.length || nets.some((n) => !n))
      throw Error('Select distinct signals.')
    const b = structuredClone(board),
      pp = L.pads(b)
    const endpoints = nets.map((n) => {
      const pads = pp.filter((p) => p.net === n)
      if (pads.length !== 2 || b.zones.some((t) => t.net === n))
        throw Error(n + ' needs exactly two pads and no plane.')
      return pads.map(xy)
    })
    const old = b.routes.length + b.vias.length
    for (const key of ['routes', 'vias']) b[key] = b[key].filter((t) => !nets.includes(t.net))
    const removed = old - b.routes.length - b.vias.length
    if (removed && !replace)
      throw Error('Existing copper. Enable replacement to preview a reroute.')
    const pair = nets.length === 2,
      r = pair ? (gap + width) / 2 : 0
    if (!L.layers(b).includes(layer)) throw Error('Select a signal layer in this stack.')
    if (b.zones.some((z) => z.layer === layer))
      throw Error('Choose a layer without a pour to preserve the plane.')
    const vias = [],
      escapes = []
    if (layer !== 'F.Cu') {
      const delta = pair
        ? unit(plus(endpoints[0][0], endpoints[1][0]), plus(endpoints[0][1], endpoints[1][1]))
        : unit(...endpoints[0])
      if (
        pair &&
        L.dist(endpoints[0][0], endpoints[1][0]) > L.dist(endpoints[0][0], endpoints[1][1])
      ) {
        endpoints[1].reverse()
        delta.splice(
          0,
          2,
          ...unit(plus(endpoints[0][0], endpoints[1][0]), plus(endpoints[0][1], endpoints[1][1]))
        )
      }
      if (!delta.every(Number.isFinite)) throw Error('Check pad rows.')
      for (const [i, pads] of endpoints.entries()) {
        const net = nets[i]
        for (const j of [0, 1]) {
          const pad = pads[j],
            via = plus(pad, delta, j ? -1.6 : 1.6).map(L.round)
          if (!obstacles(b, [net], width)(pad, via)) throw Error('Blocked via escape on ' + net)
          if (
            L.pads(b).some(
              (p) =>
                Math.hypot(
                  Math.max(0, Math.abs(via[0] - p.x) - p.w / 2),
                  Math.max(0, Math.abs(via[1] - p.y) - p.h / 2)
                ) <
                0.3 + b.clearance - 1e-7
            )
          )
            throw Error('No room for a through via near ' + net)
          const v = { net, x: via[0], y: via[1] },
            t = { net, width, layer: 'F.Cu', path: [pad, via] }
          vias.push(v)
          escapes.push(t)
          b.vias.push(v)
          b.routes.push(t)
          pads[j] = via
        }
      }
    }
    const clear = obstacles(b, nets, width + 2 * r, layer)
    let [a, z] = endpoints[0],
      axis,
      sign
    if (pair) {
      const other = endpoints[1]
      if (L.dist(a, other[0]) > L.dist(a, other[1])) other.reverse()
      const n = unit(a, other[0])
      if (!Number.isFinite(n[0]) || dot(n, unit(z, other[1])) < 0.999)
        throw Error('Choose parallel pad rows with matching polarity.')
      sign = dot(normal(n), sub(z, a)) > 0 ? 1 : -1
      axis = normal(n).map((x) => x * sign)
      a = plus(a, sub(other[0], a), 0.5)
      z = plus(z, sub(other[1], z), 0.5)
    }
    if (!L.inside(a, b.outline) || !L.inside(z, b.outline)) throw Error('Pad outside outline.')
    const start = pair ? plus(a, axis, 1.4) : a,
      end = pair ? plus(z, axis, -1.4) : z
    if (!L.inside(start, b.outline) || !L.inside(end, b.outline)) throw Error('No room for fanout.')
    let path = search(start, end, clear, step)
    if (pair) {
      // Join a final diagonal directly to the exit axis instead of leaving a
      // fractional grid zigzag. Check the replacement corridor before use.
      const u = path.at(-3),
        v = path.at(-2)
      if (u && L.dist(v, end) < step * 1.61) {
        const side = normal(axis),
          dir = unit(u, v),
          advance = dot(sub(end, u), side) / dot(dir, side)
        if (Number.isFinite(advance) && advance > 0 && advance < L.dist(u, v) + step * 2) {
          const join = plus(u, dir, advance)
          if (dot(sub(end, join), axis) >= -0.00001 && clear(u, join) && clear(join, end))
            path[path.length - 2] = join
        }
      }
      path = clean([plus(a, axis, 0.75), ...path, plus(z, axis, -0.75)])
    }
    const routes = nets.map((net, i) => {
      const [p, q] = endpoints[i]
      const pts = pair ? clean([p, ...offset(path, (i ? -1 : 1) * sign * r), q]) : path
      const valid = obstacles(b, [net], width, layer)
      if (pts.length < 2 || pts.some((x, j) => j && !valid(pts[j - 1], x)))
        throw Error(net + ' has insufficient clearance near a pad or bend.')
      const t = { net, width, layer, path: pts }
      b.routes.push(t)
      return t
    })
    L.validate(b)
    const after = L.inspect(b),
      before = L.inspect(board)
    if (
      after.air.some((x) => nets.includes(x.net)) ||
      after.air.length > before.air.length ||
      after.errors.some((e) => !before.errors.includes(e))
    )
      throw Error('Candidate failed board checks. Existing copper retained.')
    return {
      board: b,
      routes,
      escapes,
      vias,
      removed,
      lengths: routes.map(
        (t) =>
          length(t.path) +
          escapes.filter((a) => a.net === t.net).reduce((s, a) => s + length(a.path), 0)
      ),
    }
  }
  return { solve, search, coupon, plan, impedance, obstacles }
})()
if (typeof module !== 'undefined') module.exports = TraceRouter
