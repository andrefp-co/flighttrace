'use strict';const Math = require('./scalar.cjs');
'use strict'
// Private, headless review only. Inputs are the original M.load() parts and
// normalized recipes. No normals, renderer, editor or exported CAD state.
;(() => {
  const node = typeof module !== 'undefined' && !!module.exports
  function translate(M, s, raw) {
    if (
      typeof M.validate !== 'function' ||
      !s.edit ||
      Object.keys(s.edit).length ||
      !raw?.move ||
      !Array.isArray(raw.move) ||
      !raw.move.some(Boolean) ||
      !(s.pos instanceof Float32Array) ||
      !s.pos.length ||
      s.pos.length % 9 ||
      Object.keys(raw).some(
        (k) => !['move', 'massG', 'omit', 'recondition', 'checked866'].includes(k)
      )
    )
      return M.apply(s, raw)
    const edit = M.validate(s, raw)
    // A repaired shape has its own datum, bounds and topology. Use the
    // existing checked repair constructor and never grant an inspection to
    // the moved shape, even when its original repair was inspected.
    const src = edit.recondition ? M.apply(s, { recondition: true }) : s
    const lo = src.minMm,
      hi = src.maxMm
    const a = (lo[0] + hi[0]) / 2,
      b = (lo[1] + hi[1]) / 2,
      c = (lo[2] + hi[2]) / 2
    const x = a + edit.move[0],
      y = b + edit.move[1],
      z = c + edit.move[2]
    const minMm = [
      Math.fround(lo[0] - a + x),
      Math.fround(lo[1] - b + y),
      Math.fround(lo[2] - c + z),
    ]
    const maxMm = [
      Math.fround(hi[0] - a + x),
      Math.fround(hi[1] - b + y),
      Math.fround(hi[2] - c + z),
    ]
    // Each composed scalar translation and Float32 round is monotone.
    // Transform the pinned extrema exactly as the corresponding vertices.
    const sizeMm = maxMm.map((n, i) => n - minMm[i])
    if (!sizeMm.every((d, i) => d > 0 && minMm[i] >= -1e6 && maxMm[i] <= 1e6))
      return M.apply(s, raw)
    const v = src.pos,
      pos = new Float32Array(v.length)
    // Preserve the reference order (p - center) + (center + move) even
    // on unmoved axes. A simple p + move can round to different bytes.
    for (let i = 0; i < v.length; i += 3) {
      pos[i] = v[i] - a + x
      pos[i + 1] = v[i + 1] - b + y
      pos[i + 2] = v[i + 2] - c + z
    }
    // Recheck on rounded coordinates. With finite Float32 operands and the
    // coordinate limits above the double cross products cannot underflow.
    let degenerate = 0
    for (let i = 0; i < pos.length; i += 9) {
      const dy = pos[i + 4] - pos[i + 1],
        dz = pos[i + 5] - pos[i + 2],
        ey = pos[i + 7] - pos[i + 1],
        ez = pos[i + 8] - pos[i + 2]
      if (dy * ez !== dz * ey) continue
      const dx = pos[i + 3] - pos[i],
        ex = pos[i + 6] - pos[i]
      if (dz * ex === dx * ez && dx * ey === dy * ex) degenerate++
    }
    // Let the reference produce the same user-facing failure.
    if (degenerate > src.degenerate) return M.apply(s, raw)
    const result = { id: src.part.id, part: src.part, pos, minMm, maxMm, sizeMm, degenerate, edit }
    if (src.repair) result.repair = src.repair
    return result
  }
  const api = Object.freeze({ apply: translate })
  if (node) module.exports = api
  else globalThis.FTApply94 = api
})()
