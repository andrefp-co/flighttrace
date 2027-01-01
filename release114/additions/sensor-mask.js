'use strict'
// Which directions of a sensor's field of view are blocked by the aircraft itself.
// Rays leave the sensor origin over a grid of azimuth and elevation and are tested against
// triangle meshes. Geometry only: no beam width, diffraction, multipath or transparent parts.
// See docs/REVIEW-CHECKS.md for the angle convention and the worked checks.
;(() => {
  const fail = (reason) => ({ ok: false, reason })
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ]
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const unit = (a) => {
    const m = Math.hypot(a[0], a[1], a[2])
    return m > 0 ? [a[0] / m, a[1] / m, a[2] / m] : null
  }
  // Distance along the ray to a triangle, or Infinity. Moller and Trumbore.
  function hit(o, d, T, t) {
    const e1x = T[t + 3] - T[t],
      e1y = T[t + 4] - T[t + 1],
      e1z = T[t + 5] - T[t + 2],
      e2x = T[t + 6] - T[t],
      e2y = T[t + 7] - T[t + 1],
      e2z = T[t + 8] - T[t + 2]
    const px = d[1] * e2z - d[2] * e2y,
      py = d[2] * e2x - d[0] * e2z,
      pz = d[0] * e2y - d[1] * e2x
    const det = e1x * px + e1y * py + e1z * pz
    if (Math.abs(det) < 1e-18) return Infinity
    const inv = 1 / det,
      sx = o[0] - T[t],
      sy = o[1] - T[t + 1],
      sz = o[2] - T[t + 2]
    const u = (sx * px + sy * py + sz * pz) * inv
    if (u < 0 || u > 1) return Infinity
    const qx = sy * e1z - sz * e1y,
      qy = sz * e1x - sx * e1z,
      qz = sx * e1y - sy * e1x
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv
    if (v < 0 || u + v > 1) return Infinity
    const range = (e2x * qx + e2y * qy + e2z * qz) * inv
    return range > 0 ? range : Infinity
  }
  // Bounding volume tree over triangles, split at the median of the longest axis.
  function tree(T, owner) {
    const count = T.length / 9
    const order = Int32Array.from({ length: count }, (_, i) => i)
    const centre = new Float64Array(count * 3)
    for (let i = 0; i < count; i++)
      for (let a = 0; a < 3; a++)
        centre[i * 3 + a] = (T[i * 9 + a] + T[i * 9 + 3 + a] + T[i * 9 + 6 + a]) / 3
    const nodes = []
    function build(start, end) {
      const lo = [Infinity, Infinity, Infinity],
        hi = [-Infinity, -Infinity, -Infinity]
      for (let k = start; k < end; k++) {
        const t = order[k] * 9
        for (let j = 0; j < 9; j++) {
          const a = j % 3,
            value = T[t + j]
          if (value < lo[a]) lo[a] = value
          if (value > hi[a]) hi[a] = value
        }
      }
      const node = { lo, hi, start, end, left: -1, right: -1 }
      const id = nodes.push(node) - 1
      if (end - start > 8) {
        const axis = [0, 1, 2].reduce(
          (best, a) => (hi[a] - lo[a] > hi[best] - lo[best] ? a : best),
          0
        )
        const part = Array.from(order.subarray(start, end)).sort(
          (p, q) => centre[p * 3 + axis] - centre[q * 3 + axis]
        )
        order.set(part, start)
        const mid = (start + end) >> 1
        node.left = build(start, mid)
        node.right = build(mid, end)
      }
      return id
    }
    if (count) build(0, count)
    // Nearest hit within the range limits. Returns the range and the mesh it belongs to.
    function nearest(o, d, near, far) {
      let best = far,
        mesh = -1
      if (!count) return { range: Infinity, mesh }
      const inv = [1 / d[0], 1 / d[1], 1 / d[2]]
      const stack = [0]
      while (stack.length) {
        const node = nodes[stack.pop()]
        let t0 = 0,
          t1 = best
        for (let a = 0; a < 3 && t0 <= t1; a++) {
          let p = (node.lo[a] - o[a]) * inv[a],
            q = (node.hi[a] - o[a]) * inv[a]
          if (p > q) [p, q] = [q, p]
          // A ray parallel to a slab and outside it yields NaN or an empty interval.
          if (Number.isNaN(p) || Number.isNaN(q)) {
            if (o[a] < node.lo[a] || o[a] > node.hi[a]) t0 = Infinity
            continue
          }
          if (p > t0) t0 = p
          if (q < t1) t1 = q
        }
        if (t0 > t1) continue
        if (node.left < 0) {
          for (let k = node.start; k < node.end; k++) {
            const range = hit(o, d, T, order[k] * 9)
            if (range >= near && range < best) {
              best = range
              mesh = owner[order[k]]
            }
          }
        } else stack.push(node.left, node.right)
      }
      return { range: mesh < 0 ? Infinity : best, mesh }
    }
    return { nearest, count }
  }
  function axis(list, name) {
    if (!Array.isArray(list) || list.length !== 3 || !list.every(Number.isFinite))
      throw Error(name + ' must be [min, max, step] in degrees.')
    const [lo, hi, step] = list
    if (!(step > 0) || hi < lo || (hi - lo) / step > 2000)
      throw Error(name + ' needs min <= max, a positive step and at most 2000 steps.')
    const out = []
    for (let i = 0; lo + i * step <= hi + 1e-9; i++) out.push(lo + i * step)
    return out
  }
  function clearHalfAngle(az, nearestBlocked) {
    const inside = az.map(Math.abs).filter((a) => a < nearestBlocked)
    return inside.length ? Math.max(...inside) : null
  }
  function compute(x) {
    if (!x || typeof x !== 'object') return fail('Expected an object of inputs.')
    let az, el
    try {
      az = axis(x.azDeg, 'azDeg')
      el = axis(x.elDeg, 'elDeg')
    } catch (e) {
      return fail(e.message)
    }
    const origin = x.originM
    if (!Array.isArray(origin) || origin.length !== 3 || !origin.every(Number.isFinite))
      return fail('originM must be [x, y, z] in metres.')
    const forward = unit(x.forward || []),
      rightIn = unit(x.right || [])
    if (!forward || !rightIn || Math.abs(dot(forward, rightIn)) > 1e-6)
      return fail('forward and right must be perpendicular direction vectors.')
    // Elevation is positive toward forward x right. In a forward, right, down body frame
    // with forward along the nose and right along the right wing, that is down.
    const up = cross(forward, rightIn)
    const near = x.minRangeM ?? 0,
      far = x.maxRangeM ?? Infinity
    if (!(near >= 0) || !(far > near)) return fail('Check minRangeM and maxRangeM.')
    if (!Array.isArray(x.meshes) || !x.meshes.length) return fail('List at least one mesh.')
    let total = 0
    for (const m of x.meshes) {
      if (!m || !m.points || !m.index || m.index.length % 3 || m.points.length % 3)
        return fail('Each mesh needs points [x, y, z, ...] in metres and a triangle index.')
      total += m.index.length / 3
    }
    if (total > 2000000) return fail('At most 2,000,000 triangles.')
    const T = new Float64Array(total * 9),
      owner = new Int32Array(total)
    let cursor = 0
    for (let k = 0; k < x.meshes.length; k++) {
      const { points, index } = x.meshes[k]
      for (let i = 0; i < index.length; i++) {
        const p = index[i] * 3
        if (!(p >= 0 && p + 2 < points.length)) return fail('A triangle index is out of range.')
        for (let a = 0; a < 3; a++) {
          const value = points[p + a]
          if (!Number.isFinite(value)) return fail('A mesh point is not a finite number.')
          T[cursor * 3 + a] = value
        }
        if (i % 3 === 2) owner[(cursor - 2) / 3] = k
        cursor++
      }
    }
    const bvh = tree(T, owner)
    const rad = Math.PI / 180
    const names = x.meshes.map((m, i) => String(m.name ?? i + 1))
    const counts = names.map(() => 0)
    const grid = []
    let blocked = 0,
      nearestBlocked = Infinity
    const rows = el.map((e) => {
      const cells = new Int32Array(az.length)
      const intervals = []
      let open = null
      az.forEach((a, i) => {
        const ce = Math.cos(e * rad),
          se = Math.sin(e * rad),
          ca = Math.cos(a * rad),
          sa = Math.sin(a * rad)
        const d = [0, 1, 2].map((j) => ce * ca * forward[j] + ce * sa * rightIn[j] + se * up[j])
        const found = bvh.nearest(origin, d, near, far)
        if (found.mesh >= 0) {
          cells[i] = found.mesh + 1
          counts[found.mesh]++
          blocked++
          nearestBlocked = Math.min(nearestBlocked, Math.abs(a))
          if (open === null) open = a
        }
        if ((found.mesh < 0 || i === az.length - 1) && open !== null) {
          intervals.push([open, found.mesh < 0 ? az[i - 1] : a])
          open = null
        }
      })
      grid.push(cells)
      return { elDeg: e, blockedDeg: intervals }
    })
    const rays = az.length * el.length
    return {
      ok: true,
      rays,
      triangles: total,
      blocked,
      blockedPct: (100 * blocked) / rays,
      byMesh: Object.fromEntries(names.map((name, i) => [name, counts[i]])),
      // Largest sampled azimuth, taken symmetrically about boresight, inside which no ray is
      // blocked at any elevation. Null when no sampled azimuth is clear on both sides.
      clearHalfAngleDeg: clearHalfAngle(az, nearestBlocked),
      rows,
      grid,
      notes: ['Geometry only, from the stated origin. A finite beam is wider than a ray.'],
    }
  }
  // The same view with and without the meshes marked added: true.
  function compare(x) {
    if (!x || !Array.isArray(x.meshes)) return fail('List at least one mesh.')
    const base = x.meshes.filter((m) => !m?.added)
    if (!base.length || base.length === x.meshes.length)
      return fail('Mark the new parts with added: true and leave the existing airframe unmarked.')
    const before = compute({ ...x, meshes: base })
    if (!before.ok) return before
    const after = compute(x)
    if (!after.ok) return after
    let newly = 0
    after.grid.forEach((cells, j) =>
      cells.forEach((cell, i) => {
        if (cell && !before.grid[j][i]) newly++
      })
    )
    return {
      ok: true,
      rays: after.rays,
      blockedBefore: before.blocked,
      blockedAfter: after.blocked,
      newlyBlocked: newly,
      newlyBlockedPct: (100 * newly) / after.rays,
      clearHalfAngleBeforeDeg: before.clearHalfAngleDeg,
      clearHalfAngleAfterDeg: after.clearHalfAngleDeg,
      before,
      after,
      notes: after.notes,
    }
  }
  // Triangles from an STL file, binary or ASCII. scale converts file units to metres.
  function fromStl(data, scale = 1) {
    const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data))
    if (!(scale > 0)) throw Error('scale must be positive.')
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const points = []
    const count = bytes.length >= 84 ? view.getUint32(80, true) : -1
    if (count >= 0 && bytes.length === 84 + 50 * count) {
      for (let t = 0; t < count; t++)
        for (let k = 0; k < 9; k++)
          points.push(view.getFloat32(84 + 50 * t + 12 + 4 * k, true) * scale)
    } else {
      const text = new TextDecoder().decode(bytes)
      for (const m of text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g))
        points.push(+m[1] * scale, +m[2] * scale, +m[3] * scale)
    }
    if (!points.length || points.length % 9 || !points.every(Number.isFinite))
      throw Error('Expected an STL file with whole triangles.')
    return { points, index: Array.from({ length: points.length / 3 }, (_, i) => i) }
  }
  // Body frame in millimetres, X aft, Y right, Z up. Only rays in the
  // downward scan sector enter this index. No angular lookup approximation.
  function downward(meshes, origin, housing) {
    const triangles=[], ids=[], names=[]
    for(const m of meshes){
      if(m.id===housing)continue
      const v=m.pos, index=names.push(m.id)-1
      // Exact rejection by a conservative bounding box enclosing the scan cone.
      for(let t=0;t<v.length;t+=9){
        const z=origin[2]-Math.min(v[t+2],v[t+5],v[t+8])
        if(z<=0 || Math.max(v[t],v[t+3],v[t+6])<origin[0] ||
           Math.min(v[t],v[t+3],v[t+6])>origin[0]+z ||
           Math.max(v[t+1],v[t+4],v[t+7])<origin[1]-z ||
           Math.min(v[t+1],v[t+4],v[t+7])>origin[1]+z)continue
        for(let i=0;i<9;i++)triangles.push(v[t+i])
        ids.push(index)
      }
    }
    const index=tree(triangles,ids)
    return (az,el)=>{
      const d=[Math.sin(el),Math.sin(az)*Math.cos(el),-Math.cos(az)*Math.cos(el)]
      const hit=index.nearest(origin,d,1e-4,Infinity)
      return hit.mesh<0?null:names[hit.mesh]
    }
  }
  const api = Object.freeze({ compute, compare, fromStl, downward })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  if (typeof globalThis !== 'undefined') globalThis.SensorMask = api
})()
