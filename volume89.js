'use strict'
// Independent local volume checks for oriented binary32 triangle soups in mm.
// Two different quantities are deliberately kept separate. The signed surface
// integral describes enclosed material under the closed-solid assumption.
// The outer tetrahedra partition a conservative grid envelope per part.
;(() => {
  const issued = new WeakSet()
  const format = 'SWORT-XR-volume/1'
  function need(ok, reason) {
    if (!ok) throw Error('Volume review: ' + reason)
  }

  // Freudenthal triangulation. Each neighboring cube uses the same lower-to-upper
  // face diagonal. The vertex bits are local x,y,z. Swap two vertices for odd
  // permutations so all six determinants are +1.
  const simplexes = [
    [0, 1, 3, 7],
    [0, 5, 1, 7],
    [0, 3, 2, 7],
    [0, 2, 6, 7],
    [0, 4, 5, 7],
    [0, 6, 4, 7],
  ]
  const xyz = (u) => [u & 1, (u >> 1) & 1, u >> 2]
  function checkTemplate() {
    const faces = new Map()
    for (const t of simplexes) {
      const [o, a, b, c] = t.map(xyz)
      need(
        o.every((x) => x === 0),
        'wrong cube anchor'
      )
      const det =
        a[0] * (b[1] * c[2] - b[2] * c[1]) +
        a[1] * (b[2] * c[0] - b[0] * c[2]) +
        a[2] * (b[0] * c[1] - b[1] * c[0])
      need(det === 1, 'inverted tetrahedron')
      for (let j = 0; j < 4; j++) {
        const key = t
          .filter((_, i) => i !== j)
          .sort()
          .join('')
        faces.set(key, 1 + (faces.get(key) || 0))
      }
    }
    let external = 0,
      internal = 0
    for (const [f, n] of faces) {
      const [a, b, c] = Array.from(f, Number)
      const same = (a & b & c) | (~(a | b | c) & 7)
      if (same) {
        need(n === 1, 'overlap on cube face')
        const delta = same & -same
        const across = [a ^ delta, b ^ delta, c ^ delta].sort().join('')
        need(faces.get(across) === 1, 'inconsistent interface')
        external++
      } else {
        need(n === 2, 'unpaired internal face')
        internal++
      }
    }
    need(internal === 6 && external === 12, 'tetrahedron count')
  }
  checkTemplate()

  function equal(a, b) {
    if (!a || !b || a.length !== b.length) return false
    if (typeof Buffer !== 'undefined' && Buffer.compare) {
      return (
        Buffer.compare(
          Buffer.from(a.buffer, a.byteOffset, a.byteLength),
          Buffer.from(b.buffer, b.byteOffset, b.byteLength)
        ) === 0
      )
    }
    const x = new Uint32Array(a.buffer, a.byteOffset, a.length),
      y = new Uint32Array(b.buffer, b.byteOffset, b.length)
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false
    return true
  }
  function inputs(parts) {
    need(
      Array.isArray(parts) && parts.length > 0 && parts.length <= 512,
      'expected 1–512 occurrences'
    )
    const seen = new Set(),
      rows = []
    let count = 0
    for (const p of parts) {
      const id = p?.id,
        omit = p?.edit?.omit
      need(
        typeof id === 'string' && id.length > 0 && id.length <= 160 && !seen.has(id),
        'invalid or duplicate ID'
      )
      seen.add(id)
      need(omit === true || omit === false || omit === undefined, 'invalid suppression')
      if (omit) continue
      const v = p.pos
      need(
        v instanceof Float32Array &&
          v.buffer instanceof ArrayBuffer &&
          v.length >= 36 &&
          v.length % 9 === 0,
        id + ' needs private binary32 triangles'
      )
      count += v.length / 9
      need(count <= 2000000 && v.length <= 1800000, 'triangle budget exceeded')
      rows.push({ id, v })
    }
    need(rows.length, 'empty assembly')
    return rows
  }

  // A closed, consistently wound mesh must have one mate in the opposite
  // direction for every edge. Vertex IDs use all 96 coordinate bits after
  // canonicalizing signed zero. The map key is not a fuzzy spatial hash.
  function* inspect(id, v, h, budget) {
    const before = budget.raster
    const bits = new Uint32Array(v.buffer, v.byteOffset, v.length)
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity]
    let exponent = 254
    for (let i = 0; i < v.length; i++) {
      const k = i % 3,
        f = v[i]
      need(Math.abs(f) <= 1e6, 'non-finite or out-of-range coordinate')
      if (f < min[k]) min[k] = f
      if (f > max[k]) max[k] = f
      if (f !== 0) exponent = Math.min(exponent, Math.max(0, ((bits[i] >>> 23) & 255) - 1))
    }
    need(
      max.every((m, i) => m > min[i]),
      id + ' has a flat bound'
    )
    const base = min.map((n) => Math.floor(n / h) || 0)
    const dims = max.map((n, i) => Math.ceil(n / h) - base[i])
    const [nx, ny, nz] = dims
    const total = nx * ny * nz
    budget.boxes += total
    need(dims.every((n) => n > 0 && n <= 1024) && budget.boxes <= 3000000, 'grid budget exceeded')
    function intervals(n) {
      return { lo: new Int32Array(n).fill(2147483647), hi: new Int32Array(n).fill(-1) }
    }
    const alongX = intervals(ny * nz),
      alongY = intervals(nx * nz),
      alongZ = intervals(nx * ny)
    function raster(line, lo, hi, a, b, c, d, width) {
      for (let row = c; row <= d; row++) {
        const end = row * width + b
        for (let k = row * width + a; k <= end; k++) {
          if (lo < line.lo[k]) line.lo[k] = lo
          if (hi > line.hi[k]) line.hi[k] = hi
        }
      }
    }
    let six = 0n,
      flux = 0n
    const ids = new Map(),
      x = [],
      y = [],
      z = [],
      edges = new Map()
    function scalar(n) {
      const e = (n >>> 23) & 255,
        f = n & 8388607
      if (!e && !f) return 0n
      const value = BigInt(e ? 8388608 + f : f) << BigInt((e ? e - 1 : 0) - exponent)
      return n >>> 31 ? -value : value
    }
    function vertex(i) {
      const a = v[i] === 0 ? 0 : bits[i],
        b = v[i + 1] === 0 ? 0 : bits[i + 1],
        c = v[i + 2] === 0 ? 0 : bits[i + 2]
      const key = (BigInt(a) << 64n) | (BigInt(b) << 32n) | BigInt(c)
      let j = ids.get(key)
      if (j !== undefined) return j
      j = ids.size
      ids.set(key, j)
      x.push(scalar(a))
      y.push(scalar(b))
      z.push(scalar(c))
      return j
    }
    const edgeScale = v.length / 3
    function edge(a, b) {
      const key = Math.min(a, b) * edgeScale + Math.max(a, b),
        direction = a < b ? 1 : -1
      const prior = edges.get(key)
      if (prior === undefined) edges.set(key, direction)
      else if (prior === -direction) edges.set(key, 0)
      else throw Error('Volume review: ' + id + ' has inconsistent winding or a non-manifold edge')
    }
    const index = (n, k) => Math.min(dims[k] - 1, Math.floor(n / h) - base[k])
    let pending = 0
    for (let i = 0; i < v.length; i += 9) {
      const a = vertex(i),
        b = vertex(i + 3),
        c = vertex(i + 6)
      need(a !== b && b !== c && a !== c, 'collapsed edge')
      edge(a, b)
      edge(b, c)
      edge(c, a)
      const X1 = x[b] - x[a],
        Y1 = y[b] - y[a],
        Z1 = z[b] - z[a],
        X2 = x[c] - x[a],
        Y2 = y[c] - y[a],
        Z2 = z[c] - z[a]
      const X = Y1 * Z2 - Y2 * Z1,
        Y = Z1 * X2 - Z2 * X1,
        Z = X1 * Y2 - X2 * Y1
      need(X !== 0n || Y !== 0n || Z !== 0n, 'collinear triangle')
      // Oriented boundary fan vs the x-only divergence identity.
      six += x[a] * X + y[a] * Y + z[a] * Z
      flux += (x[a] + x[b] + x[c]) * X
      const x0 = index(Math.min(v[i], v[i + 3], v[i + 6]), 0),
        x1 = index(Math.max(v[i], v[i + 3], v[i + 6]), 0),
        y0 = index(Math.min(v[i + 1], v[i + 4], v[i + 7]), 1),
        y1 = index(Math.max(v[i + 1], v[i + 4], v[i + 7]), 1),
        z0 = index(Math.min(v[i + 2], v[i + 5], v[i + 8]), 2),
        z1 = index(Math.max(v[i + 2], v[i + 5], v[i + 8]), 2)
      const dx = x1 - x0 + 1,
        dy = y1 - y0 + 1,
        dz = z1 - z0 + 1
      const work = dx * dy + dx * dz + dy * dz
      budget.raster += work
      pending += work
      need(budget.raster <= 120000000, 'projection budget exceeded')
      raster(alongX, x0, x1, y0, y1, z0, z1, ny)
      raster(alongY, y0, y1, x0, x1, z0, z1, nx)
      raster(alongZ, z0, z1, x0, x1, y0, y1, nx)
      if (i % 18432 === 0 || pending > 250000) {
        pending = 0
        yield
      }
    }
    for (const n of edges.values()) need(n === 0, 'unpaired boundary edge')
    need(six > 0n && six === flux, id + ' signed volume or flux check failed')
    const raw = six << BigInt(3 * exponent)
    // Conservative outer solid. Every interior point has boundary intersections
    // on both sides of all three coordinate axes. The projection rectangles
    // over-cover each triangle, so intersecting these three fills retains it.
    const mask = new Uint8Array(Math.ceil(total / 8))
    let voxels = 0
    for (let k = 0; k < nz; k++) {
      for (let j = 0; j < ny; j++) {
        const ix = k * ny + j
        for (let i = alongX.lo[ix]; i <= alongX.hi[ix]; i++) {
          const iy = k * nx + i,
            iz = j * nx + i
          if (j < alongY.lo[iy] || j > alongY.hi[iy] || k < alongZ.lo[iz] || k > alongZ.hi[iz])
            continue
          const q = ix * nx + i
          mask[q >> 3] |= 1 << (q & 7)
          voxels++
        }
      }
      if (k % 32 === 31) yield
    }
    const envelope = voxels * h * h * h
    need(raw <= BigInt(envelope) * 6n * (1n << 447n), 'signed volume exceeds enclosure')
    const hex = Array.from(mask, (n) => n.toString(16).padStart(2, '0')).join('')
    const result = Object.freeze({
      id,
      triangles: v.length / 9,
      base: Object.freeze(base),
      dims: Object.freeze(dims),
      min: Object.freeze(min.map((n) => n || 0)),
      max: Object.freeze(max.map((n) => n || 0)),
      sixVolume447: raw.toString(16),
      voxels,
      hex,
    })
    return { v, raw, result, boxes: total, raster: budget.raster - before, cells: voxels * 6 }
  }
  function identical(a, b) {
    if (Object.is(a, b)) return true
    if (
      !a ||
      !b ||
      typeof a !== 'object' ||
      typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)
    )
      return false
    const keys = Object.keys(a)
    if (keys.length !== Object.keys(b).length || (Array.isArray(a) && a.length !== b.length))
      return false
    return keys.every((k) => Object.hasOwn(b, k) && identical(a[k], b[k]))
  }
  function create({ gridMm = 8 } = {}) {
    need([1, 2, 4, 8, 16, 32].includes(gridMm), 'unsupported grid pitch')
    let previous,
      epoch = 0
    function reset() {
      previous = undefined
      epoch++
    }
    function* review(parts, requested, options = {}) {
      const stamp = ++epoch
      const prior = previous,
        rows = inputs(parts),
        next = new Map(),
        changed = []
      const budget = { boxes: 0, raster: 0 }
      let total = 0n,
        cells = 0,
        checkedCells = 0,
        triangles = 0,
        checkedTriangles = 0
      for (const { id, v } of rows) {
        const old = prior?.get(id)
        const hit = old && equal(v, old.v)
        const block = hit ? old : yield* inspect(id, new Float32Array(v), gridMm, budget)
        if (hit) {
          budget.boxes += block.boxes
          budget.raster += block.raster
          need(budget.raster <= 120000000, 'projection budget exceeded')
          need(budget.boxes <= 3000000, 'grid budget exceeded')
        } else {
          changed.push(id)
          checkedTriangles += block.result.triangles
          checkedCells += block.cells
        }
        total += block.raw
        triangles += block.result.triangles
        cells += block.cells
        next.set(id, block)
        options.onProgress?.(next.size, rows.length)
        yield
      }
      if (prior) for (const id of prior.keys()) if (!next.has(id)) changed.push(id)
      const claim = Object.freeze({
        format,
        gridMm,
        parts: Object.freeze(Array.from(next.values(), (row) => row.result)),
      })
      if (requested !== undefined)
        need(identical(claim, requested), 'envelope or volume witness mismatch')
      if (options.async) {
        const final = inputs(parts)
        need(
          final.length === rows.length &&
            final.every(({ id, v }, i) => rows[i].id === id && equal(v, next.get(id).v)),
          'inputs changed during review'
        )
      }
      need(!options.signal?.aborted && epoch === stamp, 'cancelled or superseded')
      previous = next
      const receipt = Object.freeze({
        status: 'pass',
        baseline: !prior,
        changed: Object.freeze(changed),
        parts: next.size,
        triangles,
        checkedTriangles,
        reusedTriangles: triangles - checkedTriangles,
        cells,
        checkedCells,
        reusedCells: cells - checkedCells,
        volumeMm3: Number(total) / 2 ** 447 / 6,
        envelopeMm3: (cells / 6) * gridMm ** 3,
        gridMm,
        claim,
      })
      issued.add(receipt)
      return receipt
    }
    function check(parts, claim) {
      const iter = review(parts, claim)
      let row
      do {
        row = iter.next()
      } while (!row.done)
      return row.value
    }
    async function checkAsync(parts, { claim, signal, onProgress } = {}) {
      const iter = review(parts, claim, { async: true, signal, onProgress })
      const expected = epoch + 1
      let end = performance.now() + 8,
        started = false
      for (;;) {
        need(!signal?.aborted && (!started || epoch === expected), 'cancelled or superseded')
        started = true
        const row = iter.next()
        if (row.done) return row.value
        if (performance.now() >= end) {
          await new Promise((resolve) => setTimeout(resolve, 4))
          end = performance.now() + 8
        }
      }
    }
    return Object.freeze({ check, checkAsync, reset })
  }
  // Deterministic expansion for a checked result. No incoming coordinates or
  // connectivity are executed, and invalid supplied claims never reach this API.
  function* tetrahedra(receipt, id) {
    const claim = receipt?.claim
    need(issued.has(receipt) && claim.format === format, 'expected a checked receipt')
    const block = claim.parts.find((p) => p.id === id)
    need(block, 'unknown occurrence')
    const [nx, ny, nz] = block.dims,
      h = claim.gridMm
    for (let q = 0; q < nx * ny * nz; q++) {
      const p = (q >> 3) * 2
      if (!(parseInt(block.hex.slice(p, p + 2), 16) & (1 << (q & 7)))) continue
      const cell = [q % nx, Math.floor(q / nx) % ny, Math.floor(q / (nx * ny))]
      for (const t of simplexes)
        yield t.map((u) => xyz(u).map((offset, k) => (offset + block.base[k] + cell[k]) * h))
    }
  }
  // Materialize one of the checked outer grids as ordinary indexed tetrahedra.
  function indexed(receipt, id) {
    need(issued.has(receipt), 'expected a checked receipt')
    const block = receipt.claim.parts.find((p) => p.id === id)
    need(block && block.voxels * 6 <= 600000, 'export one supported occurrence')
    const vertices = [],
      cells = [],
      index = new Map()
    for (const tet of tetrahedra(receipt, id))
      for (const v of tet) {
        const key = v.join(',')
        if (!index.has(key)) {
          need(index.size < 200000, 'node budget exceeded')
          index.set(key, index.size)
          vertices.push(...v)
        }
        cells.push(index.get(key))
      }
    return { pos: Float32Array.from(vertices), cells: Uint32Array.from(cells) }
  }
  // Direct verification for arbitrary supplied 4-node linear tetrahedra. The
  // determinant test uses exact integers for every finite binary32 coordinate.
  // Face incidence and an independent boundary-flux identity check the whole mesh.
  function createTetra() {
    let prior
    function reset() {
      prior = undefined
    }
    function tuple(bits, i) {
      const out = []
      for (let k = 0; k < 3; k++) {
        const n = bits[i * 3 + k],
          e = (n >>> 23) & 255,
          f = n & 8388607
        need(e !== 255, 'non-finite tet vertex')
        const t = e ? BigInt(f + 8388608) << BigInt(e - 1) : BigInt(f)
        out.push(n >>> 31 ? -t : t)
      }
      return out
    }
    const det = (a, b, c) =>
      a[0] * (b[1] * c[2] - b[2] * c[1]) +
      a[1] * (b[2] * c[0] - b[0] * c[2]) +
      a[2] * (b[0] * c[1] - b[1] * c[0])
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    function topology(cells, n) {
      const faces = new Map()
      function face(a, b, c) {
        const lo = Math.min(a, b, c),
          hi = Math.max(a, b, c),
          mid = a + b + c - lo - hi
        const key = (lo * n + mid) * n + hi
        const dir = ((a > b) + (a > c) + (b > c)) % 2
        const old = faces.get(key)
        if (old === undefined) faces.set(key, [a, b, c, dir])
        else {
          need(old && old[3] !== dir, 'non-manifold or inconsistently oriented shared face')
          faces.set(key, null)
        }
      }
      const used = new Uint8Array(n)
      for (let i = 0; i < cells.length; i += 4) {
        const a = cells[i],
          b = cells[i + 1],
          c = cells[i + 2],
          d = cells[i + 3]
        need(Math.max(a, b, c, d) < n && new Set([a, b, c, d]).size === 4, 'invalid tet node index')
        used[a] = used[b] = used[c] = used[d] = 1
        face(b, c, d)
        face(a, d, c)
        face(a, b, d)
        face(a, c, b)
      }
      need(
        used.every((x) => x === 1),
        'unused tet node'
      )
      const outer = []
      for (const f of faces.values()) if (f) outer.push(f)
      return outer
    }
    function check(mesh, requested) {
      const v = mesh?.pos,
        idx = mesh?.cells
      need(
        v instanceof Float32Array &&
          v.buffer instanceof ArrayBuffer &&
          v.length % 3 === 0 &&
          v.length >= 12 &&
          v.length <= 600000,
        'expected private binary32 nodes'
      )
      need(
        idx instanceof Uint32Array &&
          idx.buffer instanceof ArrayBuffer &&
          idx.length % 4 === 0 &&
          idx.length > 0 &&
          idx.length <= 2400000,
        'expected private uint32 tetrahedra'
      )
      const n = v.length / 3,
        m = idx.length / 4
      const same = prior && prior.bits.length === v.length && equal(prior.indices, idx)
      const indices = same ? prior.indices : new Uint32Array(idx)
      const outer = same ? prior.outer : topology(indices, n)
      const bits = new Uint32Array(new Float32Array(v).buffer)
      const pos = new Array(n),
        changed = new Uint8Array(n)
      for (let i = 0; i < n; i++) {
        const j = i * 3
        const stable =
          same &&
          bits[j] === prior.bits[j] &&
          bits[j + 1] === prior.bits[j + 1] &&
          bits[j + 2] === prior.bits[j + 2]
        changed[i] = stable ? 0 : 1
        pos[i] = stable ? prior.pos[i] : tuple(bits, i)
      }
      const values = [],
        determinants = []
      let sum = 0n,
        checkedCells = 0
      for (let i = 0; i < m; i++) {
        const a = indices[i * 4],
          b = indices[i * 4 + 1],
          c = indices[i * 4 + 2],
          d = indices[i * 4 + 3]
        let w, label
        if (!same || changed[a] || changed[b] || changed[c] || changed[d]) {
          checkedCells++
          w = det(sub(pos[b], pos[a]), sub(pos[c], pos[a]), sub(pos[d], pos[a]))
          need(w > 0n, 'collapsed or inverted tetrahedron ' + i)
          label = w.toString(16)
        } else {
          w = prior.values[i]
          label = prior.determinants[i]
        }
        values.push(w)
        determinants.push(label)
        sum += w
      }
      let flux = 0n
      const contributions = []
      for (const [a, b, c] of outer) {
        const term =
          !same || changed[a] || changed[b] || changed[c]
            ? det(pos[a], pos[b], pos[c])
            : prior.contributions[contributions.length]
        contributions.push(term)
        flux += term
      }
      need(flux === sum, 'tetrahedral volume does not match oriented boundary')
      const claim = Object.freeze({
        format: 'SWORT-tet4/1',
        nodes: n,
        cells: m,
        boundaryFaces: outer.length,
        sixVolume447: sum.toString(16),
        determinants447: Object.freeze(determinants),
      })
      if (requested !== undefined) need(identical(claim, requested), 'tetrahedral witness mismatch')
      prior = { indices, outer, bits, pos, values, determinants, contributions }
      return Object.freeze({
        status: 'pass',
        baseline: !same,
        checkedCells,
        reusedCells: m - checkedCells,
        cells: m,
        nodes: n,
        boundaryFaces: outer.length,
        volumeMm3: Number(sum) / 2 ** 447 / 6,
        claim,
      })
    }
    return Object.freeze({ check, reset })
  }
  const api = Object.freeze({ create, tetrahedra, indexed, createTetra })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else globalThis.FTVolume89 = api
})()
