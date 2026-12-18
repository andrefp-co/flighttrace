'use strict'
const BoardData = (() => {
  const list = (b) => [...b.routes, ...b.vias, ...b.zones]
  const uuid = () =>
    [...crypto.getRandomValues(new Uint32Array(4))]
      .map((n) => n.toString(16).padStart(8, '0'))
      .join('')
  function identify(b) {
    for (const p of b.parts) p.uid ??= uuid()
    return b
  }
  function packageMesh(meshes, name) {
    const points = [],
      index = [],
      lo = [Infinity, Infinity, Infinity],
      hi = lo.map(() => -Infinity)
    for (const mesh of meshes) {
      const base = points.length / 3
      if (index.length + mesh.index.length > 30000)
        throw Error('Simplify STEP to 10,000 triangles per component.')
      for (const v of mesh.index) index.push(base + v)
      for (const m of mesh.points) {
        const i = points.length % 3
        lo[i] = Math.min(lo[i], m)
        hi[i] = Math.max(hi[i], m)
        points.push(m)
      }
    }
    const origin = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]]
    return {
      name: name.slice(0, 120),
      points: points.map((m, i) => +((m - origin[i % 3]) * 1000).toFixed(5)),
      index,
    }
  }
  function validate(b) {
    const seen = new Set()
    for (const d of b.parts) {
      if (
        d.openPins &&
        (typeof d.openPins !== 'object' ||
          Array.isArray(d.openPins) ||
          Object.entries(d.openPins).some(
            ([n, s]) => !/^\d+$/.test(n) || !['NC', 'Reserved', 'Unused I/O'].includes(s)
          ))
      )
        throw Error('Invalid open pin status')
      if (d.uid !== undefined) {
        if (typeof d.uid !== 'string' || !/^[\w-]{1,64}$/.test(d.uid) || seen.has(d.uid))
          throw Error('Duplicate or invalid component identity')
        seen.add(d.uid)
      }
      if (
        d.symbol !== undefined &&
        (!Array.isArray(d.symbol) ||
          d.symbol.length !== 2 ||
          !d.symbol.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6))
      )
        throw Error('Invalid schematic position')
    }
  }
  function names(b) {
    return [
      ...new Set([...b.parts.flatMap((d) => Object.values(d.nets)), ...list(b).map((t) => t.net)]),
    ].sort()
  }
  function rename(b, from, to) {
    if (!names(b).includes(from) || !to) throw Error('Select an existing net and give it a name')
    if (names(b).includes(to))
      throw Error('That net already exists. Reassign individual pins to join nets.')
    for (const d of b.parts)
      for (const pin of Object.keys(d.nets)) if (d.nets[pin] === from) d.nets[pin] = to
    for (const t of list(b)) if (t.net === from) t.net = to
  }
  function wire(b, a, z, name) {
    const read = ([i, n]) => b.parts[i].nets[n]
    if (a[0] === z[0] && a[1] === z[1]) throw Error('Choose a different pin')
    if (read(a) && read(z) && read(a) !== read(z))
      throw Error('Pins belong to different nets. Edit a pin assignment first.')
    let net = read(a) || read(z) || name
    if (!net) {
      let j = 1
      const used = new Set(names(b))
      while (used.has('N' + j)) j++
      net = 'N' + j
    }
    for (const [i, n] of [a, z]) b.parts[i].nets[n] = net
    return net
  }
  function netlist(b, lib) {
    const nets = new Map(names(b).map((n) => [n, []]))
    const components = b.parts.map((d) => {
      const k = lib(b, d)
      const pins = [...new Set(k.pads.map((a) => a[0]))].map((pin) => {
        const net = d.nets[pin] || null
        if (net) nets.get(net).push({ uid: d.uid, ref: d.ref, pin })
        return {
          pin,
          ...(!net && d.openPins?.[pin] ? { intent: d.openPins[pin] } : {}),
          signal: k.pins[pin] || pin,
          net,
        }
      })
      return { uid: d.uid, ref: d.ref, value: d.value, footprint: k.fp, pins }
    })
    return {
      format: 'FlightTrace-netlist-1',
      components,
      nets: [...nets].map(([name, nodes]) => ({ name, nodes })),
    }
  }
  function compare(a, b) {
    const rows = []
    const delta = (ref, field, x, y, uid) => {
      if (JSON.stringify(x) !== JSON.stringify(y))
        rows.push({ ref, field, before: x ?? null, after: y ?? null, uid })
    }
    const map = (s) => new Map(s.parts.map((d) => [d.uid || d.ref, d]))
    const prev = map(a),
      now = map(b)
    for (const [key, p] of prev) {
      const d = now.get(key)
      if (!d) {
        delta(p.ref, 'Removed', p.value, null)
        continue
      }
      for (const field of ['ref', 'value', 'kind', 'x', 'y', 'r', 'height', 'symbol'])
        delta(d.ref, field, p[field], d[field], d.uid)
      if (JSON.stringify(p.model3d) !== JSON.stringify(d.model3d))
        rows.push({
          ref: d.ref,
          field: 'STEP geometry',
          before: p.model3d?.name ?? null,
          after: d.model3d?.name ?? null,
          uid: d.uid,
        })
      delta(d.ref, 'Open pins', p.openPins, d.openPins, d.uid)
      for (const n of new Set([...Object.keys(p.nets), ...Object.keys(d.nets)]))
        delta(d.ref, 'Pin ' + n, p.nets[n], d.nets[n], d.uid)
    }
    for (const [key, d] of now) if (!prev.has(key)) delta(d.ref, 'Added', null, d.value, d.uid)
    for (const field of [
      'outline',
      'holes',
      'layers',
      'thickness',
      'clearance',
      'zones',
      'traceStudy',
      'catalog',
    ])
      delta('Board', field, a[field], b[field])
    for (const field of ['routes', 'vias']) {
      const group = (s) => {
        const m = new Map()
        for (const t of s[field]) {
          const k = t.net + ' ' + (t.layer || '')
          if (!m.has(k)) m.set(k, [])
          m.get(k).push(t)
        }
        return m
      }
      const left = group(a),
        right = group(b)
      for (const k of new Set([...left.keys(), ...right.keys()]))
        delta(k, field, left.get(k), right.get(k))
    }
    return rows
  }
  return { packageMesh, identify, validate, wire, rename, names, netlist, compare }
})()
if (typeof module !== 'undefined') module.exports = BoardData
