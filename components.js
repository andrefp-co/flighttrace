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
    Copper: 8960,
    Birch: 650,
    'Al 6061-T6': 2700,
    'Al 7075-T651': 2800,
    'Stainless 304': 7900,
    PETG: 1270,
    'LW-PLA · expanded 400': 400,
    'LW-PLA · XR 500': 500,
    'LW-PLA · expanded 650': 650,
    'PETG · XR 1150': 1150,
    'TPU · XR 1180': 1180,
    'EPP · XR 60': 60,
    'PA6-CF · 1170': 1170,
    'CFRP key · XR 1550': 1550,
    'Composite gear · XR 1560': 1560,
    'Cellular seat · XR 700': 700,
    'Gear polymer · XR 1280': 1280,
    'Foam tire · XR 180': 180,
    'Avionics shell · XR 1160': 1160,
    'Isolation pad · XR 720': 720,
    'Thermal pad · XR 1500': 1500,
    'Ref · Aggregate:Concrete-EN-C35_45': 2500,
    'Ref · Aggregate:Concrete-Generic': 2400,
    'Ref · Aggregate:Reinforcement-FIB-B500': 7850,
    'Ref · Carbon:Graphite': 1750,
    'Ref · Glass:Glass-E-GlassFibre': 2580,
    'Ref · Glass:Glass-Generic': 2520,
    'Ref · Glass:Glass-S2-GlassFibre': 2460,
    'Ref · Alloys:Invar-Generic': 8150,
    'Ref · Aluminum:AlMg3F24': 2700,
    'Ref · Aluminum:AlMgSi1F31': 2700,
    'Ref · Aluminum:AlZn4-5Mg1F35': 2700,
    'Ref · Aluminum:Aluminum-6061-T6': 2700,
    'Ref · Aluminum:Aluminum-Generic': 2700,
    'Ref · Copper:Copper-Generic': 8960,
    'Ref · Iron:Iron-Generic': 7874,
    'Ref · Steel:CalculiX-Steel': 7900,
    'Ref · Steel:Steel-15CrNi6': 7800,
    'Ref · Steel:Steel-17CrNiMo6': 7800,
    'Ref · Steel:Steel-1C22': 7800,
    'Ref · Steel:Steel-1C35': 7800,
    'Ref · Steel:Steel-1C45': 7800,
    'Ref · Steel:Steel-1C60': 7800,
    'Ref · Steel:Steel-20NiCrMo2': 7800,
    'Ref · Steel:Steel-28Mn6': 7800,
    'Ref · Steel:Steel-2C10': 7800,
    'Ref · Steel:Steel-30CrNiMo8': 7800,
    'Ref · Steel:Steel-34CrNiMo6': 7800,
    'Ref · Steel:Steel-36CrNiMo4': 7800,
    'Ref · Steel:Steel-36NiCrMo16': 7800,
    'Ref · Steel:Steel-3C15': 7800,
    'Ref · Steel:Steel-3C22': 7800,
    'Ref · Steel:Steel-3C35': 7800,
    'Ref · Steel:Steel-3V45': 7800,
    'Ref · Steel:Steel-C10': 7800,
    'Ref · Steel:Steel-C15': 7800,
    'Ref · Steel:Steel-C22E': 7800,
    'Ref · Steel:Steel-C25E': 7800,
    'Ref · Steel:Steel-C30E': 7800,
    'Ref · Steel:Steel-C40E': 7800,
    'Ref · Steel:Steel-C50E': 7800,
    'Ref · Steel:Steel-C55E': 7800,
    'Ref · Steel:Steel-C60E': 7800,
    'Ref · Steel:Steel-E295-GC': 7800,
    'Ref · Steel:Steel-E295': 7800,
    'Ref · Steel:Steel-E335-GC': 7800,
    'Ref · Steel:Steel-E335': 7800,
    'Ref · Steel:Steel-E360-GC': 7800,
    'Ref · Steel:Steel-E360': 7800,
    'Ref · Steel:Steel-EN-GJL-100': 7200,
    'Ref · Steel:Steel-EN-GJL-150': 7200,
    'Ref · Steel:Steel-EN-GJL-200': 7200,
    'Ref · Steel:Steel-EN-GJL-250': 7200,
    'Ref · Steel:Steel-EN-GJL-300': 7200,
    'Ref · Steel:Steel-EN-GJL-350': 7200,
    'Ref · Steel:Steel-EN-GJMB-350-10': 7200,
    'Ref · Steel:Steel-EN-GJMB-550-4': 7200,
    'Ref · Steel:Steel-EN-GJMB-650-2': 7200,
    'Ref · Steel:Steel-EN-GJMW-350-4': 7200,
    'Ref · Steel:Steel-EN-GJMW-360-12': 7200,
    'Ref · Steel:Steel-EN-GJMW-400-5': 7200,
    'Ref · Steel:Steel-EN-GJMW-450-7': 7200,
    'Ref · Steel:Steel-EN-GJS-400-15': 7200,
    'Ref · Steel:Steel-EN-GJS-500-7': 7200,
    'Ref · Steel:Steel-EN-GJS-600-3': 7200,
    'Ref · Steel:Steel-EN-GJS-700-2': 7200,
    'Ref · Steel:Steel-EN-GJS-800-1': 7200,
    'Ref · Steel:Steel-G16Mn5': 7800,
    'Ref · Steel:Steel-G200': 7800,
    'Ref · Steel:Steel-G20Mn5': 7800,
    'Ref · Steel:Steel-G230': 7800,
    'Ref · Steel:Steel-G260': 7800,
    'Ref · Steel:Steel-G300': 7800,
    'Ref · Steel:Steel-G30Mn5': 7800,
    'Ref · Steel:Steel-Generic': 7900,
    'Ref · Steel:Steel-S185': 7800,
    'Ref · Steel:Steel-S235JO': 7800,
    'Ref · Steel:Steel-S235JR': 7800,
    'Ref · Steel:Steel-S235JRG1': 7800,
    'Ref · Steel:Steel-S260NC': 7800,
    'Ref · Steel:Steel-S275JO': 7800,
    'Ref · Steel:Steel-S275JR': 7800,
    'Ref · Steel:Steel-S275N': 7800,
    'Ref · Steel:Steel-S335JO': 7800,
    'Ref · Steel:Steel-S335JR': 7800,
    'Ref · Steel:Steel-S335N': 7800,
    'Ref · Steel:Steel-S340MC': 7800,
    'Ref · Steel:Steel-S355J2G3': 7800,
    'Ref · Steel:Steel-S380MC': 7800,
    'Ref · Steel:Steel-S420MC': 7800,
    'Ref · Steel:Steel-S420N': 7800,
    'Ref · Steel:Steel-S460MC': 7800,
    'Ref · Steel:Steel-S460N': 7800,
    'Ref · Steel:Steel-S500MC': 7800,
    'Ref · Steel:Steel-S550MC': 7800,
    'Ref · Steel:Steel-S690MC': 7800,
    'Ref · Steel:Steel-St-37-2K': 7800,
    'Ref · Steel:Steel-St-E-255': 7800,
    'Ref · Steel:Steel-St-E-315': 7800,
    'Ref · Steel:Steel-St-E-380': 7800,
    'Ref · Steel:Steel-St-E-460': 7800,
    'Ref · Steel:Steel-St-E-500': 7800,
    'Ref · Steel:Steel-X2CrNiMoN17-13-3': 7800,
    'Ref · Steel:Steel-X2CrNiN24-4': 7800,
    'Ref · Steel:Steel-X39CrMo17-1': 7800,
    'Ref · Steel:Steel-X3CrNiMo13-14': 7800,
    'Ref · Steel:Steel-X5CrNi18-10': 7800,
    'Ref · Steel:Steel-X5CrNiMo17-12-2': 7800,
    'Ref · Steel:Steel-X6CrNiTi18-10': 7800,
    'Ref · Titanium:Ti-6Al-4V': 4430,
    'Ref · Thermoplast:ABS-Generic': 1060,
    'Ref · Thermoplast:Acrylic-Glass-Generic': 1160,
    'Ref · Thermoplast:PA6-Generic': 1150,
    'Ref · Thermoplast:PET-Generic': 1380,
    'Ref · Thermoplast:PLA-Generic': 1240,
    'Ref · Thermoplast:PP-Generic': 916,
    'Ref · Thermoplast:PTFE-Generic': 2070,
    'Ref · Thermoplast:PVC-Generic': 1380,
    'Ref · Wood:Wood-Generic': 700,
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
