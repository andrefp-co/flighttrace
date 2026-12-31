'use strict'
// A design session takes validated recipes. The only long-lived mesh input
// to open() is the privately loaded, authenticated XR archive. No vertex
// buffers are returned. Keep the mutable-array API on its checking path.
;(() => {
  const node = typeof module !== 'undefined' && module.exports
  const M = node ? require('./r14-mesh') : globalThis.R14Mesh
  const P = node ? require('./r14-properties') : globalThis.R14Properties
  const G = node ? require('./geometry88') : globalThis.FTGeometry88
  const XR = node ? require('./xr87') : globalThis.FTXR87
  function session(source, owned, editor = false) {
    if (source.length !== 96) throw Error('Expected the 96-part Article 14 assembly.')
    const engine = XR.create()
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
          previous = commit = undefined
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
        let refreshed = 0
        for (let i = 0; i < source.length; i++) {
          const s = source[i],
            edit = d.edits[s.id] || {}
          // M.parse canonicalizes the supported fields. Comparing entire
          // records includes omission, material overrides and repair status.
          const key = JSON.stringify(edit)
          let row = previous?.[i]
          if (row?.key !== key) row = stock?.[i]
          if (editor) {
            // Never use part identity or an edit label alone to authorize
            // geometry reuse. A fresh descriptor checks all mutable bytes.
            const prop = stage ? stage.props[i] : P.capture93(liveParts[i])
            const ok =
              row?.key === key &&
              prop.edit.omit === row.prop.edit.omit &&
              P.sameCapture93?.(row.prop, prop)
            row = {
              key,
              prop,
              geo: ok ? row.geo : stage ? stage.geos[i] : G.capture93(liveParts[i]),
            }
            if (!ok) refreshed++
          } else if (row?.key !== key) {
            row = capture(M.apply(s, edit), key)
            refreshed++
          }
          rows.push(row)
        }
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
  else globalThis.FTDesign93 = api
})()
