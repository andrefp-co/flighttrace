'use strict'
const Components = (() => {
  const plyMm = { 'AS4/8552': 0.13, 'IM7/8552': 0.131 }
  const densities = {
    'AS4/8552': 1580,
    'IM7/8552': 1570,
    Aluminum: 2700,
    Steel: 7850,
    ABS: 1040,
    PLA: 1240,
    // Printed filaments. Sources and limits are in docs/REVIEW-CHECKS.md.
    ASA: 1070,
    // Fully foamed, the lightest the maker states. Less foaming weighs up to 2.5 times more.
    'LW-ASA': 430,
    Copper: 8960,
    Birch: 650,
  }
  // Weld identical vertices and require every edge exactly twice in reverse order.
  function meshProperties({ points: p, index: idx, kernelMass }) {
    const ids = new Map(),
      edges = new Map(),
      verts = []
    for (let i = 0; i < p.length; i += 3) {
      // Periodic analytic surfaces may differ by rounding at a common seam.
      const xyz = p.slice(i, i + 3)
      const key = (kernelMass ? xyz.map((x) => Math.round(x * 1e10)) : xyz).join(',')
      if (!ids.has(key)) ids.set(key, ids.size)
      verts.push(ids.get(key))
    }
    let sum = 0
    const moment = [0, 0, 0]
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]]
      for (const [j, k] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const u = verts[j],
          v = verts[k],
          key = u + ',' + v
        if (u === v || edges.has(key)) return null
        edges.set(key, v + ',' + u)
      }
      const [x, y, z] = [a, b, c].map((k) => [0, 1, 2].map((j) => p[k * 3 + j] - p[j]))
      const weight =
        x[0] * (y[1] * z[2] - y[2] * z[1]) +
        x[1] * (y[2] * z[0] - y[0] * z[2]) +
        x[2] * (y[0] * z[1] - y[1] * z[0])
      sum += weight
      for (let j = 0; j < 3; j++) moment[j] += weight * (x[j] + y[j] + z[j])
    }
    for (const reverse of edges.values()) if (!edges.has(reverse)) return null
    return sum
      ? {
          volume: Math.abs(sum) / 6,
          centroid: moment.map((x, j) => p[j] + x / (4 * sum)),
          method: 'Mesh estimate',
        }
      : null
  }
  function volume(shape) {
    return meshProperties(shape)?.volume ?? null
  }
  const cache = new WeakMap()
  function properties(part) {
    const { shape, profile } = part
    if (!shape) return null
    if (!cache.has(shape)) {
      const mesh = meshProperties(shape)
      let solid = mesh
      if (mesh && shape.kernelMass) {
        const { volume, centroid } = shape.kernelMass
        // Saved native results are in the same local frame as the mesh. Reject
        // impossible properties instead of letting a stale value move the CG.
        const lo = [Infinity, Infinity, Infinity],
          hi = [-Infinity, -Infinity, -Infinity]
        for (let i = 0; i < shape.points.length; i++) {
          const j = i % 3
          lo[j] = Math.min(lo[j], shape.points[i])
          hi[j] = Math.max(hi[j], shape.points[i])
        }
        const extent = hi.reduce((v, x, i) => v * (x - lo[i] + 0.0001), 1)
        if (
          !Number.isFinite(volume) ||
          volume <= 0 ||
          volume > extent ||
          !Array.isArray(centroid) ||
          centroid.length !== 3 ||
          !centroid.every(
            (x, i) => Number.isFinite(x) && x >= lo[i] - 0.00005 && x <= hi[i] + 0.00005
          )
        )
          throw Error('Invalid kernel mass properties. Rebuild this part.')
        solid = { volume, centroid, method: 'Solid kernel' }
      } else if (mesh && (!part.kernel || part.kernel === 'Browser')) {
        const engine = typeof module === 'undefined' ? Profiles : require('./profiles')
        solid = engine.properties(shape, profile) || mesh
      }
      cache.set(shape, solid && { ...solid, meshVolume: mesh.volume })
    }
    return cache.get(shape)
  }
  // A transform can change skin area under nonuniform scaling. Translation,
  // rotation and mirroring leave the local area weights unchanged.
  const skins = new WeakMap()
  function skinProperties(part) {
    const saved = skins.get(part.shape)
    if (saved && part.scale.every((s, i) => Math.abs(s) === saved.scale[i])) return saved
    const { points, index } = part.shape
    let area = 0
    const moment = [0, 0, 0]
    for (let k = 0; k < index.length; k += 3) {
      const ab = [],
        ac = []
      for (let j = 0; j < 3; j++) {
        const a = points[3 * index[k] + j]
        ab.push((points[3 * index[k + 1] + j] - a) * part.scale[j])
        ac.push((points[3 * index[k + 2] + j] - a) * part.scale[j])
      }
      const weight =
        0.5 *
        Math.hypot(
          ab[1] * ac[2] - ab[2] * ac[1],
          ab[2] * ac[0] - ab[0] * ac[2],
          ab[0] * ac[1] - ab[1] * ac[0]
        )
      area += weight
      for (let j = 0; j < 3; j++)
        moment[j] +=
          weight *
          (points[3 * index[k] + j] + points[3 * index[k + 1] + j] + points[3 * index[k + 2] + j])
    }
    const result = {
      area,
      centroid: area ? moment.map((x) => x / (3 * area)) : null,
      scale: part.scale.map(Math.abs),
    }
    skins.set(part.shape, result)
    return result
  }
  const surface = (part) => skinProperties(part).area
  function centroid(part) {
    if (!part.material || !part.shape) return null
    return Object.hasOwn(plyMm, part.material)
      ? skinProperties(part).centroid
      : properties(part)?.centroid
  }
  function mass(part, material) {
    if (!part.shape || !Object.hasOwn(densities, material)) return null
    if (Object.hasOwn(plyMm, material)) {
      const plies = part.plies ?? 1
      if (!Number.isInteger(plies) || plies < 1 || plies > 128)
        throw Error('Choose 1 to 128 complete plies')
      return surface(part) * plies * plyMm[material] * 0.001 * densities[material]
    }
    const v = properties(part)?.volume
    return v ? v * densities[material] * Math.abs(part.scale.reduce((a, b) => a * b, 1)) : null
  }
  function resolve(parts, bounds) {
    const ids = new Map(),
      done = new Map(),
      active = new Set(),
      plans = []
    for (const p of parts) {
      if (typeof p.uid !== 'string' || !/^[-a-zA-Z0-9]{1,64}$/.test(p.uid) || ids.has(p.uid))
        p.uid =
          globalThis.crypto.randomUUID?.() ||
          Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
      ids.set(p.uid, p)
    }
    function solve(p) {
      if (done.has(p)) return done.get(p)
      if (active.has(p)) throw Error('Circular translation constraint')
      active.add(p)
      let pos = p.pos
      if (p.datum) {
        const q = ids.get(p.datum)
        if (
          !q ||
          !Array.isArray(p.delta) ||
          p.delta.length !== 3 ||
          !p.delta.every(Number.isFinite)
        )
          throw Error('Invalid datum or offset')
        let delta = p.delta
        if (p.mateBounds !== undefined) {
          const { axis, own, reference, gap } = p.mateBounds
          if (
            ![0, 1, 2].includes(axis) ||
            ![own, reference].every((v) => ['lo', 'hi', 'center'].includes(v)) ||
            !Number.isFinite(gap)
          )
            throw Error('Invalid bounds constraint')
          if (bounds) {
            delta = [...p.delta]
            delta[axis] =
              bounds(q)[reference][axis] - q.pos[axis] - (bounds(p)[own][axis] - p.pos[axis]) + gap
            if (!Number.isFinite(delta[axis])) throw Error('Invalid constraint solution')
          }
        }
        pos = solve(q).map((x, j) => x + delta[j])
        if (pos.some((x) => Math.abs(x) > 100)) throw Error('Linked translation exceeds 100 m')
      }
      const kg = p.material ? mass(p, p.material) : p.mass
      if (kg == null || kg > 10000)
        throw Error('Use a closed oriented solid under 10,000 kg or choose manual mass.')
      active.delete(p)
      done.set(p, pos)
      plans.push({ p, pos, kg })
      return pos
    }
    parts.forEach(solve)
    for (const { p, pos, kg } of plans) {
      if (p.mateBounds && p.datum && bounds)
        p.delta = pos.map((x, j) => x - done.get(ids.get(p.datum))[j])
      p.pos = pos
      p.mass = kg
    }
  }
  return { plyMm, surface, densities, volume, properties, centroid, mass, resolve }
})()
if (typeof module !== 'undefined') module.exports = Components
