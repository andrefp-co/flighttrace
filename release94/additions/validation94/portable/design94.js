'use strict';const Math = require('./scalar.cjs');
'use strict'
// A design session takes validated recipes. The only long-lived mesh input
// to open() is the privately loaded, authenticated XR archive. No vertex
// buffers are returned. Keep the mutable-array API on its checking path.
;(() => {
  const node = typeof module !== 'undefined' && module.exports
  const M = node ? require('./r14-mesh') : globalThis.R14Mesh
  const T = node ? require('./apply94') : globalThis.FTApply94
  const P = node ? require('./r14-properties') : globalThis.R14Properties
  const G = node ? require('./geometry88') : globalThis.FTGeometry88
  const XR = node ? require('./xr87') : globalThis.FTXR87
  // Reuse a proof only inside the private session that owns its inputs.
  // Each proof binds the validated, normalized recipe and all 96 snapshots.
  // Never return the stored objects to code that can edit the workspace.
  // Review payloads are finite plain-data trees, with no code or live CAD.
  // Copy dense arrays without re-serializing the thousands of numbers.
  function copy(x) {
    if (x === null || typeof x !== 'object') return x
    if (Array.isArray(x)) {
      const a = new Array(x.length)
      for (let i = 0; i < x.length; i++) a[i] = copy(x[i])
      return a
    }
    if (Object.getPrototypeOf(x) !== Object.prototype || Object.hasOwn(x, '__proto__'))
      return structuredClone(x)
    const out = {}
    for (const k of Object.keys(x)) out[k] = copy(x[k])
    return out
  }
  function memo(limit) {
    const map = new Map()
    let total = 0
    function take(k) {
      const record = map.get(k)
      if (record) {
        map.delete(k)
        total -= record.cost
      }
      return record
    }
    function put(k, v, cost = 1) {
      take(k)
      if (cost > limit) return
      while (total + cost > limit) take(map.keys().next().value)
      map.set(k, { value: v, cost })
      total += cost
    }
    function get(k) {
      const r = take(k)
      if (r) put(k, r.value, r.cost)
      return r?.value
    }
    return {
      get,
      put,
      clear() {
        map.clear()
        total = 0
      },
    }
  }
  // A beam certificate depends on the exact discrete load and section, not
  // on the camera, equipment labels or other unrelated design inputs.
  // Match the full witness as well, including signed zeros and array shape.
  const B = node ? require('./continuum-structure') : globalThis.ContinuumStructure
  const R = node ? require('./revision87') : globalThis.FTRevision87
  function session(source, owned, editor = false) {
    if (source.length !== 96) throw Error('Expected the 96-part Article 14 assembly.')
    const views = memo(128),
      variants = memo(24 * 1024 * 1024),
      certified = memo(24)
    const section = G.checked(true)
    let beamHit = false
    const beam = {
      ...B,
      certify(model, witness, opts) {
        const k = B.prepare(model, opts).scope
        const prior = certified.get(k)
        if (prior) {
          let same = false
          try {
            R.compare(prior.witness, witness)
            same = true
          } catch {}
          if (same) {
            beamHit = true
            return structuredClone(prior.check)
          }
        }
        const check = B.certify(model, witness, opts)
        if (check.status === 'pass') certified.put(k, structuredClone({ witness, check }))
        return check
      },
    }
    const D = node ? require('./r14-dynamics') : globalThis.R14Dynamics
    const flight = D.create94?.() || D
    const engine = XR.create({ geometry: { checked: () => section }, B: beam, D: flight })
    const canCapture = !!(owned && P.capture93 && G.capture93)
    let previous,
      stock,
      busy = false
    // A commit is local to this editor. prepare() is called by the transaction
    // only after applying all part edits. It is never needed by open().
    let commit
    function prepare(parts, d) {
      commit = undefined
      const props = parts.map(P.capture93)
      const model = P.compute(props, d.equipment, d)
      // Capture both kinds of evidence at the same instant. A later
      // mutation of a renderer buffer cannot mix two different revisions.
      const geos = props.map((prop, i) => {
        const row = previous?.[i]
        return row && row.prop.edit.omit === prop.edit.omit && P.sameCapture93?.(row.prop, prop)
          ? row.geo
          : G.capture93(parts[i])
      })
      commit = { parts, props, model, geos, recipe: M.stringify(d, source) }
      return model
    }
    function reset() {
      previous = stock = commit = undefined
      engine.reset()
      flight.reset94?.()
      views.clear()
      variants.clear()
      certified.clear()
    }
    function capture(g, key) {
      return { key, prop: P.capture93(g), geo: G.capture93(g) }
    }
    function run(input, options = {}) {
      if (busy) throw Error('Finish the current review first.')
      busy = true
      try {
        const serialized = M.stringify(input, source)
        const d = M.parse(serialized, source)
        // The Studio full reference carries the file envelope and source
        // hash. Headless recipe calls use the normalized project, as in 90.
        const record = editor ? JSON.parse(serialized) : d
        const liveParts = editor ? options.parts : undefined
        if (
          editor &&
          (!Array.isArray(liveParts) ||
            liveParts.length !== source.length ||
            source.some((s, i) => s.id !== liveParts[i]?.id))
        )
          throw Error('Invalid editor transaction.')
        const enabled = globalThis.SWORT_CONTINUUM?.enabled !== false
        const full = !!options.full || !enabled
        const linked = Object.values(d.edits).some((e) => e.native || e.joint)
        if (full || linked || !canCapture) {
          reset()
          const live = liveParts || M.build(source, d.edits)
          return engine.run(live, record, { full, verifySection: !full })
        }
        const stage =
          editor &&
          commit &&
          liveParts === commit.parts &&
          options.prepared === commit.model &&
          serialized === commit.recipe
            ? commit
            : null
        commit = undefined
        const rows = []
        const saved = views.get(serialized)
        let exact = !!saved
        let variantsUsed = 0
        let refreshed = 0
        for (let i = 0; i < source.length; i++) {
          const s = source[i],
            edit = d.edits[s.id] || {}
          // M.parse canonicalizes the supported fields. Comparing entire
          // records includes omission, material overrides and repair status.
          const key = JSON.stringify(edit)
          let row = previous?.[i]
          if (row?.key !== key) row = stock?.[i]
          const slot = i + '|' + key
          if (row?.key !== key) {
            row = variants.get(slot)
            if (row) variantsUsed++
          }
          if (editor) {
            // Never use part identity or an edit label alone to authorize
            // geometry reuse. A fresh descriptor checks all mutable bytes.
            const prop = stage ? stage.props[i] : P.capture93(liveParts[i])
            const ok =
              row?.key === key &&
              prop.edit.omit === row.prop.edit.omit &&
              Object.is(prop.edit.massG, row.prop.edit.massG) &&
              P.sameCapture93?.(row.prop, prop)
            if (!ok)
              row = {
                key,
                prop,
                geo: ok ? row.geo : stage ? stage.geos[i] : G.capture93(liveParts[i]),
              }
            if (!ok) refreshed++
          } else if (row?.key !== key) {
            row = capture(T.apply(M, s, edit), key)
            refreshed++
          }
          if (!row.tag) row.tag = {}
          if (row !== stock?.[i] && stock) {
            // The cost is the coordinate byte budget. Objects and descriptors
            // also use space, so account for a minimum per retained occurrence.
            const bytes = editor ? liveParts[i].pos?.byteLength : s.pos?.byteLength
            variants.put(slot, row, Math.max(16384, bytes || 0))
          }
          if (exact && saved.tokens[i] !== row.tag) exact = false
          rows.push(row)
        }
        if (exact) {
          // Re-establish the transition from the immediately preceding state.
          // A cached report never supplies a change list or a section receipt.
          const t = performance.now()
          const { slice, receipt } = section.review(rows.map((r) => r.geo))
          const checkedCutMs = performance.now() - t
          if (receipt.status !== 'pass') throw Error('Missing section evidence.')
          const data = { ...copy(saved.outputs), section: slice.section }
          const steps = Object.fromEntries(Object.keys(data).map((k) => [k, 'reuse']))
          steps.section = slice.reused ? 'reuse' : 'reconstruct'
          const reused = saved.links.slice()
          const audit = {
            recomputed: [],
            reused,
            wing: true,
            beam: true,
            lift: true,
            cruise: true,
            section: slice.reused,
            changed: slice.changed,
            scanned: slice.scanned,
            triangles: slice.totalTriangles,
            cutTriangles: slice.scannedTriangles,
            captured93: refreshed,
            reused93: rows.length - refreshed,
            variantsUsed,
            reusedResult94: true,
            beamCertificate94: true,
          }
          previous = rows
          return {
            data,
            audit,
            receipt,
            checkedCutMs,
            route: {
              mode: 'adaptive',
              steps,
              linked: Object.fromEntries(reused.map((k) => [k, 'reuse'])),
              wing: 'reuse',
              factors: 0,
            },
          }
        }
        beamHit = false
        const model = P.compute(
          rows.map((r) => r.prop),
          d.equipment,
          d
        )
        const result = engine.run(
          rows.map((r) => r.geo),
          record,
          { prepared: model, verifySection: true }
        )
        if (!result.receipt || result.receipt.status !== 'pass')
          throw Error('Missing section evidence.')
        result.route.steps.model = 'reconstruct'
        result.audit.captured93 = refreshed
        result.audit.reused93 = rows.length - refreshed
        result.audit.beamCertificate94 = beamHit
        result.audit.variantsUsed = variantsUsed
        result.audit.reusedResult94 = false
        // The geometry checker owns its own histories. Private identity tags never
        // pin evicted geometry, and a missing token always forces recomputation.
        const { section: cut, ...outputs } = result.data
        if (serialized.length <= 32768)
          views.put(serialized, {
            tokens: rows.map((r) => r.tag),
            outputs: copy(outputs),
            links: Object.keys(result.route.linked),
          })
        previous = rows
        stock ||= rows
        return result
      } catch (e) {
        reset()
        throw e
      } finally {
        busy = false
      }
    }
    return Object.freeze({ run, reset, captured: canCapture, ...(editor ? { prepare } : {}) })
  }
  const api = Object.freeze({
    // The editor owns the transaction, descriptors and part lifetimes.
    // A version is valid only for that commit. External arrays use create().
    editor: (sources) => session(sources, true, true),
    create: (sources) => session(sources, false),
    open: async () => session(await M.load(), true),
  })
  if (node) module.exports = api
  else globalThis.FTDesign94 = api
})()
