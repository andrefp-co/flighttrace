'use strict'
// One world-space cut through unindexed xyz triangles, in millimetres.
// This index knows nothing about loads, boundary conditions or flight approval.
// Reuse applies only to the immutable geometric output of this operation.
;(() => {
  const freeze = Object.freeze
  function check(ok, reason) {
    if (!ok) throw new Error('Section: ' + reason)
  }
  function inputs(parts, y) {
    check(Array.isArray(parts) && parts.length, 'expected an assembly')
    check(Number.isFinite(y), 'non-finite station')
    const seen = new Set()
    return parts.map((p) => {
      const id = p?.id
      check(typeof id === 'string' && id.length && !seen.has(id), 'invalid or duplicate part ID')
      seen.add(id)
      const omit = p.edit?.omit
      check(omit === undefined || typeof omit === 'boolean', id + ' invalid omission')
      if (omit) return { id, v: null }
      let v = p.pos
      if (Array.isArray(v)) {
        for (let i = 0; i < v.length; ++i) check(Number.isFinite(v[i]), 'non-finite coordinate')
        v = Float64Array.from(v)
      }
      check(
        (v instanceof Float32Array || v instanceof Float64Array) &&
          v.buffer instanceof ArrayBuffer &&
          v.length > 0 &&
          v.length % 9 === 0,
        id + ' needs private, complete xyz triangles'
      )
      return { id, v }
    })
  }
  // Always compare real positions, even if the object, edit label or bounds have
  // not changed. Bytewise equality distinguishes signed zero. No hash collisions.
  function equal(a, b) {
    if (!a || a.BYTES_PER_ELEMENT !== b.BYTES_PER_ELEMENT || a.length !== b.length) return false
    if (typeof Buffer !== 'undefined' && typeof Buffer.compare === 'function') {
      return (
        Buffer.compare(
          Buffer.from(a.buffer, a.byteOffset, a.byteLength),
          Buffer.from(b.buffer, b.byteOffset, b.byteLength)
        ) === 0
      )
    }
    const u = new Uint32Array(a.buffer, a.byteOffset, a.byteLength / 4)
    const v = new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4)
    let i = 0
    for (; i + 3 < u.length; i += 4) {
      const ab = (u[i] ^ v[i]) | (u[i + 1] ^ v[i + 1])
      const cd = (u[i + 2] ^ v[i + 2]) | (u[i + 3] ^ v[i + 3])
      if (ab | cd) return false
    }
    for (; i < u.length; i++) if (u[i] !== v[i]) return false
    return true
  }
  // Each consumer receives an opaque identity. The vertex copy stays private
  // and is shared across properties and section checks. Always compare bytes
  // again on a subsequent call, even for identical mutable view objects.
  const snapshots = new WeakMap()
  function record(v) {
    const old = snapshots.get(v)
    if (old && equal(old.pos, v)) return old
    const pos = v instanceof Float32Array ? new Float32Array(v) : new Float64Array(v)
    const entry = { pos, token: freeze({}) }
    snapshots.set(v, entry)
    return entry
  }
  function identity(v) {
    if (
      !(v instanceof Float32Array || v instanceof Float64Array) ||
      !(v.buffer instanceof ArrayBuffer) ||
      !v.length
    )
      return null
    return record(v).token
  }
  // Private strip inputs consist only of scalars, arrays and typed vectors.
  // Never infer a projection hit from a claimed edit direction.
  function sameStrip(a, b) {
    if (Object.is(a, b)) return true
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
    if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) {
      if (a.constructor !== b.constructor || !ArrayBuffer.isView(b)) return false
      if (!(a instanceof Float32Array || a instanceof Float64Array)) return false
      return equal(a, b)
    }
    const proto = Object.getPrototypeOf(a)
    if (proto !== Object.getPrototypeOf(b)) return false
    if (proto !== Object.prototype && proto !== Array.prototype) return false
    const keys = Reflect.ownKeys(a)
    if (keys.length !== Reflect.ownKeys(b).length) return false
    for (const k of keys) {
      if (!Object.hasOwn(b, k) || !sameStrip(a[k], b[k])) return false
    }
    return true
  }
  function bounds(v) {
    let lo = Infinity,
      hi = -Infinity
    for (let i = 0; i < v.length; i += 3) {
      const y = v[i + 1]
      if (!Number.isFinite(v[i]) || !Number.isFinite(y) || !Number.isFinite(v[i + 2]))
        throw new Error('Section: non-finite coordinate')
      if (y < lo) lo = y
      if (y > hi) hi = y
    }
    return { lo, hi }
  }
  // The half-open convention and edge order match Continuum's slice.cjs.
  // Store four unnormalised doubles per segment until the global chord is known.
  function cut(v, y) {
    const hits = []
    for (let i = 0; i < v.length; i += 9) {
      const q = v[i + 1] > y
      if (q === v[i + 4] > y && q === v[i + 7] > y) continue
      for (let k = 0; k < 9; k += 3) {
        const a = i + k,
          b = i + ((k + 3) % 9)
        if (v[a + 1] > y === v[b + 1] > y) continue
        const dy = v[b + 1] - v[a + 1]
        check(Number.isFinite(dy), 'edge overflow')
        const f = (y - v[a + 1]) / dy
        hits.push(v[a] + (v[b] - v[a]) * f, v[a + 2] + (v[b + 2] - v[a + 2]) * f)
      }
    }
    return hits
  }
  function finish(y, n, blocks) {
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity
    for (const { hits } of blocks)
      for (let k = 0; k < hits.length; k += 2) {
        x0 = Math.min(x0, hits[k])
        x1 = Math.max(x1, hits[k])
        z0 = Math.min(z0, hits[k + 1])
        z1 = Math.max(z1, hits[k + 1])
      }
    const chordMm = x1 - x0,
      midZmm = (z0 + z1) / 2
    check(
      Number.isFinite(chordMm) && chordMm > 0 && Number.isFinite(midZmm),
      'missing intersection or invalid chord'
    )
    const segments = []
    const point = (x, z) => {
      const a = (x - x0) / chordMm,
        b = (z - midZmm) / chordMm
      check(Number.isFinite(a) && Number.isFinite(b), 'invalid normalised geometry')
      return freeze([a, b])
    }
    for (const { hits: h } of blocks)
      for (let i = 0; i < h.length; i += 4)
        segments.push(freeze([point(h[i], h[i + 1]), point(h[i + 2], h[i + 3])]))
    return freeze({
      sectionYmm: y,
      parts: n,
      ids: freeze(blocks.map((p) => p.id)),
      x0,
      chordMm,
      midZmm,
      segments: freeze(segments),
    })
  }
  // Direct reference. Read every active triangle anew, regardless of metadata.
  function full(parts, y = 350.5) {
    const blocks = []
    for (const { id, v } of inputs(parts, y)) {
      if (!v) continue
      const hits = []
      for (let i = 0; i < v.length; i += 9) {
        for (let k = i; k < i + 9; ++k)
          if (!Number.isFinite(v[k])) throw new Error('Section: non-finite coordinate')
        // Skip a triangle only after checking all three of its own vertices.
        const mask = (v[i + 1] > y) + (v[i + 4] > y) + (v[i + 7] > y)
        if (!mask || mask === 3) continue
        for (let k = 0; k < 9; k += 3) {
          const a = i + k,
            b = i + ((k + 3) % 9)
          if (v[a + 1] > y === v[b + 1] > y) continue
          const dy = v[b + 1] - v[a + 1]
          check(Number.isFinite(dy), 'edge overflow')
          const f = (y - v[a + 1]) / dy
          hits.push(v[a] + (v[b] - v[a]) * f, v[a + 2] + (v[b + 2] - v[a + 2]) * f)
        }
      }
      if (hits.length) blocks.push({ id, hits })
    }
    return finish(y, parts.length, blocks)
  }
  function create() {
    let previous
    function reset() {
      previous = undefined
    }
    function evaluate(parts, y, base, changes) {
      try {
        const prior = base || previous
        const last = prior?.entries
        const samePlane = Object.is(prior?.section.sectionYmm, y)
        const entries = new Map(),
          blocks = [],
          changed = [],
          scanned = []
        let totalTriangles = 0,
          scannedTriangles = 0,
          boundedTriangles = 0
        const todo = base ? base.entries.values() : inputs(parts, y)
        for (const part of todo) {
          const id = part.id
          const old = last?.get(id)
          if (base && !changes.has(id)) {
            if (old.pos) totalTriangles += old.pos.length / 9
            if (old.hits?.length) blocks.push(old)
            continue
          }
          const v = base ? changes.get(id) : part.v
          if (!v) {
            if (!old || old.pos) changed.push(id)
            entries.set(id, { id })
            continue
          }
          totalTriangles += v.length / 9
          let block = old
          const saved = record(v)
          const same = old?.pos === saved.pos || equal(old?.pos, saved.pos)
          if (!same || !samePlane) {
            let pos, span
            if (!same) {
              changed.push(id)
              pos = saved.pos
              span = bounds(pos)
              boundedTriangles += pos.length / 9
            } else {
              pos = old.pos
              span = old.span
            }
            let hits = []
            if (span.lo <= y && y < span.hi) {
              scanned.push(id)
              scannedTriangles += pos.length / 9
              hits = cut(pos, y)
            }
            block = { id, pos, span, hits }
          }
          entries.set(id, block)
          if (block.hits.length) blocks.push(block)
        }
        if (last && !base) for (const id of last.keys()) if (!entries.has(id)) changed.push(id)
        // Ordered membership catches changed entrants, departures, removals,
        // reorderings and part count changes even when the old contributors did not move.
        const reused =
          samePlane &&
          prior.section.parts === parts.length &&
          blocks.length === prior.blocks.length &&
          blocks.every((block, i) => block === prior.blocks[i])
        const section = reused ? prior.section : finish(y, parts.length, blocks)
        if (!base) previous = { entries, blocks, section }
        return {
          section,
          reused,
          scanned,
          changed,
          totalTriangles,
          scannedTriangles,
          boundedTriangles,
        }
      } catch (error) {
        reset()
        throw error
      }
    }
    function update(parts, y = 350.5) {
      return evaluate(parts, y)
    }
    // This is a fixed-base study, never a stream of accumulating patches.
    // No reference to a caller's original arrays survives in the plan.
    function prepare(parts, y = 350.5) {
      const { section } = update(parts, y)
      const base = previous
      const source = { length: parts.length }
      function variant(overrides) {
        check(Array.isArray(overrides), 'expected replacement parts')
        const changes = new Map()
        for (const { id, v } of overrides.length ? inputs(overrides, y) : []) {
          check(base.entries.has(id), 'unknown part ' + id)
          changes.set(id, v)
        }
        return evaluate(source, y, base, changes)
      }
      return freeze({ section, variant })
    }
    return freeze({ update, reset, prepare })
  }
  const api = freeze({ create, full, identity, sameStrip })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else globalThis.FTSection87 = api
})()
