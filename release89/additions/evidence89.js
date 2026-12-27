'use strict'
// Private shared baseline, public protocol. A match means exact replay,
// not sender authentication, independent physical validation or flight safety.
;(() => {
  const node = typeof module !== 'undefined' && module.exports
  const lib = (name, id) => (node ? require('./' + name) : globalThis[id])
  const format = 'XR89/1',
    limit = 65536
  const bytes = (s) => new TextEncoder().encode(s)
  const need = (ok, why) => {
    if (!ok) throw Error('Receipt held · ' + why)
  }
  // Encode a typed tree so undefined, null, negative zero, array order and
  // all binary64 values remain distinct. Reject non-finite solver results.
  function tree(x) {
    if (x === undefined) return ['u']
    if (x === null) return null
    if (typeof x === 'number') {
      need(Number.isFinite(x), 'non-finite result')
      return Object.is(x, -0) ? ['-0'] : x
    }
    if (typeof x === 'string' || typeof x === 'boolean') return x
    if (Array.isArray(x)) return ['a', Array.from(x, tree)]
    need(
      typeof x === 'object' && [null, Object.prototype].includes(Object.getPrototypeOf(x)),
      'unsupported type'
    )
    return [
      'o',
      Object.keys(x)
        .sort()
        .map((k) => [k, tree(x[k])]),
    ]
  }
  async function digest(x) {
    const buffer = await crypto.subtle.digest('SHA-256', bytes(JSON.stringify(tree(x))))
    return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('')
  }
  function create(source) {
    if (node) require('./continuum-build')
    const build = globalThis.ContinuumBuild
    const M = lib('r14-mesh', 'R14Mesh'),
      P = lib('r14-properties', 'R14Properties')
    const X = lib('xr87', 'FTXR87').create(),
      G = lib('geometry88', 'FTGeometry88').create()
    function counts(data) {
      let numbers = 0,
        values = 0
      function visit(x) {
        if (x && typeof x === 'object') {
          for (const v of Object.values(x)) visit(v)
          return
        }
        values++
        if (typeof x === 'number') numbers++
      }
      visit(data)
      return { numbers, values }
    }
    need(/^[0-9a-f]{64}$/.test(build), 'missing solver stamp')
    const normalize = (d) => M.parse(M.stringify(d, source), source)
    const base = normalize({
      name: 'XR-AHE-1',
      edits: M.repairedEdits(source),
      equipment: P.defaults(),
    })
    const header = { format, build, source: M.sourceHash }
    const options = ['name', 'equipment', 'measurements', 'densityGcm3', 'airfoil', 'powerPack']
    function patch(d) {
      const edits = {},
        fields = {}
      for (const { id } of source) {
        const row = d.edits[id]
        need(
          !row?.native && !row?.joint && !row?.bores,
          'send native, joint and bore models as complete projects'
        )
        if (JSON.stringify(row) !== JSON.stringify(base.edits[id])) edits[id] = row ?? null
      }
      for (const k of options)
        if (JSON.stringify(d[k]) !== JSON.stringify(base[k])) fields[k] = d[k]
      return { edits, fields }
    }
    async function issue(design, data) {
      const change = patch(normalize(design))
      const payload = { ...header, change }
      const raw = JSON.stringify({ ...payload, proof: await digest([payload, data]) })
      need(bytes(raw).length <= limit, 'send a complete project instead')
      return raw
    }
    let prior,
      busy = false
    async function verify(raw) {
      need(!busy, 'another comparison is running')
      busy = true
      try {
        need(
          typeof raw === 'string' && raw.length <= limit && bytes(raw).length <= limit,
          'file too large'
        )
        const input = JSON.parse(raw)
        need(
          input?.format === format && input.build === build && input.source === M.sourceHash,
          'wrong build or aircraft'
        )
        need(/^[a-f0-9]{64}$/.test(input.proof), 'missing proof')
        const { edits, fields } = input.change
        const candidate = structuredClone(base)
        for (const [id, value] of Object.entries(edits)) {
          need(/^P(?:[1-9]|[1-8][0-9]|9[0-6])$/.test(id), 'invalid part ID')
          need(!value?.native && !value?.joint && !value?.bores, 'unsupported edit')
          if (value === null) delete candidate.edits[id]
          else candidate.edits[id] = value
        }
        for (const k of Object.keys(fields)) {
          need(options.includes(k), 'unsupported field')
          candidate[k] = fields[k]
        }
        const d = normalize(candidate)
        // One canonical spelling prevents extra fields and duplicate keys.
        const payload = { ...header, change: patch(d) }
        need(raw === JSON.stringify({ ...payload, proof: input.proof }), 'noncanonical change')
        const parts = source.map((s, i) => {
          const edit = d.edits[s.id]
          if (prior && JSON.stringify(edit) === JSON.stringify(prior.d.edits[s.id]))
            return prior.parts[i]
          return M.apply(s, edit || {})
        })
        const { data, audit } = X.run(parts, JSON.parse(M.stringify(d, source)))
        const geometry = G.verify(parts, data.section, 350.5)
        const proof = await digest([payload, data])
        need(proof === input.proof, 'reconstructed results differ')
        prior = { parts, d }
        return {
          status: 'match',
          proof,
          changed: Object.keys(edits),
          counts: counts(data),
          design: structuredClone(d),
          reusedTriangles: geometry.reusedTriangles,
          scannedTriangles: geometry.scannedTriangles,
          linkedReused: audit.reused.length,
        }
      } catch (e) {
        prior = undefined
        G.reset()
        X.reset()
        throw e
      } finally {
        busy = false
      }
    }
    return Object.freeze({ issue, verify })
  }
  const api = Object.freeze({ create, limit, digest })
  if (node) module.exports = api
  else globalThis.FTEvidence89 = api
})()
