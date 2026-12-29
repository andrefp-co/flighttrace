// Independent linear wing check. SI, positive X aft. Constant-strength vortex
// rings close on the next bound segment. Only the final row sheds a wake.
// The wake extends to infinity. Matrix unknowns are circulation, not jumps.
;((root) => {
  'use strict'
  function solve(A) {
    const n = A.length,
      ans = new Float64Array(n)
    for (let j = 0; j < n; j++) {
      let p = j
      for (let i = j + 1; i < n; i++) if (Math.abs(A[i][j]) > Math.abs(A[p][j])) p = i
      const row = A[p]
      if (!Number.isFinite(row[j]) || Math.abs(row[j]) < 1e-12) throw Error('Singular ring system')
      A[p] = A[j]
      A[j] = row
      for (let i = j + 1; i < n; i++) {
        const x = A[i],
          factor = x[j] / row[j]
        for (let k = j + 1; k <= n; k++) x[k] -= factor * row[k]
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      let r = A[i][n]
      for (let j = i + 1; j < n; j++) r -= A[i][j] * ans[j]
      ans[i] = r / A[i][i]
    }
    return ans
  }
  // Positive induced downwash for incidence. Signed finite segment integral.
  function edge(a, b, c) {
    const x = c[0] - a[0],
      y = c[1] - a[1],
      u = c[0] - b[0],
      v = c[1] - b[1]
    const r = Math.sqrt(x * x + y * y),
      s = Math.sqrt(u * u + v * v),
      z = u * y - x * v
    const dot = x * u + y * v
    if (dot < 0) return ((r + s) * (r * s - dot)) / (r * s * z)
    return ((r + s) * z) / (r * s * (r * s + dot))
  }
  function wake(a, c) {
    const x = c[0] - a[0],
      y = c[1] - a[1],
      r = Math.sqrt(x * x + y * y)
    return x >= 0 ? -(1 + x / r) / y : -y / (r * (r - x))
  }
  function ring({ wingStations, areaM2 }, rows = 4) {
    if (
      !Array.isArray(wingStations) ||
      wingStations.length < 3 ||
      !Number.isInteger(rows) ||
      rows < 1 ||
      rows > 10 ||
      rows * (wingStations.length - 1) > 960 ||
      !(areaM2 > 0 && Number.isFinite(areaM2))
    )
      throw Error('Invalid area or grid')
    const points = wingStations.map(({ xLeadMm: l, xTrailMm: t, yMm: y }) => {
      if (![l, t, y].every(Number.isFinite) || t < l) throw Error('Invalid chord')
      return (x) => [(l + (t - l) * x) * 0.001, y * 0.001]
    })
    const p = []
    let area = 0
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i],
        dy = b(0)[1] - a(0)[1]
      const avg = 0.5 * (a(1)[0] - a(0)[0] + b(1)[0] - b(0)[0])
      if (dy <= 0 || avg <= 0) throw Error('Nonpositive panel')
      area += dy * avg
      for (let j = 0; j < rows; j++) {
        const t = (j + 0.25) / rows,
          z = (j + 0.75) / rows,
          y = t + 1 / rows
        p.push({
          a: a(t),
          b: b(t),
          d: a(y),
          e: b(y),
          dy,
          probe: [0.5 * (a(z)[0] + b(z)[0]), 0.5 * (a(z)[1] + b(z)[1])],
          trail: j === rows - 1,
          leading: j === 0,
        })
      }
    }
    const A = p.map(({ probe: c }) => {
      const row = new Float64Array(p.length + 1)
      for (let j = 0; j < p.length; j++) {
        const { a, b, d, e, trail } = p[j]
        row[j] =
          edge(a, b, c) +
          (trail ? wake(b, c) - wake(a, c) : edge(b, e, c) + edge(e, d, c) + edge(d, a, c))
      }
      row[p.length] = 4 * Math.PI
      return row
    })
    const g = solve(A)
    let lift = 0,
      moment = 0
    for (const [i, { a, b, dy, leading, trail }] of p.entries()) {
      if (trail) lift += g[i] * dy
      moment += (g[i] - (leading ? 0 : g[i - 1])) * dy * (a[0] + b[0]) * 0.5
    }
    if (!(lift > 0) || !Number.isFinite(lift + moment)) throw Error('Nonphysical circulation')
    return { slope: (2 * lift) / areaM2, centerMm: (1000 * moment) / lift, panels: p.length, area }
  }
  function diagnose(model, deck, line) {
    const s = model.wingStations
    if (!(line > 0 && deck > 0 && Number.isFinite(deck + line)))
      throw Error('Invalid comparison derivative')
    const normal = ring(model, 3),
      fine = ring(model, 5)
    const aligned = s.map((p) => {
      const c = p.xTrailMm - p.xLeadMm
      return { yMm: p.yMm, xLeadMm: -0.25 * c, xTrailMm: 0.75 * c }
    })
    const straight = ring({ ...model, wingStations: aligned }, 3)
    const pct = (a, b) => 100 * (a / b - 1)
    return {
      normal,
      fine,
      straight,
      deck,
      line,
      originalPct: pct(deck, line),
      matchedPct: pct(deck, normal.slope),
      refinedPct: pct(deck, fine.slope),
      sweepPoints: (100 * (normal.slope - straight.slope)) / line,
      straightPoints: pct(straight.slope, line),
      wakePoints: (100 * (deck - normal.slope)) / line,
      validated: false,
    }
  }
  const api = Object.freeze({ ring, diagnose })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.WingAudit = api
})(globalThis)
