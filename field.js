'use strict'
// Half-domain electrostatic finite volumes. Odd mode has a grounded symmetry
// plane. A single conductor has zero normal flux there. Dimensions in mm.
const TraceField = (() => {
  function solve({ width: w, gap: s, h, t, er, pair, inner }, n) {
    if (
      ![w, s, h, t, er].every(Number.isFinite) ||
      Math.min(w, h, t, s) <= 0 ||
      er < 1 ||
      er > 20 ||
      w / h > 15 ||
      s / h > 25 ||
      t / h > 2 ||
      w / h < 0.05
    )
      throw Error('Outside mesh limits. Check the cross-section dimensions.')
    const xs = [0],
      ys = [0],
      left = pair ? s / 2 : 0,
      right = left + (pair ? w : w / 2)
    function uniform(a, end, cells) {
      const start = a.at(-1)
      for (let i = 1; i <= cells; i++) a.push(start + ((end - start) * i) / cells)
    }
    function tail(a, depth) {
      let step = h / n,
        total = 0
      while (total < depth) {
        a.push(a.at(-1) + step)
        total += step
        step *= 1.17
      }
    }
    if (pair) uniform(xs, left, n)
    uniform(xs, right, n)
    tail(xs, 12 * h)
    uniform(ys, h, n)
    const floor = n,
      ceil = n + Math.max(3, Math.ceil((t * n) / h))
    uniform(ys, h + t, ceil - floor)
    if (inner) uniform(ys, 2 * h + t, n)
    else tail(ys, 12 * h)
    const nx = xs.length,
      ny = ys.length,
      size = nx * ny
    function capacitance(k) {
      const v = new Float64Array(size),
        east = new Float64Array(size),
        north = new Float64Array(size),
        free = []
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const i = y * nx + x,
            dx = (xs[x + 1] ?? xs[x]) - xs[x],
            dy = (ys[y + 1] ?? ys[y]) - ys[y]
          const u = xs[x] - (xs[x - 1] ?? xs[x]),
            d = ys[y] - (ys[y - 1] ?? ys[y])
          const above = inner || y < floor ? k : 1,
            below = inner || y <= floor ? k : 1
          if (dx) east[i] = (dy * above + d * below) / (2 * dx)
          if (dy) north[i] = ((dx + u) * above) / (2 * dy)
          if (x >= (pair ? n : 0) && x <= (pair ? 2 * n : n) && y >= floor && y <= ceil) v[i] = 1
          else if (y > 0 && y < ny - 1 && x < nx - 1 && (x || !pair)) free.push(i)
        }
      let it = 0
      for (; it < 4000; it++) {
        let residual = 0
        for (let j = 0; j < free.length; j++) {
          const i = free[j],
            a = east[i - 1],
            b = east[i],
            c = north[i - nx],
            d = north[i]
          const correction =
            (v[i - 1] * a + v[i + 1] * b + v[i - nx] * c + v[i + nx] * d) / (a + b + c + d) - v[i]
          v[i] += 1.84 * correction
          residual = Math.max(residual, Math.abs(correction))
        }
        if (residual < 1e-7) break
      }
      if (it === 4000) throw Error('Field iteration did not converge.')
      let energy = 0
      for (let i = 0; i < size; i++) {
        if (east[i]) energy += east[i] * (v[i] - v[i + 1]) ** 2
        if (north[i]) energy += north[i] * (v[i] - v[i + nx]) ** 2
      }
      return { cap: energy * 8.8541878128e-12 * (pair ? 1 : 2), v }
    }
    const vacuum = capacitance(1).cap
    const { cap, v } = capacitance(er)
    return {
      ohms: (pair ? 2 : 1) / (299792458 * Math.sqrt(vacuum * cap)),
      effective: cap / vacuum,
      nx,
      ny,
      v,
      xs,
      ys,
    }
  }
  function run(o) {
    const coarse = solve(o, 10),
      fine = solve(o, 20)
    return { ...fine, change: (100 * Math.abs(fine.ohms - coarse.ohms)) / fine.ohms }
  }
  function target(o) {
    let lo = Math.max(0.15, o.h * 0.05),
      hi = Math.min(3, o.h * 14.99)
    if (
      !Number.isFinite(o.target) ||
      lo >= hi ||
      solve({ ...o, width: lo }, 20).ohms < o.target ||
      solve({ ...o, width: hi }, 20).ohms > o.target
    )
      throw Error('Target outside available 0.15 to 3 mm geometry. Adjust plane depth or gap.')
    for (let j = 0; j < 15; j++) {
      const width = (lo + hi) / 2
      if (solve({ ...o, width }, 20).ohms > o.target) lo = width
      else hi = width
    }
    const width = +((lo + hi) / 2).toFixed(4)
    return { ...run({ ...o, width }), width }
  }
  return { run, solve, target }
})()
if (typeof module !== 'undefined') module.exports = TraceField
else
  self.onmessage = ({ data }) => {
    try {
      self.postMessage(data.fit ? TraceField.target(data) : TraceField.run(data))
    } catch (e) {
      self.postMessage({ error: e.message })
    }
  }
