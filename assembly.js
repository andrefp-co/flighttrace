'use strict'
const Assembly = (() => {
  const Frame = typeof module === 'undefined' ? Airframe : require('./airframe')
  const types = [
    'Fuselage',
    'Canopy',
    'Wing',
    'Stabilizer',
    'Fin',
    'Propeller',
    'STEP',
    'Extrusion',
  ]
  const roles = ['Body', 'Wing', 'Tail', 'Detail']
  const rad = Math.PI / 180
  function make(type) {
    return {
      type,
      name: types[type],
      role: [0, 3, 1, 2, 0, 3, 0, 0][type],
      pos: [0, 0, 0],
      rot: [0, 0, 0],
      scale: [1, 1, 1],
      mass: [630, 35, 180, 35, 25, 25, 0, 0][type],
      offset: type === 0 ? 1.55 : 0,
      hidden: false,
    }
  }
  const initial = () => Array.from({ length: 6 }, (_, i) => make(i))
  const sub = (a, b) => a.map((x, i) => x - b[i])
  const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x]
  const unit = (a) => {
    const n = Math.hypot(...a) || 1
    return a.map((x) => x / n)
  }
  const bound = (v, a, b) => Number.isFinite(v) && v >= a && v <= b
  function check(list) {
    if (!Array.isArray(list) || list.length > 48) throw Error('Use up to 48 parts')
    let count = 0
    for (const part of list) {
      const { type, name, role, mass, pos, rot, scale, shape } = part
      if (
        !Number.isInteger(type) ||
        !types[type] ||
        !Number.isInteger(role) ||
        !roles[role] ||
        !bound(part.offset, -100, 100) ||
        !bound(mass, 0, 1e4) ||
        typeof name !== 'string' ||
        name.length > 70
      )
        throw Error('Invalid component')
      for (const [a, min, max] of [
        [pos, -100, 100],
        [rot, -360, 360],
        [scale, -100, 100],
      ])
        if (
          !Array.isArray(a) ||
          a.length !== 3 ||
          a.some((x) => !bound(x, min, max) || (a === scale && Math.abs(x) < 0.001))
        )
          throw Error('Invalid transform')
      if (part.stations) {
        const stations = part.stations
        if (
          type !== 0 ||
          !Array.isArray(stations) ||
          stations.length < 3 ||
          stations.length > 32 ||
          stations.some(
            (r, i) =>
              !Array.isArray(r) ||
              r.length !== 4 ||
              !bound(r[0], -30, 30) ||
              !bound(r[1], 0.001, 5) ||
              !bound(r[2], 0.001, 5) ||
              !bound(r[3], -10, 10) ||
              (i && r[0] <= stations[i - 1][0])
          )
        )
          throw Error('Invalid fuselage sections')
      }
      if (part.params)
        for (const [key, v] of Object.entries(part.params)) {
          if (
            !['span', 'root', 'taper', 'sweep', 'dihedral', 'thickness', 'tailSpan'].includes(
              key
            ) ||
            !bound(v, 0.0, 20)
          )
            throw Error('Invalid part dimensions')
          const api = typeof module === 'undefined' ? Aero : require('./dynamics')
          api.check({ ...api.defaults, ...part.params })
        }
      if (type >= 6) {
        const { points, index } = shape
        if (
          !Array.isArray(points) ||
          !Array.isArray(index) ||
          points.length % 3 ||
          index.length % 3 ||
          !index.length ||
          points.length > 450000 ||
          points.some((v) => !bound(v, -500, 500)) ||
          index.some((i) => !Number.isInteger(i) || i < 0 || i >= points.length / 3)
        )
          throw Error('Invalid surface')
        count += index.length / 3
      }
    }
    if (count > 40000) throw Error('Assembly exceeds 40,000 imported triangles')
    return list
  }
  function bounds(faces) {
    const lo = [Infinity, Infinity, Infinity],
      hi = lo.map((x) => -x)
    for (const f of faces)
      for (const p of f.v)
        for (let j = 0; j < 3; j++) {
          lo[j] = Math.min(lo[j], p[j])
          hi[j] = Math.max(hi[j], p[j])
        }
    return { lo, hi, center: lo.map((v, j) => (v + hi[j]) / 2), size: sub(hi, lo) }
  }
  function fromTriangles(shape) {
    const { points, index } = shape,
      vertices = [],
      faces = []
    for (let i = 0; i < points.length; i += 3) vertices.push(points.slice(i, i + 3))
    let owner = 0
    for (let j = 0; j < index.length; j += 3) {
      const [a, b, c] = index.slice(j, j + 3).map((k) => vertices[k]),
        n = unit(cross(sub(b, a), sub(c, a)))
      while (owner < shape.componentEnds?.length && j / 3 >= shape.componentEnds[owner]) owner++
      const chip =
        shape.componentEnds && j / 3 >= shape.componentStart
          ? owner
          : Math.floor((j / 3 - shape.componentStart) / 12)
      faces.push({
        ...(chip >= 0 && chip < shape.componentCount ? { chip } : {}),
        v: [a, b, c, c],
        n: [n, n, n, n],
        color:
          Number.isFinite(shape.tone) && shape.tone >= -1 && shape.tone <= 255 ? shape.tone : 213,
      })
    }
    return faces
  }
  function frame(part, pivot) {
    const [a, b, c] = part.rot.map((v) => v * rad),
      { cos, sin } = Math
    const spin = ([x, y, z]) => {
      const u = y * cos(a) - z * sin(a),
        v = z * cos(a) + y * sin(a)
      const q = x * cos(b) + v * sin(b),
        w = v * cos(b) - x * sin(b)
      return [q * cos(c) - u * sin(c), u * cos(c) + q * sin(c), w]
    }
    const P = new Map(),
      N = new Map()
    function point(v) {
      if (!P.has(v))
        P.set(
          v,
          spin(v.map((x, j) => (x - pivot[j]) * part.scale[j])).map(
            (x, j) => x + pivot[j] + part.pos[j]
          )
        )
      return P.get(v)
    }
    function norm(v) {
      if (!N.has(v)) N.set(v, unit(spin(v.map((x, j) => x / part.scale[j]))))
      return N.get(v)
    }
    return { point, norm }
  }
  function transform(part, base, id) {
    const pivot = bounds(base).center
    const { point, norm } = frame(part, pivot)
    const hub = part.type === 5 && part.rot.every((x) => x === 0) ? point([0, 2.5, 0]) : null
    const mesh = base.map((f) => ({
      chip: part.layoutLink ? f.chip : undefined,
      spin: hub,
      v: f.v.map(point),
      n: f.n.map(norm),
      color: f.color,
      part: part.type,
      id,
      label: part.name,
    }))
    // Keep bounding planes and their pivot independent of the physical CG.
    // Manual masses retain their original bounds-relative offset convention.
    if (
      part.material &&
      part.shape &&
      (typeof module !== 'undefined' || typeof Components !== 'undefined')
    ) {
      const solids = typeof module === 'undefined' ? Components : require('./components')
      const local = solids.centroid(part)
      const kg = solids.mass(part, part.material)
      if (!local || !(kg > 0 && kg <= 10000))
        throw Error('Invalid material mass. Rebuild the solid or enter a manual mass.')
      return { mesh, pivot, massCenter: point(local), massKg: kg }
    }
    return { mesh, pivot }
  }
  function build(parts, p) {
    check(parts)
    const source = Frame.mesh({ ...p, stations: null }),
      faces = [],
      components = []
    for (const [id, part] of parts.entries()) {
      const base =
        part.type < 6
          ? (part.params || part.stations
              ? Frame.mesh({ ...p, ...part.params, stations: part.stations })
              : source
            ).filter((f) => f.part === part.type)
          : fromTriangles(part.shape)
      const result = transform(part, base, id),
        box = bounds(result.mesh)
      components.push({ ...box, ...result, part })
      for (const f of result.mesh) faces.push(f)
    }
    return { components, faces }
  }
  // Integrate the union of projected triangles at the midpoint of each spanwise strip.
  function planform(faces, outline) {
    if (!faces.length) return { area: 0, span: 0, ac: 0 }
    const { lo, size } = bounds(faces),
      span = size[0],
      dx = span / 320
    if (span < 1e-6) return { area: 0, span: 0, ac: 0 }
    const strips = Array.from({ length: 320 }, () => [])
    for (const { v } of faces)
      for (const [u, b, c] of [
        [v[0], v[1], v[2]],
        [v[0], v[2], v[3]],
      ]) {
        const [a, d, e] = [u, b, c].sort((i, j) => i[0] - j[0])
        if (e[0] - a[0] < 1e-10) continue
        const begin = Math.max(0, Math.ceil((a[0] - lo[0]) / dx - 0.5)),
          end = Math.min(320, Math.ceil((e[0] - lo[0]) / dx - 0.5))
        for (let i = begin; i < end; i++) {
          const x = lo[0] + (i + 0.5) * dx
          const y = (p, q) => p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0])
          const left = y(a, e),
            right = x < d[0] ? y(a, d) : y(d, e)
          if (Number.isFinite(right)) strips[i].push([Math.min(left, right), Math.max(left, right)])
        }
      }
    let area = 0,
      moment = 0
    function add(a, b) {
      area += dx * (b - a)
      moment += dx * (b - a) * (0.75 * b + 0.25 * a)
    }
    for (const [i, strip] of strips.entries()) {
      if (!strip.length) continue
      if (outline) {
        const ends = strip.flat()
        let min = Infinity,
          max = -Infinity
        for (const v of ends) {
          min = Math.min(min, v)
          max = Math.max(max, v)
        }
        outline.push([lo[0] + (i + 0.5) * dx, min, max])
      }
      strip.sort((a, b) => a[0] - b[0])
      let [a, b] = strip[0]
      for (const [y, z] of strip) {
        if (y > b + 1e-7) {
          add(a, b)
          a = y
        }
        b = Math.max(b, z)
      }
      add(a, b)
    }
    return { area, span, ac: moment / (area || 1) }
  }
  function measure({ components }) {
    const surface = (role) =>
      planform(components.filter((c) => c.part.role === role).flatMap((c) => c.mesh))
    const wing = surface(1),
      tail = surface(2)
    let mass = 0,
      cg = 0,
      skin = 0
    for (const { part, center, mesh, massCenter, massKg } of components) {
      // The offset belongs to the part, so it turns and mirrors with it.
      const [a, b, c] = part.rot.map((v) => v * rad)
      const forward =
        Math.sign(part.scale[1]) *
        (Math.cos(a) * Math.cos(c) + Math.sin(a) * Math.sin(b) * Math.sin(c))
      const kg = massKg ?? part.mass
      mass += kg
      cg += kg * ((massCenter || center)[1] + part.offset * forward)
      if (part.role === 3) continue
      for (const f of mesh)
        for (let i = 1; i <= 2; i++)
          skin += 0.5 * Math.hypot(...cross(sub(f.v[i], f.v[0]), sub(f.v[i + 1], f.v[0])))
    }
    cg /= mass || 1
    const arm = tail.ac - wing.ac
    const share = tail.area > 0.01 && Math.abs(arm) > 0.1 ? (cg - wing.ac) / arm : 0
    return { wing, tail, mass, cg, share, skin }
  }
  function solve(metrics, p) {
    const { wing, tail, mass, cg, share, skin } = metrics
    if (wing.area < 0.25 || wing.span < 1)
      throw Error('Add a horizontal wing or assign Wing to a body.')
    if (mass < 300 || mass > 2400) throw Error('Set combined part mass between 300 and 2400 kg.')
    if (tail.area > 0.01 && (Math.abs(tail.ac - wing.ac) < 0.1 || Math.abs(share) > 0.45))
      throw Error('Review CG and tail placement. Trim exceeds the model range.')
    const area = wing.area,
      span = wing.span
    const ar = span ** 2 / area
    if (ar < 1 || ar > 45) throw Error('Wing aspect ratio must be 1 to 45.')
    const k =
      (1 - share) ** 2 / (Math.PI * p.e * ar) +
      (tail.span > 0 ? (share ** 2 * area) / (Math.PI * 0.8 * tail.span ** 2) : 0)
    const cd0 = p.cd0 + (0.0035 * (skin - 2 * area)) / area
    const max = Math.min(
      p.clmax / (1 - share),
      Math.abs(share) > 1e-6 ? (1.1 * tail.area) / (area * Math.abs(share)) : Infinity
    )
    if (cd0 <= 0 || max < 0.1) throw Error('Invalid lifting surface or drag estimate.')
    return { area, span, k, cd0, max, mass, cg, share }
  }
  // The denser mesh must rotate about the original viewport pivot. An odd
  // number of preview steps makes its bounds slightly asymmetric.
  function* exportFaces({ part, mesh, pivot }, remaining) {
    if (
      pivot &&
      part.type === 7 &&
      part.profile?.feature === 'revolve' &&
      (!part.kernel || part.kernel === 'Browser') &&
      !part.shape.kernelMass
    ) {
      const engine = typeof module === 'undefined' ? Profiles : require('./profiles')
      const refined = engine.exportRevolution(part.shape, part.profile)
      if (refined) {
        const { points, index } = refined
        if (index.length / 3 > remaining)
          throw Error('Refined STL exceeds 200,000 triangles. Export the selected part separately.')
        const { point } = frame(part, pivot)
        const vertices = []
        for (let j = 0; j < points.length; j += 3) vertices.push(point(points.slice(j, j + 3)))
        for (let j = 0; j < index.length; j += 3)
          yield { v: [vertices[index[j]], vertices[index[j + 1]], vertices[index[j + 2]]] }
        return
      }
    }
    yield* mesh
  }
  // STL is unitless. Keep the model in metres for external CFD pre-processing.
  function stl(components) {
    if (components.some((c) => c.part?.shape?.previewNote))
      throw Error(
        'Reduced board preview. Select a complete CAD part or export the board from PCB layout.'
      )
    const lines = []
    let count = 0,
      badEdges = 0
    components.forEach((component, i) => {
      const { part } = component
      const name = 'part_' + i + '_' + part.name.replace(/[^a-zA-Z0-9_]/g, '_')
      const edges = new Map(),
        triangles = []
      // Weld at the same tolerance as before, caching repeated vertices
      // instead of allocating six long coordinate strings per triangle.
      const ids = new Map(),
        vertices = new WeakMap()
      function vertex(p) {
        if (!vertices.has(p)) {
          const key = p.map((d) => d.toFixed(7)).join(',')
          if (!ids.has(key)) ids.set(key, ids.size)
          vertices.set(p, { id: ids.get(key), line: 'vertex ' + p.join(' ') })
        }
        return vertices.get(p)
      }
      let volume = 0
      for (const { v } of exportFaces(component, 200000 - count))
        for (let k = 1; k < v.length - 1; k++) {
          const a = v[0],
            b = v[k],
            c = v[k + 1]
          const normal = cross(sub(b, a), sub(c, a))
          if (Math.hypot(...normal) < 1e-14) continue
          volume += normal.reduce((t, x, j) => t + x * a[j], 0) / 6
          triangles.push([a, b, c, unit(normal)])
          for (const [u, w] of [
            [a, b],
            [b, c],
            [c, a],
          ]) {
            const x = vertex(u).id,
              y = vertex(w).id
            const key = x < y ? x + '/' + y : y + '/' + x
            const e = edges.get(key) || [0, 0]
            e[0]++
            e[1] += x < y ? 1 : -1
            edges.set(key, e)
          }
        }
      if (!triangles.length) return
      for (const [n, delta] of edges.values()) if (n !== 2 || delta !== 0) badEdges++
      lines.push('solid ' + name)
      for (const [a, b, c, n] of triangles) {
        lines.push('facet normal ' + (volume < 0 ? n.map((x) => -x) : n).join(' '), 'outer loop')
        for (const p of volume < 0 ? [a, c, b] : [a, b, c]) lines.push(vertex(p).line)
        lines.push('endloop', 'endfacet')
        count++
      }
      lines.push('endsolid ' + name)
    })
    if (!count) throw Error('Select a nonempty surface first.')
    return { text: lines.join('\n') + '\n', count, badEdges }
  }
  return { stl, make, initial, check, types, roles, build, bounds, planform, measure, solve }
})()
if (typeof module !== 'undefined') module.exports = Assembly
