'use strict'
// FlightTrace 88. Independent binary64 section review. No calls to the
// section producer, trust in its part list, or access to its cached outputs.
;(() => {
  const blockSize = 128 * 9
  const same = Object.is
  function fail(reason) {
    throw Error('Geometry review: ' + reason)
  }

  function positions(part) {
    const omit = part.edit?.omit
    if (omit === true) return null
    if (omit !== false && omit !== undefined) fail('invalid omit flag')
    let v = part.pos
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; ++i) if (!Number.isFinite(v[i])) fail('invalid coordinate')
      v = Float64Array.from(v)
    }
    if (
      !(v instanceof Float32Array || v instanceof Float64Array) ||
      !(v.buffer instanceof ArrayBuffer) ||
      v.length === 0 ||
      v.length % 9
    )
      fail('expected complete, private xyz triangles')
    return v
  }

  // Check the exact bytes of each live view, even with the same object ID.
  // Comparisons include signed zero and the high word of each binary64.
  function equalRange(a, b, start, end) {
    const bytes = (end - start) * a.BYTES_PER_ELEMENT
    const offset = start * a.BYTES_PER_ELEMENT
    if (typeof Buffer !== 'undefined' && Buffer.compare && Buffer.from) {
      return (
        Buffer.compare(
          Buffer.from(a.buffer, a.byteOffset + offset, bytes),
          Buffer.from(b.buffer, b.byteOffset + offset, bytes)
        ) === 0
      )
    }
    const left = new Uint32Array(a.buffer, a.byteOffset + offset, bytes / 4)
    const right = new Uint32Array(b.buffer, b.byteOffset + offset, bytes / 4)
    let i = 0
    for (; i + 3 < left.length; i += 4) {
      const a = (left[i] ^ right[i]) | (left[i + 1] ^ right[i + 1])
      const b = (left[i + 2] ^ right[i + 2]) | (left[i + 3] ^ right[i + 3])
      if (a | b) return false
    }
    for (; i < left.length; ++i) if (left[i] !== right[i]) return false
    return true
  }

  // Bits denote vertices strictly above the station. A nontrivial mask
  // selects two directed edges in the assembly's original winding order.
  const edges = [null, [0, 6], [0, 3], [3, 6], [3, 6], [0, 3], [0, 6], null]
  function intersect(v, begin, end, y) {
    const result = []
    for (let i = begin; i < end; i += 9) {
      for (let j = 0; j < 9; j++) if (!Number.isFinite(v[i + j])) fail('non-finite coordinate')
      const mask = (v[i + 1] > y) | ((v[i + 4] > y) << 1) | ((v[i + 7] > y) << 2)
      const pair = edges[mask]
      if (!pair) continue
      for (const k of pair) {
        const a = i + k
        const b = k === 6 ? i : a + 3
        const dy = v[b + 1] - v[a + 1]
        if (!Number.isFinite(dy)) fail('edge overflow')
        const t = (y - v[a + 1]) / dy
        const x = v[a] + t * (v[b] - v[a])
        const z = v[a + 2] + t * (v[b + 2] - v[a + 2])
        if (!Number.isFinite(x) || !Number.isFinite(z)) fail('intersection overflow')
        result.push(x, z)
      }
    }
    return result.length ? result : null
  }

  function inspect(v, prev, y, stats) {
    const canCompare =
      prev && v.length === prev.pos.length && v.BYTES_PER_ELEMENT === prev.pos.BYTES_PER_ELEMENT
    if (canCompare && equalRange(v, prev.pos, 0, v.length)) return prev
    // All saved positions are private. Only replace a trusted snapshot once
    // the complete candidate output has passed validation.
    const pos = v instanceof Float32Array ? new Float32Array(v) : new Float64Array(v)
    const hits = []
    let size = 0
    for (let i = 0; i < pos.length; i += blockSize) {
      const end = Math.min(i + blockSize, pos.length)
      let points
      if (canCompare && equalRange(pos, prev.pos, i, end)) {
        points = prev.hits[hits.length]
      } else {
        points = intersect(pos, i, end, y)
        stats.scannedTriangles += (end - i) / 9
      }
      hits.push(points)
      if (points) size += points.length
    }
    return { pos, hits, size }
  }

  function exact(a, b, field) {
    if (!same(a, b)) fail('mismatched ' + field)
  }
  function shape(a, n, field) {
    if (!Array.isArray(a) || a.length !== n) fail('invalid ' + field)
  }
  function validate(section, y, parts, active, last) {
    if (!section || Object.keys(section).length !== 7) fail('unexpected section fields')
    exact(section.sectionYmm, y, 'station')
    exact(section.parts, parts, 'assembly size')
    shape(section.ids, active.length, 'contributors')
    let xmin = Infinity,
      xmax = -Infinity,
      zmin = Infinity,
      zmax = -Infinity,
      n = 0
    const ids = []
    for (const [id, block] of active) {
      exact(section.ids[ids.length], id, 'contributor or order')
      ids.push(id)
      n += block.size
      for (const points of block.hits) {
        if (!points) continue
        for (let i = 0; i < points.length; i += 2) {
          xmin = Math.min(xmin, points[i])
          xmax = Math.max(xmax, points[i])
          zmin = Math.min(zmin, points[i + 1])
          zmax = Math.max(zmax, points[i + 1])
        }
      }
    }
    const chord = xmax - xmin,
      mid = (zmin + zmax) / 2
    if (!(chord > 0) || !Number.isFinite(chord) || !Number.isFinite(mid))
      fail('missing section or invalid dimensions')
    exact(section.x0, xmin, 'origin')
    exact(section.chordMm, chord, 'chord')
    exact(section.midZmm, mid, 'vertical datum')
    shape(section.segments, n / 4, 'segment count')
    let identical =
      !!last &&
      same(last.y, y) &&
      parts === last.parts &&
      same(last.xmin, xmin) &&
      same(last.chord, chord) &&
      same(last.mid, mid) &&
      last.values.length === n &&
      last.ids.length === ids.length &&
      ids.every((id, i) => id === last.ids[i])
    const values = new Float64Array(n)
    let index = 0
    for (const [, block] of active) {
      for (const points of block.hits) {
        if (!points) continue
        for (let i = 0; i < points.length; i += 4) {
          const segment = section.segments[index / 4]
          shape(segment, 2, 'segment')
          for (let j = 0; j !== 2; ++j) {
            const point = segment[j]
            shape(point, 2, 'point')
            const x = (points[i + 2 * j] - xmin) / chord
            const z = (points[i + 2 * j + 1] - mid) / chord
            if (!Number.isFinite(x) || !Number.isFinite(z)) fail('normalization overflow')
            exact(point[0], x, 'segment X')
            exact(point[1], z, 'segment Z')
            identical = identical && same(x, last.values[index]) && same(z, last.values[index + 1])
            values[index++] = x
            values[index++] = z
          }
        }
      }
    }
    return { parts, y, ids, xmin, chord, mid, values, identical }
  }

  function create() {
    let prior
    function reset() {
      prior = undefined
    }
    function verify(parts, section, y = 350.5) {
      if (!Array.isArray(parts) || !parts.length || !Number.isFinite(y)) fail('assembly or plane')
      const previous = prior && same(y, prior.y) ? prior.records : undefined
      const records = new Map(),
        active = [],
        changed = []
      const stats = { totalTriangles: 0, scannedTriangles: 0 }
      for (const part of parts) {
        const id = part?.id
        if (typeof id !== 'string' || !id || records.has(id)) fail('invalid or duplicate ID')
        const v = positions(part)
        const old = previous?.get(id)
        const block = v ? inspect(v, old, y, stats) : null
        if (block !== old) changed.push(id)
        records.set(id, block)
        if (v) stats.totalTriangles += v.length / 9
        if (block?.size) active.push([id, block])
      }
      if (previous) for (const id of previous.keys()) if (!records.has(id)) changed.push(id)
      const result = validate(section, y, parts.length, active, prior)
      prior = { ...result, records }
      return Object.freeze({
        status: 'pass',
        baseline: !previous,
        changed: Object.freeze(changed),
        ...stats,
        reusedTriangles: stats.totalTriangles - stats.scannedTriangles,
        coordinates: result.values.length,
        segments: result.values.length / 4,
        sectionChanged: !result.identical,
      })
    }
    return Object.freeze({ verify, reset })
  }
  const api = Object.freeze({ create })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else globalThis.FTGeometry88 = api
})()
