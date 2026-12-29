'use strict'
// FlightTrace 90. Local static elasticity on a two-bore flat XR extrusion.
// All geometry checks and all acceptance inequalities are integer arithmetic.
;(() => {
  const node = typeof module !== 'undefined' && !!module.exports
  const tetra = () =>
    node ? require('./volume89').createTetra() : globalThis.FTVolume89.createTetra()
  const format = 'FT-XR90/solid-bar/1'
  const need = (ok, s) => {
    if (!ok) throw Error(s)
  }
  const abs = (x) => (x < 0n ? -x : x)
  const max = (x, y) => (x > y ? x : y)
  const ceil = (x, y) => (x + y - 1n) / y
  const Q = 2n ** 32n,
    S = 2n ** 96n,
    S2 = S * S
  const lambda = 1200,
    mu = 800
  const q = (x) => {
    need(
      Number.isFinite(x) && Math.abs(x) <= 65536 && Number.isSafeInteger(x * Number(Q)),
      'Coordinate beyond the exact grid'
    )
    return BigInt(x * Number(Q))
  }
  const fixed = (x) => BigInt(Math.round(x * Number(S)))
  const rounded = (x) => Number(fixed(x)) / Number(S)
  function upper(x) {
    let y = Number(x)
    if (BigInt(y) < x) y += Math.abs(y) * Number.EPSILON
    need(BigInt(y) >= x, 'Bound could not be rounded outward')
    return y / Number(S)
  }
  const sub = (x, y) => x.map((v, i) => v - y[i])
  const cross = (x, y) => [
    x[1] * y[2] - x[2] * y[1],
    x[2] * y[0] - x[0] * y[2],
    x[0] * y[1] - x[1] * y[0],
  ]
  const dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2]
  const ori = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const same = (a, b) => a?.length === b.length && b.every((v, i) => v === a[i])

  // Positive planar triangles with exactly cancelling internal oriented edges
  // and the prescribed loops have multiplicity one in the domain, zero outside.
  function boundary(tris, xy, sign) {
    const edges = new Set(),
      next = new Map(),
      used = new Set()
    let twice = 0n
    for (const t of tris) {
      const ar = ori(...t.map((i) => xy[i])) * BigInt(sign)
      need(ar > 0n, 'Invalid cap triangle')
      twice += ar
      for (let j = 0; j < 3; j++) {
        const a = t[j],
          b = t[(j + 1) % 3],
          k = a * 1024 + b
        need(!edges.has(k), 'Repeated directed edge')
        edges.add(k)
        used.add(a)
      }
    }
    need(used.size === xy.length, 'Every planar vertex must occur on the cap')
    for (const k of edges) {
      const a = Math.floor(k / 1024),
        b = k % 1024
      if (!edges.has(b * 1024 + a)) {
        need(!next.has(a), 'Non-manifold cap')
        next.set(a, b)
      }
    }
    const loops = [],
      todo = new Set(next.keys())
    while (todo.size) {
      const first = todo.values().next().value,
        loop = []
      let a = first
      do {
        need(todo.delete(a), 'Open cap loop')
        loop.push(a)
        a = next.get(a)
      } while (a !== first)
      loops.push(loop)
    }
    need(loops.length === 3, 'Expected two through bores')
    return { loops, next, twice }
  }
  function mesh(pos, bands) {
    need(
      pos instanceof Float32Array &&
        pos.buffer instanceof ArrayBuffer &&
        pos.length % 9 === 0 &&
        pos.length > 0 &&
        pos.length <= 900 * 9,
      'Expected a small private two-bore surface'
    )
    need([4, 8, 12].includes(bands), 'Use 4, 8 or 12 span divisions')
    const zset = new Set()
    for (let i = 2; i < pos.length; i += 3) zset.add(pos[i])
    need(zset.size === 2, 'Expected exactly two parallel Z levels')
    const [lo, hi] = [...zset].sort((a, b) => a - b)
    const depth = q(hi) - q(lo)
    need(depth > 0n, 'Invalid thickness')
    const points = [],
      xy = [],
      map = new Map()
    const id = (x, y) => {
      const key = x + ',' + y
      if (!map.has(key)) {
        need(points.length < 320, 'Mesh exceeds vertex cap')
        map.set(key, points.length)
        points.push([x, y])
        xy.push([q(x), q(y)])
      }
      return map.get(key)
    }
    const top = [],
      bottom = [],
      seen = new Set(),
      sides = new Map()
    for (let p = 0; p < pos.length; p += 9) {
      const v = [p, p + 3, p + 6].map((i) => id(pos[i], pos[i + 1]) + (pos[i + 2] === lo ? 0 : 512))
      for (let j = 0; j < 3; j++) {
        const k = v[j] * 1024 + v[(j + 1) % 3]
        need(!seen.has(k), 'Repeated surface edge')
        seen.add(k)
      }
      const t = v.map((i) => i % 512)
      if (v.every((x) => x >= 512)) top.push(t)
      else if (v.every((x) => x < 512)) bottom.push(t)
      else {
        need(new Set(t).size === 2, 'Non-vertical wall')
        const key = Math.min(...t) * 1024 + Math.max(...t)
        const group = sides.get(key) || []
        group.push(...v)
        sides.set(key, group)
      }
    }
    for (const k of seen)
      need(seen.has((k % 1024) * 1024 + Math.floor(k / 1024)), 'Open or inconsistent shell')
    const cap = boundary(top, xy, 1),
      base = boundary(bottom, xy, -1)
    need(
      cap.next.size === xy.length &&
        base.next.size === xy.length &&
        cap.twice === base.twice &&
        sides.size === xy.length,
      'Unsupported surface topology'
    )
    for (const [a, b] of cap.next) {
      const side = sides.get(Math.min(a, b) * 1024 + Math.max(a, b))
      need(
        base.next.get(b) === a && side?.length === 6 && new Set(side).size === 4,
        'Mismatched top, bottom or side wall'
      )
    }
    const X = points.map((v) => v[0]),
      Y = points.map((v) => v[1])
    const left = Math.min(...X),
      right = Math.max(...X),
      near = Math.min(...Y),
      far = Math.max(...Y)
    const span = far - near,
      mid = Math.fround((left + right) / 2)
    const ys = Array.from({ length: bands + 1 }, (_, i) =>
      Math.fround(near + span * (1 / 8 + (3 * i) / (4 * bands)))
    )
    const old = points.length
    const outer = [
      [left, near],
      [right, near],
      [right, far],
      [left, far],
    ].map((v) => id(...v))
    need(
      points.length === old && outer.every((a, i) => cap.next.get(a) === outer[(i + 1) % 4]),
      'Expected a rectangular outer profile'
    )
    const rings = cap.loops
      .filter((t) => !t.includes(outer[0]))
      .map((t) => t.reverse())
      .sort((a, b) => Y[a[0]] - Y[b[0]])
    need(
      rings.length === 2 && rings.every((r) => r.length >= 8 && r.length <= 96),
      'Unsupported bore polygon'
    )
    const fixedNodes = new Set(rings.flat())
    const planar = []
    let twice = 0n
    const add = (a, b, c) => {
      const ar = ori(xy[a], xy[b], xy[c])
      need(ar > 0n, 'Remesh would invert a triangle')
      twice += ar
      planar.push([a, b, c])
    }
    // Fill the annular end regions, preserving the entire measured bore profile.
    for (const [end, r] of rings.entries()) {
      const s = end ? ys[bands] : near,
        t = end ? far : ys[0]
      const corners = [
        [right, s],
        [right, t],
        [left, t],
        [left, s],
      ].map((p) => id(...p))
      const m = r.length
      for (let j = 0; j < m; j++) {
        const a = r[j],
          b = r[(j + 1) % m]
        need(X[a] > left && X[a] < right && Y[a] > s && Y[a] < t, 'Bore outside the end region')
        for (const c of r)
          if (c !== a && c !== b)
            need(ori(xy[a], xy[b], xy[c]) > 0n, 'Bore must be strictly convex')
      }
      const extremes = [(i) => X[i], (i) => Y[i], (i) => -X[i], (i) => -Y[i]].map((f) => {
        const v = r.map(f),
          i = v.indexOf(Math.max(...v))
        need(v.lastIndexOf(v[i]) === i, 'Ambiguous bore support point')
        return i
      })
      need(new Set(extremes).size === 4, 'Missing cardinal bore vertex')
      let steps = 0
      for (let j = 0; j < 4; j++) {
        const k = (j + 1) % 4,
          a = corners[j],
          b = corners[k],
          v = extremes[j],
          hole = r[v]
        if (j === (end ? 3 : 1)) {
          const c = id(mid, end ? s : t)
          add(a, c, hole)
          add(c, b, hole)
        } else add(a, b, hole)
        for (let l = v; l !== extremes[k]; l = (l + 1) % m) {
          need(++steps <= m, 'Bore sequence mismatch')
          add(b, r[(l + 1) % m], r[l])
        }
      }
      need(steps === m, 'Incomplete annular patch')
    }
    const rows = ys.map((y) => [left, mid, right].map((x) => id(x, y)))
    for (let i = 0; i < bands; i++)
      for (let j = 0; j < 2; j++) {
        const a = rows[i][j],
          b = rows[i][j + 1],
          c = rows[i + 1][j + 1],
          d = rows[i + 1][j]
        if ((i + j) % 2 === 0) {
          add(a, b, c)
          add(a, c, d)
        } else {
          add(a, b, d)
          add(b, c, d)
        }
      }
    const test = boundary(planar, xy, 1)
    need(twice === cap.twice && twice === test.twice, 'Section area changed')
    for (const r of rings)
      for (let i = 0; i < r.length; i++)
        need(test.next.get(r[(i + 1) % r.length]) === r[i], 'Bore boundary changed')
    for (const [a, b] of test.next) {
      if (fixedNodes.has(a)) continue
      const [x, y] = points[a],
        [u, v] = points[b]
      need(
        (x === left && u === left && y > v) ||
          (x === right && u === right && y < v) ||
          (y === near && v === near && x < u) ||
          (y === far && v === far && x > u),
        'Outer boundary changed'
      )
    }
    const n = points.length,
      nodes = [lo, hi].flatMap((z) => points.map(([x, y]) => [x, y, z]))
    const exact = nodes.map((p) => p.map(q))
    const tets = []
    let total = 0n
    for (const tri of planar) {
      const [a, b, c] = tri.slice().sort((i, j) => i - j)
      for (const indices of [
        [a, b, c, c + n],
        [a, b, b + n, c + n],
        [a, a + n, b + n, c + n],
      ]) {
        let [o, p, r, t] = indices.map((i) => exact[i])
        const u = sub(p, o),
          v = sub(r, o),
          w = sub(t, o)
        let d = dot(u, cross(v, w))
        need(d !== 0n, 'Collapsed tetrahedron')
        if (d < 0n) {
          ;[indices[1], indices[2]] = [indices[2], indices[1]]
          d = -d
        }
        tets.push(indices)
        total += d
      }
    }
    need(total === 3n * twice * depth, 'Volume differs from original surface')
    const certificate = tetra().check({
      pos: Float32Array.from(nodes.flat()),
      cells: Uint32Array.from(tets.flat()),
    })
    need(
      certificate.cells === tets.length &&
        certificate.boundaryFaces === 2 * planar.length + 2 * test.next.size,
      'Unmatched tetrahedral faces'
    )
    let dofs = 0
    const ix = nodes.map((_, i) => (fixedNodes.has(i % n) ? -1 : (dofs += 3) - 3))
    const loads = rows[bands / 2].map((i) => ix[i + n] + 2)
    const identity = JSON.stringify([nodes, tets, ix, loads])
    return {
      nodes,
      exact,
      tets,
      ix,
      loads,
      dofs,
      identity,
      volumeMm3: certificate.volumeMm3,
      faces: certificate.boundaryFaces,
      holes: rings.map((r) => r.length),
    }
  }
  // Linear tetrahedron gradients are Q*cofactor / d. The verifier assembles a
  // rational interval enclosure directly from the Lamé bilinear form.
  const zz = (n) => Array(n).fill(0n)
  const pairs = [
    [0, 0],
    [1, 1],
    [2, 2],
    [0, 1],
    [1, 2],
    [2, 0],
  ]
  function assemble(m) {
    const n = m.dofs
    const k = Array.from({ length: n }, () => zz(n)),
      rad = Array.from({ length: n }, () => zz(n))
    const cells = []
    for (const tet of m.tets) {
      const [a, b, c, d] = tet.map((i) => m.exact[i])
      const u = sub(b, a),
        v = sub(c, a),
        w = sub(d, a),
        B = cross(v, w),
        C = cross(w, u),
        D = cross(u, v)
      const co = [B.map((b, i) => -b - C[i] - D[i]), B, C, D],
        det = dot(u, B)
      need(det > 0n, 'Invalid cell determinant')
      const den = 6n * Q * det
      const rows = []
      for (let i = 0; i < 4; i++) {
        const start = m.ix[tet[i]]
        if (start >= 0) for (let a = 0; a < 3; a++) rows.push([start + a, co[i], a])
      }
      for (const [i, g, a] of rows)
        for (const [j, h, b] of rows) {
          const num = S * (1200n * g[a] * h[b] + 800n * (g[b] * h[a] + (a === b ? dot(g, h) : 0n)))
          k[i][j] += num / den
          if (num % den !== 0n) rad[i][j]++
        }
      const op = pairs.map(([a, b]) => {
        const weights = rows.map(([i, g, e]) => [
          i,
          Q *
            ((a === b ? 1200n * g[e] : 0n) +
              800n * ((a === e ? g[b] : 0n) + (b === e ? g[a] : 0n))),
        ])
        return { weights, norm: weights.reduce((r, v) => r + abs(v[1]), 0n) }
      })
      cells.push({ det, op })
    }
    const matrix = k.map((row, i) =>
      row.map((v, j) => [j, v, rad[i][j]]).filter(([, a, b]) => a !== 0n || b !== 0n)
    )
    return { matrix, cells }
  }
  // The floating producer is separate from the integer enclosure. Assemble
  // engineering strain rows and integrate B^T D B at constant strain.
  function floating(m) {
    const n = m.dofs,
      K = Array.from({ length: n }, () => new Float64Array(n)),
      cells = []
    for (const tet of m.tets) {
      const [a, b, c, d] = tet.map((i) => m.nodes[i])
      const u = sub(b, a),
        v = sub(c, a),
        w = sub(d, a),
        A = cross(v, w),
        B = cross(w, u),
        C = cross(u, v),
        det = dot(u, A)
      const grad = [A.map((x, i) => -x - B[i] - C[i]), A, B, C].map((g) => g.map((x) => x / det))
      const columns = []
      for (const [i, p] of tet.entries()) {
        const index = m.ix[p]
        if (index < 0) continue
        const [x, y, z] = grad[i]
        columns.push(
          [index, [x, 0, 0, y, 0, z]],
          [index + 1, [0, y, 0, x, z, 0]],
          [index + 2, [0, 0, z, 0, y, x]]
        )
      }
      cells.push(columns)
      for (const [i, g] of columns) {
        const stress = hooke(g)
        for (const [j, h] of columns) {
          let value = 0
          for (let l = 0; l < 6; l++) value += stress[l] * h[l]
          K[i][j] += (value * det) / 6
        }
      }
    }
    function hooke(e) {
      const t = lambda * (e[0] + e[1] + e[2])
      return [
        t + 2 * mu * e[0],
        t + 2 * mu * e[1],
        t + 2 * mu * e[2],
        mu * e[3],
        mu * e[4],
        mu * e[5],
      ]
    }
    function stresses(x) {
      return cells.flatMap((columns) => {
        const e = Array(6).fill(0)
        for (const [i, g] of columns) for (let a = 0; a < 6; a++) e[a] += x[i] * g[a]
        return hooke(e).map(rounded)
      })
    }
    // Cholesky with pivot checks. A floating pivot alone never certifies a solve.
    for (let i = 0; i < n; i++)
      for (let j = 0; j <= i; j++) {
        let a = K[i][j]
        for (let t = 0; t < j; t++) a -= K[i][t] * K[j][t]
        if (i === j) {
          need(a > 0 && Number.isFinite(a), 'Singular or unresolved structural constraints')
          K[i][j] = Math.sqrt(a)
        } else K[i][j] = a / K[j][j]
      }
    function solve(rhs) {
      const x = Array.from(rhs)
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < i; j++) x[i] -= K[i][j] * x[j]
        x[i] /= K[i][i]
      }
      for (let i = n - 1; i >= 0; i--) {
        for (let j = i + 1; j < n; j++) x[i] -= K[j][i] * x[j]
        x[i] /= K[i][i]
      }
      return x
    }
    return { solve, stresses }
  }
  // R is merely a proposed approximate left inverse. Exact integer products
  // certify ||I-RK||_infinity < 1, including all matrix interval radii.
  function contraction(matrix, solve) {
    const n = matrix.length
    let norm = 0n,
      error = 0n
    for (let i = 0; i < n; i++) {
      const e = new Float64Array(n)
      e[i] = 1
      const row = solve(e).map(fixed)
      const diff = zz(n)
      diff[i] = S2
      let rowNorm = 0n,
        rowError = 0n
      for (let k = 0; k < n; k++) {
        const r = row[k]
        rowNorm += abs(r)
        if (!r) continue
        for (const [j, value, radius] of matrix[k]) {
          diff[j] -= r * value
          rowError += abs(r) * radius
        }
      }
      norm = max(norm, rowNorm)
      error = max(
        error,
        diff.reduce((a, b) => a + abs(b), rowError)
      )
    }
    need(error < S2, 'Could not bound the stiffness inverse')
    return { norm, gap: S2 - error, contractionBound: upper(ceil(error, S)) }
  }
  function rhs(m, loadN) {
    const b = zz(m.dofs)
    for (const i of m.loads) b[i] = -BigInt(loadN)
    return { b, den: BigInt(m.loads.length) }
  }
  function residual(matrix, x, { b, den }) {
    let worst = 0n
    const values = matrix.map((row, i) => {
      let r = b[i] * S2,
        dr = 0n
      for (const [j, k, h] of row) {
        r -= den * k * x[j]
        dr += den * h * abs(x[j])
      }
      worst = max(worst, abs(r) + dr)
      return r
    })
    return { worst, values }
  }
  function solveLoad(engine, loadN) {
    const { m, producer, matrix } = engine,
      f = rhs(m, loadN)
    const x = producer.solve(f.b.map((a) => Number(a) / Number(f.den)))
    const r = residual(matrix, x.map(fixed), f)
    const correction = producer.solve(r.values.map((v) => Number(v) / Number(S2 * f.den)))
    return x.map((a, i) => rounded(a + correction[i]))
  }
  function numbers(values, n) {
    need(Array.isArray(values) && values.length === n, 'Incorrect field size')
    return Array.from(values, (x) => {
      need(
        typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e9 && rounded(x) === x,
        'Malformed structural field'
      )
      return fixed(x)
    })
  }
  function verify(engine, loadN, claim) {
    const { m, matrix, cells, norm, gap } = engine,
      f = rhs(m, loadN)
    need(
      claim?.format === format &&
        claim.loadN === loadN &&
        claim.id === engine.id &&
        claim.mesh === m.identity,
      'Wrong mesh, support, load or occurrence'
    )
    const x = numbers(claim.displacementMm, m.dofs),
      s = numbers(claim.stressMPa, 6 * cells.length)
    const { worst } = residual(matrix, x, f)
    const dx = ceil(worst * norm, f.den * gap)
    let ds = 0n,
      j = 0
    for (const cell of cells)
      for (const row of cell.op) {
        let v = -s[j++] * cell.det
        for (const [i, a] of row.weights) v += a * x[i]
        ds = max(ds, ceil(abs(v) + dx * row.norm, cell.det))
      }
    need(
      dx * 1000000000n <= S && ds * 1000000n <= S,
      'A structural field exceeds the algebraic error budget'
    )
    return {
      displacementErrorMm: upper(dx),
      stressErrorMPa: upper(ds),
      residualN: upper(ceil(worst, f.den * S)),
      maxDisplacementMm: Number(x.reduce((a, b) => max(a, abs(b)), 0n)) / Number(S),
      maxStressMPa: Number(s.reduce((a, b) => max(a, abs(b)), 0n)) / Number(S),
    }
  }
  function prepare(id, pos, bands) {
    const snapshot = pos.slice()
    const m = mesh(snapshot, bands),
      producer = floating(m),
      check = assemble(m)
    const bound = contraction(check.matrix, producer.solve)
    return { m, producer, id, bands, snapshot, ...check, ...bound }
  }
  function create() {
    let last
    function reset() {
      last = undefined
    }
    function review(parts, options = {}, incoming) {
      try {
        const { id = 'P82', loadN = 1, bands = 8, full = false } = options
        need(
          typeof id === 'string' &&
            id.length > 0 &&
            id.length <= 80 &&
            Array.isArray(parts) &&
            parts.length <= 1024,
          'Invalid occurrence'
        )
        need(
          Number.isSafeInteger(loadN) && loadN > 0 && loadN <= 100,
          'Use an integer load from 1 to 100 N'
        )
        const found = parts.filter((g) => g.id === id)
        need(
          found.length === 1 && !found[0].edit?.omit,
          'Occurrence missing, duplicated or suppressed'
        )
        const pos = found[0].pos
        need(
          pos instanceof Float32Array && pos.buffer instanceof ArrayBuffer && pos.length <= 8100,
          'Expected a small private binary32 mesh'
        )
        const hit = !full && last?.id === id && last.bands === bands && same(pos, last.snapshot)
        const engine = hit ? last : prepare(id, pos, bands),
          { m, producer } = engine
        const method = incoming !== undefined ? 'verify' : engine.unit ? 'reconstruct' : 'solve'
        let claim = incoming,
          unit = engine.unit
        if (incoming === undefined) {
          if (!full && !unit) unit = solveLoad(engine, 1)
          const x = full ? solveLoad(engine, loadN) : unit.map((v) => rounded(loadN * v))
          claim = {
            format,
            id,
            loadN,
            mesh: m.identity,
            displacementMm: x,
            stressMPa: producer.stresses(x),
          }
        }
        const result = verify(engine, loadN, claim)
        if (method === 'solve' && !full) engine.unit = unit
        if (!full) last = engine
        return {
          status: 'pass',
          scope: 'Discrete linear equations only',
          meshConvergence: 'unverified',
          designRelease: 'hold',
          id,
          loadN,
          bands,
          method,
          setupReused: hit,
          contractionBound: engine.contractionBound,
          cells: m.tets.length,
          nodes: m.nodes.length,
          dofs: m.dofs,
          faces: m.faces,
          volumeMm3: m.volumeMm3,
          boreSegments: m.holes.slice(),
          ...result,
          claim,
        }
      } catch (e) {
        reset()
        return { status: 'hold', reason: e.message || 'Unsupported solid' }
      }
    }
    return Object.freeze({ review, reset })
  }
  const api = Object.freeze({ create })
  if (node) module.exports = api
  else globalThis.FTFem90 = api
})()
