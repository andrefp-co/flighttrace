'use strict'
// Profiles are in mm. Positive depth follows the omitted Cartesian axis.
const Profiles = (() => {
  const tess = typeof module === 'undefined' ? earcut : require('./vendor/earcut')
  const axes = { XY: [0, 1, 2], YZ: [1, 2, 0], XZ: [0, 2, 1] }
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6
  function intersects(a, b, c, d) {
    for (let k = 0; k < 2; k++)
      if (
        Math.max(a[k], b[k]) < Math.min(c[k], d[k]) ||
        Math.max(c[k], d[k]) < Math.min(a[k], b[k])
      )
        return false
    return cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0
  }
  function ring(list, inner) {
    if (
      !Array.isArray(list) ||
      list.length < 3 ||
      list.length > 512 ||
      !list.every(
        (q) =>
          Array.isArray(q) &&
          q.length === 2 &&
          q.every((x) => Number.isFinite(x) && Math.abs(x) <= 100000)
      )
    )
      throw Error('Use 3 to 512 valid points per outline')
    const r = list.slice()
    if (close(r[0], r.at(-1))) r.pop()
    // Collapse redundant samples before tessellation so collinear airfoil stations
    // cannot produce nearly zero-area end triangles in the STL.
    for (let i = r.length - 1; i >= 0 && r.length > 3; i--) {
      const a = r[(i + r.length - 1) % r.length],
        b = r[i],
        c = r[(i + 1) % r.length]
      if (close(a, b) || close(b, c)) throw Error('Remove duplicate points')
      if (Math.abs(cross(a, b, c)) <= 1e-10 * Math.hypot(a[0] - c[0], a[1] - c[1])) {
        if ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]) >= 0)
          throw Error('Outline doubles back')
        r.splice(i, 1)
      }
    }
    let sum = 0
    for (let i = 0; i < r.length; i++) {
      const a = r[i],
        b = r[(i + 1) % r.length]
      if (close(a, b)) throw Error('Remove duplicate points')
      sum += a[0] * b[1] - a[1] * b[0]
      for (let j = i + 2; j < r.length; j++)
        if (!(i === 0 && j === r.length - 1) && intersects(a, b, r[j], r[(j + 1) % r.length]))
          throw Error('Outline crosses itself')
    }
    if (Math.abs(sum) < 1e-7) throw Error('Outline has no area')
    if (sum > 0 === inner) r.reverse()
    return r
  }
  function inside(p, r) {
    let hit = false
    r.forEach(([x, y], i) => {
      const [a, b] = r[(i + 1) % r.length]
      if (y > p[1] !== b > p[1] && p[0] < x + ((p[1] - y) * (a - x)) / (b - y)) hit = !hit
    })
    return hit
  }
  function axisLine(q) {
    if (q.line != null) return q.line
    const i = 1 - (q.axis ?? 1),
      r = q.loops[0]
    if (!r.length) return 0
    const coords = r.map((p) => p[i]),
      min = Math.min(...coords)
    return coords.some((x, j) => x === min && coords[(j + 1) % coords.length] === min)
      ? min
      : min - (Math.max(...coords) - min) * 0.1
  }
  // Integrate the continuous sweep of the triangulated sketch. Mesh layers are
  // only for display and STL output. All input coordinates here are in mm.
  const sweeps = new WeakMap()
  function sweepProperties(q, flat, triangles, mid, line, angle) {
    const [u, v, w] = axes[q.plane]
    const spin = q.feature === 'revolve',
      axis = q.axis ?? 1,
      radial = 1 - axis
    const origin = mid.slice()
    if (spin) origin[radial] = line
    let area = 0,
      rr = 0,
      ra = 0
    const first = [0, 0]
    for (let k = 0; k < triangles.length; k += 3) {
      const p = flat[triangles[k]],
        s = flat[triangles[k + 1]],
        t = flat[triangles[k + 2]]
      const weight = Math.abs(cross(p, s, t)) / 2
      area += weight
      const sum = [0, 1].map((i) => p[i] - origin[i] + (s[i] - origin[i]) + (t[i] - origin[i]))
      for (let i = 0; i < 2; i++) first[i] += (weight * sum[i]) / 3
      if (!spin) continue
      // Integral of coordinates i*j over a triangle = area / 12 times
      // (sum(i) * sum(j) + sum(i*j)), relative to the revolution axis.
      const second = (i) =>
        (weight / 12) *
        (sum[radial] * sum[i] +
          [p, s, t].reduce((a, b) => a + (b[radial] - line) * (b[i] - origin[i]), 0))
      rr += second(radial)
      ra += second(axis)
    }
    const theta = (angle * Math.PI) / 180
    const full = Math.abs(angle) === 360
    const cos = !theta ? 1 : full ? 0 : Math.sin(theta) / theta
    const sin = !theta || full ? 0 : (1 - Math.cos(theta)) / theta
    const center = []
    let volume
    if (spin) {
      // Radius weights the swept volume. Both signed moments reverse when
      // the axis moves to the other side of the sketch.
      const radius = rr / first[radial]
      volume = Math.abs(first[radial] * theta)
      center[[u, v][axis]] = mid[axis] + ra / first[radial]
      center[[u, v][radial]] = line + radius * cos
      center[w] = q.offset + radius * sin * (axis ? -1 : 1) * (q.plane === 'XZ' ? -1 : 1)
    } else {
      const r = q.feature === 'taper' ? q.endScale / 100 : 1
      // For a linear taper, integrate s² for volume and s³ for first moments.
      const d = 1 + r + r * r
      const t = (1 + 2 * r + 3 * r * r) / (4 * d)
      const m = ((d + r * r * r) * 3) / (4 * d * area)
      volume = (area * Math.abs(q.depth) * d) / 3
      center[u] =
        mid[0] + m * (first[0] * cos - first[1] * sin) + (q.feature === 'oblique' ? q.du / 2 : 0)
      center[v] =
        mid[1] + m * (first[0] * sin + first[1] * cos) + (q.feature === 'oblique' ? q.dv / 2 : 0)
      center[w] = q.offset + q.depth * t
    }
    if (!(volume > 0) || !center.every(Number.isFinite)) throw Error('Invalid sweep volume')
    return { volume: volume / 1e9, centroid: center.map((x) => x / 1000), method: 'Profile sweep' }
  }
  function matchingProfile(shape, profile) {
    const q =
      profile.edge && profile.edge !== 'sharp' && typeof Live !== 'undefined'
        ? { ...profile, loops: Live.rounded(profile) }
        : profile
    const generated = extrude(q)
    if (
      ['points', 'index'].every(
        (key) =>
          shape[key].length === generated[key].length &&
          shape[key].every((x, i) => Math.abs(x - generated[key][i]) <= 1e-12)
      )
    ) {
      sweeps.set(shape, sweeps.get(generated))
      return q
    }
  }
  function properties(shape, profile) {
    // The WeakMap is intentionally absent from exported JSON. Recover values
    // on reload only when the original sketch still reproduces this mesh.
    if (!sweeps.has(shape) && profile) matchingProfile(shape, profile)
    return sweeps.get(shape)
  }
  // Preserve the drawn polygon. Six degrees per step gives angular volume
  // error 1 - sin(step)/step below 0.183%, even for a very dense contour.
  function exportRevolution(shape, profile) {
    if (profile?.feature !== 'revolve') return
    const q = matchingProfile(shape, profile)
    if (q && q.loops.reduce((n, r) => n + r.length, 0) > 300) return sweep(q, true)
  }
  function extrude(q) {
    return sweep(q, false)
  }
  function sweep(q, refine) {
    const { plane, loops, depth, offset, feature = 'extrude' } = q
    if (
      !Object.hasOwn(axes, plane) ||
      !Number.isFinite(depth) ||
      Math.abs(depth) < 0.01 ||
      Math.abs(depth) > 1e5 ||
      !Number.isFinite(offset) ||
      Math.abs(offset) > 1e5
    )
      throw Error('Check plane, offset and nonzero depth in mm')
    if (!Array.isArray(loops) || !loops.length || loops.length > 17)
      throw Error('Use one outside profile and up to 16 holes')
    const rings = loops.map((r, i) => ring(r, i > 0)),
      flat = rings.flat(),
      n = flat.length
    if (n > 1500) throw Error('Maximum 1500 vertices')
    const holes = []
    let start = 0
    for (const [i, r] of rings.entries()) {
      if (i) holes.push(start)
      for (const [j, s] of rings.slice(0, i).entries()) {
        if (inside(r[0], s) !== (j === 0) || inside(s[0], r))
          throw Error('Holes must be inside the profile and separate')
        for (let k = 0; k < r.length; k++)
          for (let l = 0; l < s.length; l++)
            if (intersects(r[k], r[(k + 1) % r.length], s[l], s[(l + 1) % s.length]))
              throw Error('Profiles touch or intersect')
      }
      start += r.length
    }
    const triangles = tess(
      flat.flat().map((x) => Math.round(x * 1e6)),
      holes
    )
    if (
      triangles.length !== 3 * (n - 2 + 2 * holes.length) ||
      tess.deviation(flat.flat(), holes, 2, triangles) > 1e-7
    )
      throw Error('Simplify the outline or move the holes')
    const points = [],
      index = []
    const [u, v, w] = axes[plane]
    const spin = feature === 'revolve'
    if (!['extrude', 'revolve', 'taper', 'oblique', 'twist'].includes(feature))
      throw Error('Unknown solid operation')
    const axis = q.axis ?? 1,
      radial = 1 - axis
    const line = spin ? axisLine(q) : 0
    const angle = spin || feature === 'twist' ? q.angle : 0
    if (
      (spin || feature === 'twist') &&
      (!Number.isFinite(angle) || Math.abs(angle) < 1 || Math.abs(angle) > 360)
    )
      throw Error('Use a signed angle from 1° to 360°')
    const full = spin && Math.abs(angle) === 360
    const layers = angle
      ? Math.max(
          refine ? Math.ceil(Math.abs(angle) / 6) : 1,
          Math.ceil(Math.abs(angle) / Math.max(5, 360 / Math.floor((spin ? 18000 : 9000) / n)))
        )
      : 1
    const low = [0, 1].map((i) => Math.min(...flat.map((p) => p[i])))
    const high = [0, 1].map((i) => Math.max(...flat.map((p) => p[i])))
    const mid = low.map((x, i) => (x + high[i]) / 2)
    if (spin) {
      if (![0, 1].includes(axis) || !Number.isFinite(line) || Math.abs(line) > 200000)
        throw Error('Check the axis position')
      if (line > low[radial] && line < high[radial])
        throw Error('Axis crosses the profile. Clear the position for automatic placement.')
      const r = rings[0]
      if (
        r.some(
          (p, i) =>
            p[radial] === line &&
            r[(i + 1) % r.length][radial] !== line &&
            r[(i + r.length - 1) % r.length][radial] !== line
        )
      )
        throw Error('Point contact at axis. Move the axis outside or align an entire edge.')
    }
    if (
      feature === 'taper' &&
      !(Number.isFinite(q.endScale) && q.endScale >= 1 && q.endScale <= 1000)
    )
      throw Error('End size must be 1 to 1000%')
    if (
      feature === 'oblique' &&
      ![q.du, q.dv].every((x) => Number.isFinite(x) && Math.abs(x) <= 1e5)
    )
      throw Error('Check end offsets in mm')
    // Sweep each ring with shared vertices at the seam and on the rotation axis.
    const rows = []
    for (let k = 0; k <= layers; k++) {
      if (full && k === layers) {
        rows.push(rows[0])
        break
      }
      const t = k / layers,
        theta = (t * angle * Math.PI) / 180,
        cos = Math.cos(theta),
        sin = Math.sin(theta)
      rows.push(
        flat.map((p, i) => {
          const xyz = []
          if (spin) {
            const radius = p[radial] - line
            if (k && !radius) return rows[0][i]
            xyz[[u, v][axis]] = p[axis]
            xyz[[u, v][radial]] = line + radius * cos
            xyz[w] = offset + radius * sin * (axis ? -1 : 1) * (plane === 'XZ' ? -1 : 1)
          } else {
            const s = feature === 'taper' ? 1 + t * (q.endScale / 100 - 1) : 1
            const x = p[0] - mid[0],
              y = p[1] - mid[1]
            xyz[u] = mid[0] + s * (x * cos - y * sin) + (feature === 'oblique' ? q.du * t : 0)
            xyz[v] = mid[1] + s * (x * sin + y * cos) + (feature === 'oblique' ? q.dv * t : 0)
            xyz[w] = offset + depth * t
          }
          points.push(...xyz.map((x) => x / 1000))
          return points.length / 3 - 1
        })
      )
    }
    if (!full)
      for (let i = 0; i < triangles.length; i += 3) {
        const a = triangles[i],
          b = triangles[i + 1],
          c = triangles[i + 2],
          end = rows.at(-1)
        index.push(a, c, b, end[a], end[b], end[c])
      }
    for (let k = 1; k < rows.length; k++) {
      start = 0
      for (const r of rings) {
        for (let j = 0; j < r.length; j++) {
          const a = start + j,
            b = start + ((j + 1) % r.length)
          const [prev, next] = [rows[k - 1], rows[k]]
          // Split non-planar twist faces symmetrically to avoid a signed volume bias.
          if (feature === 'twist') {
            const v = [prev[a], prev[b], next[b], next[a]],
              m = points.length / 3
            for (let j = 0; j < 3; j++)
              points.push(v.reduce((sum, i) => sum + points[i * 3 + j], 0) / 4)
            for (let j = 0; j < 4; j++) index.push(v[j], v[(j + 1) % 4], m)
            continue
          }
          if (prev[b] !== next[b]) index.push(prev[a], prev[b], next[b])
          if (prev[a] !== next[a]) index.push(prev[a], next[b], next[a])
        }
        start += r.length
      }
    }
    const flip = spin
      ? (mid[radial] - line) * angle * (axis ? -1 : 1) < 0
      : depth < 0 !== (plane === 'XZ')
    if (flip)
      for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]]
    const shape = { points, index }
    sweeps.set(shape, sweepProperties(q, flat, triangles, mid, line, angle))
    return shape
  }
  function section(mesh, plane, mm) {
    const [u, v, w] = axes[plane],
      edges = new Map(),
      nodes = new Map()
    const key = (p) => p.map((x) => Math.round(x * 1e5)).join(',')
    for (const { v: verts } of mesh)
      for (let i = 1; i < verts.length - 1; i++) {
        const t = [verts[0], verts[i], verts[i + 1]],
          pts = []
        t.forEach((a, j) => {
          const b = t[(j + 1) % 3],
            h = mm / 1000
          if (a[w] < h === b[w] < h) return
          pts.push([u, v].map((k) => 1000 * (a[k] + ((h - a[w]) * (b[k] - a[k])) / (b[w] - a[w]))))
        })
        if (pts.length !== 2 || key(pts[0]) === key(pts[1])) continue
        for (const [j, p] of pts.entries()) {
          const id = key(p)
          nodes.set(id, p)
          if (!edges.has(id)) edges.set(id, new Set())
          edges.get(id).add(key(pts[1 - j]))
        }
      }
    if (!edges.size || [...edges.values()].some((s) => s.size !== 2))
      throw Error('Choose a slice through a closed body, away from faces and edges')
    const loops = []
    while (edges.size) {
      let id = edges.keys().next().value,
        first = id,
        prev = null
      const r = []
      do {
        r.push(nodes.get(id))
        const next = [...edges.get(id)].find((x) => x !== prev)
        edges.delete(id)
        prev = id
        id = next
      } while (id !== first)
      for (let k = r.length - 1; k >= 0 && r.length > 3; k--)
        if (Math.abs(cross(r[(k + r.length - 1) % r.length], r[k], r[(k + 1) % r.length])) < 1e-7)
          r.splice(k, 1)
      loops.push(r)
    }
    const area = (r) =>
      Math.abs(r.reduce((s, p, i) => s + cross([0, 0], p, r[(i + 1) % r.length]), 0))
    return loops.sort((a, b) => area(b) - area(a))
  }
  function dxf(loops) {
    const lines = [
      0,
      'SECTION',
      2,
      'HEADER',
      9,
      '$INSUNITS',
      70,
      4,
      0,
      'ENDSEC',
      0,
      'SECTION',
      2,
      'ENTITIES',
    ]
    for (const loop of loops) {
      lines.push(
        0,
        'LWPOLYLINE',
        100,
        'AcDbEntity',
        8,
        'PROFILE',
        100,
        'AcDbPolyline',
        90,
        loop.length,
        70,
        1
      )
      for (const [x, y] of loop) lines.push(10, x, 20, y)
    }
    return [...lines, 0, 'ENDSEC', 0, 'EOF', ''].join('\n')
  }
  function dat(text, chord) {
    if (text.length > 100000 || !Number.isFinite(chord) || chord <= 0)
      throw Error('Check chord and coordinate file')
    const lines = text
      .split(/\r?\n/)
      .map((s) => s.split('#')[0].trim())
      .filter(Boolean)
    // A name such as "20-32C AIRFOIL" starts with a digit, so test for two numbers.
    const first = (lines[0] || '').split(/[\s,]+/)
    if (first.length !== 2 || first.some((v) => !Number.isFinite(Number(v)))) lines.shift()
    const pts = lines.map((l) => l.split(/[\s,]+/).map(Number))
    if (pts.some((r) => r.length !== 2 || r.some((v) => !Number.isFinite(v))))
      throw Error('Expected X Y coordinates')
    let outline = pts
    const [m, n] = pts[0] || []
    if (m > 2 && n > 2 && Number.isInteger(m) && Number.isInteger(n) && m + n === pts.length - 1) {
      const upper = pts.slice(1, 1 + m).reverse(),
        lower = pts.slice(1 + m)
      if (close(upper.at(-1), lower[0])) lower.shift()
      outline = upper.concat(lower)
    }
    if (outline.some((a) => a.some((v) => Math.abs(v) > 2)))
      throw Error('Use normalized chord coordinates')
    return ring(
      outline.map((q) => q.map((v) => v * chord)),
      false
    )
  }
  return { axisLine, extrude, exportRevolution, properties, section, dxf, dat }
})()
if (typeof module !== 'undefined') module.exports = Profiles
