// Independent attached-flow reference. NPTEL Aircraft Design, lecture 27, Eq. 5.6.
// https://archive.nptel.ac.in/content/storage2/courses/101106035/lec27.pdf
;(function (root) {
  'use strict'
  function estimate(
    { spanM, areaM2, wingStations },
    { mach = 0, sectionSlope = 2 * Math.PI } = {}
  ) {
    if (
      ![spanM, areaM2, sectionSlope].every((x) => Number.isFinite(x) && x > 0) ||
      !Number.isFinite(mach) ||
      mach < 0 ||
      mach >= 1 ||
      !Array.isArray(wingStations) ||
      wingStations.length < 3
    )
      throw RangeError('Invalid model or flow')
    const p = wingStations
      .map(({ yMm, xLeadMm, xTrailMm }) => {
        if (![yMm, xLeadMm, xTrailMm].every(Number.isFinite) || xTrailMm <= xLeadMm)
          throw RangeError('Invalid wing station')
        return [yMm, 0.5 * (xLeadMm + xTrailMm)]
      })
      .sort((a, b) => a[0] - b[0])
    if (p.some((s, i) => i > 0 && s[0] === p[i - 1][0])) throw RangeError('Duplicate span station')
    const left = p[0],
      right = p.at(-1),
      mid = 0.5 * (left[0] + right[0])
    const i = p.findIndex((s) => s[0] >= mid),
      lo = p[i - 1],
      hi = p[i]
    const center = lo[1] + ((mid - lo[0]) / (hi[0] - lo[0])) * (hi[1] - lo[1])
    // One equivalent sweep for a cranked planform. Retain each side for review.
    const tangents = [left, right].map(([y, x]) => (x - center) / Math.abs(y - mid))
    const tanSq = (tangents[0] ** 2 + tangents[1] ** 2) / 2
    const ar = spanM ** 2 / areaM2,
      eta = sectionSlope / (2 * Math.PI)
    const slope =
      (2 * Math.PI * ar) / (2 + Math.sqrt(4 + (ar / eta) ** 2 * (1 - mach ** 2 + tanSq)))
    if (!Number.isFinite(slope) || slope <= 0) throw RangeError('Invalid lift slope')
    return {
      aspectRatio: ar,
      sideSweepDeg: tangents.map((t) => (Math.atan(t) * 180) / Math.PI),
      slope,
      sectionSlope,
      mach,
    }
  }
  // Match the same requested condition regardless of input order. Unmatched
  // cases or duplicate conditions would bias a comparison, so fail explicitly.
  function compare(before, after, fields, passes) {
    if (!fields.length || !before.length || after.length !== before.length)
      throw RangeError('Unpaired study')
    const index = (rows) => {
      const m = new Map()
      for (const row of rows) {
        const key = JSON.stringify(
          fields.map((f) => {
            const v = row[f]
            if (!((typeof v === 'string' && v.length) || Number.isFinite(v)))
              throw TypeError('Invalid field ' + f)
            return v
          })
        )
        if (m.has(key)) throw RangeError('Duplicate condition')
        const pass = passes(row)
        if (typeof pass !== 'boolean') throw TypeError('Missing outcome')
        m.set(key, pass)
      }
      return m
    }
    const a = index(before),
      b = index(after)
    const result = { retained: 0, lost: 0, gained: 0, unresolved: 0 }
    for (const [k, ok] of a) {
      if (!b.has(k)) throw RangeError('Unmatched condition')
      result[ok ? (b.get(k) ? 'retained' : 'lost') : b.get(k) ? 'gained' : 'unresolved']++
    }
    return result
  }
  const api = Object.freeze({ estimate, compare })
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.SweptReference = api
})(globalThis)
