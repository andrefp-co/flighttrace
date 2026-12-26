'use strict'
// Only the synchronous solver owns the freshly loaded sources, built parts and input
// keys. No caller can mark a mutable buffer trusted. An output is always copied.
// Hook sites in r14-properties are selected at build time. Without hooks this
// still computes the full answer and reports zero kernel hits.
;(() => {
  let active
  // Trace plain model fields, including individual CG coordinates. Treat the
  // full station list as one input. Never omit a coordinate based on edit type.
  function wing(fn, args) {
    const [model, ...tail] = args
    if (!model || Object.getPrototypeOf(model) !== Object.prototype) return fn(...args)
    const last = active.wing
    const same = FTSection87.sameStrip
    const match = (obj, stored) =>
      stored.every(
        ({ key, present, value }) => Object.hasOwn(obj, key) === present && same(value, obj[key])
      )
    if (
      last &&
      same(last.tail, tail) &&
      match(model, last.fields) &&
      (!last.vector || (Array.isArray(model.cgMm) && match(model.cgMm, last.vector)))
    ) {
      active.hits.lattice++
      return last.output
    }
    const seen = new Set(),
      indices = new Set()
    let supported = true,
      vector
    function observe(obj, seen, root) {
      function record(key) {
        if (typeof key !== 'string' || (!Object.hasOwn(obj, key) && key in obj)) supported = false
        else seen.add(key)
      }
      return new Proxy(obj, {
        get(target, key) {
          if (root && key === 'cgMm' && Array.isArray(target[key])) {
            if (!vector) vector = observe(target[key], indices, false)
            return vector
          }
          record(key)
          return target[key]
        },
        has(target, key) {
          record(key)
          return key in target
        },
        getOwnPropertyDescriptor(target, key) {
          supported = false
          return Reflect.getOwnPropertyDescriptor(target, key)
        },
        ownKeys(target) {
          supported = false
          return Reflect.ownKeys(target)
        },
      })
    }
    const output = fn(observe(model, seen, true), ...tail)
    function snapshot(obj, keys) {
      return Array.from(keys, (key) => ({
        key,
        present: Object.hasOwn(obj, key),
        value: structuredClone(obj[key]),
      }))
    }
    active.wing =
      supported && (seen.size || indices.size)
        ? {
            keys: [...seen, ...Array.from(indices, (k) => 'cgMm.' + k)],
            fields: snapshot(model, seen),
            vector: vector && snapshot(model.cgMm, indices),
            tail: structuredClone(tail),
            output,
          }
        : undefined
    return output
  }
  // Gauss-Jordan elimination with partial pivoting. One elimination sweep
  // records the actual factors and row exchanges for the next load vectors.
  // Do not form an inverse or multiply by a rounded reciprocal.
  function makeTape(matrix) {
    const n = matrix.length
    if (n < 2 || n > 512 || matrix.some((row) => row.length !== n)) return null
    const rows = matrix.map((row) => new Float64Array(row))
    const pivots = new Uint16Array(n)
    const factors = new Float64Array(n * n)
    for (let k = 0; k < n; k++) {
      let best = k
      for (let j = k + 1; j < n; j++) if (Math.abs(rows[j][k]) > Math.abs(rows[best][k])) best = j
      pivots[k] = best
      const row = rows[best]
      rows[best] = rows[k]
      rows[k] = row
      const pivot = row[k]
      if (!Number.isFinite(pivot) || Math.abs(pivot) < 1e-5) return null
      factors[k * n + k] = pivot
      for (let j = k + 1; j < n; j++) row[j] /= pivot
      for (let i = 0; i < n; i++) {
        if (i === k) continue
        const other = rows[i],
          factor = other[k]
        if (!Number.isFinite(factor)) return null
        factors[k * n + i] = factor
        for (let j = k + 1; j < n; j++) other[j] -= factor * row[j]
      }
    }
    return function replay(rhs) {
      const out = Array.from(rhs)
      for (let k = 0; k < n; k++) {
        const b = pivots[k],
          next = out[b] / factors[k * n + k]
        out[b] = out[k]
        out[k] = next
        for (let i = 0; i < n; i++) if (i !== k) out[i] -= factors[k * n + i] * next
      }
      return out
    }
  }
  function solve(fn, args) {
    const [matrix, rhs] = args
    if (!Array.isArray(matrix) || !Array.isArray(rhs) || matrix.length !== rhs.length)
      return fn(...args)
    let replay = active.solves.get(matrix)
    if (replay) active.hits.solve++
    else {
      replay = makeTape(matrix)
      if (!replay) return fn(...args)
      active.solves.set(matrix, replay)
    }
    const result = replay(rhs)
    return result.every(Number.isFinite) ? result : fn(...args)
  }
  function kernel(kind, fn, args) {
    if (!active) return fn(...args)
    if (kind === 'solve') return solve(fn, args)
    if (kind === 'lattice') return wing(fn, args)
    if (kind === 'project') {
      const slot = active.slot++
      if (slot >= 8) return fn(...args)
      const prior = active.groups[slot]
      if (prior && FTSection87.sameStrip(prior.inputs, args)) {
        active.hits.project++
        // Dense stations are registered against the original projection.
        // Only the final report may cross the ownership boundary as a copy.
        return prior.result
      }
      const inputs = structuredClone(args)
      const result = fn(...args)
      active.groups[slot] = { inputs, result }
      return result
    }
    return fn(...args)
  }
  async function create() {
    const { R14Mesh: M, R14Properties: P, R14Dynamics: D, XRLink: L, FTSection87: S } = globalThis
    // Repaired meshes carry provenance tied to the loader's actual objects.
    const src = await M.load()
    if (src.length !== 96) throw Error('Unexpected XR source')
    const cache = { groups: [] }
    let base, prev, plan
    const cost = { mesh: 0, props: 0, dynamics: 0, linked: 0, copy: 0 }
    function reset() {
      base = prev = plan = undefined
      cache.groups = []
      cache.wing = undefined
    }
    reset()
    function run(input) {
      if (active) throw Error('Nested geometry evaluation')
      try {
        if (typeof input !== 'string') throw TypeError('Expected a serialized XR design')
        const start = performance.now()
        const d = M.parse(input, src)
        const coupled = Object.values(d.edits).some((e) => e.native || e.joint)
        let rebuilt = 0
        const parts =
          coupled || !base || !prev
            ? M.build(src, d.edits)
            : src.map((p, i) => {
                const edit = d.edits[p.id]
                if (S.sameStrip(edit, base.edits[p.id])) return base.parts[i]
                if (S.sameStrip(edit, prev.edits[p.id])) return prev.parts[i]
                rebuilt++
                return M.apply(p, edit || {})
              })
        if (coupled || !prev) rebuilt = src.length
        prev = coupled ? undefined : { parts, edits: d.edits }
        if (!base && prev) base = prev
        cache.slot = 0
        cache.hits = { project: 0, lattice: 0, solve: 0 }
        const tm = performance.now()
        let model
        if (!coupled) active = cache
        try {
          model = P.compute(parts, d.equipment, d)
        } finally {
          active = undefined
        }
        const dense = P.denseStations(model.wingStations)
        if (!Array.isArray(dense) || dense.length !== 81) throw Error('Missing dense stations')
        const tp = performance.now()
        // Limit tape lifetime to immutable matrices created inside one call.
        cache.solves = new WeakMap()
        let flight
        if (!coupled) active = cache
        try {
          flight = D.properties(model)
        } finally {
          active = undefined
        }
        cache.solves = undefined
        const td = performance.now()
        plan = L.plan(d, model, plan).calculate()
        const tl = performance.now()
        const data = structuredClone({ model, dense, flight, linked: plan.report })
        cost.mesh += tm - start
        cost.props += tp - tm
        cost.dynamics += td - tp
        cost.linked += tl - td
        cost.copy += performance.now() - tl
        return { data, rebuilt, hits: { ...cache.hits } }
      } catch (error) {
        reset()
        throw error
      }
    }
    return Object.freeze({
      run,
      reset,
      stats: () => ({ ...cost, wingInputs: cache.wing?.keys.slice() }),
    })
  }
  globalThis.FTStudy87 = Object.freeze({ create, kernel })
})()
