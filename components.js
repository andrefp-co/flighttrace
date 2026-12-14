'use strict'
const Components = (() => {
  const densities = { Aluminum: 2700, Steel: 7850, ABS: 1040, PLA: 1240, Copper: 8960, Birch: 650 }
  // Weld identical vertices and require every edge exactly twice in reverse order.
  function volume({ points: p, index: idx }) {
    const ids = new Map(),
      edges = new Map(),
      verts = []
    for (let i = 0; i < p.length; i += 3) {
      const key = p.slice(i, i + 3).join(',')
      if (!ids.has(key)) ids.set(key, ids.size)
      verts.push(ids.get(key))
    }
    let sum = 0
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
      sum +=
        x[0] * (y[1] * z[2] - y[2] * z[1]) +
        x[1] * (y[2] * z[0] - y[0] * z[2]) +
        x[2] * (y[0] * z[1] - y[1] * z[0])
    }
    for (const reverse of edges.values()) if (!edges.has(reverse)) return null
    return Math.abs(sum) / 6 || null
  }
  const cache = new WeakMap()
  function mass(part, material) {
    if (!part.shape || !Object.hasOwn(densities, material)) return null
    if (!cache.has(part.shape)) cache.set(part.shape, volume(part.shape))
    const v = cache.get(part.shape)
    return v ? v * densities[material] * Math.abs(part.scale.reduce((a, b) => a * b, 1)) : null
  }
  function resolve(parts) {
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
        pos = solve(q).map((x, j) => x + p.delta[j])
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
      p.pos = pos
      p.mass = kg
    }
  }
  return { densities, volume, mass, resolve }
})()
if (typeof module !== 'undefined') module.exports = Components
