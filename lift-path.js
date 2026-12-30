'use strict'
// Level-load test for a correlated transition. Exact decimal controls for a cubic polynomial.
// Each quantity varies linearly from the first endpoint to the second over 0 <= t <= 1.
;(() => {
  const need = (ok, x) => {
    if (!ok) throw Error(x)
  }
  const Q = (x) => {
    need(Number.isFinite(x) && x >= 1e-6 && x <= 1e7, 'Unsupported input range')
    const [a, b = ''] = String(x).split('.')
    return [BigInt(a + b), 10n ** BigInt(b.length)]
  }
  const add = ([a, b], [c, d]) => [a * d + b * c, b * d]
  const sub = (a, [b, c]) => add(a, [-b, c])
  const mul = (...args) => args.reduce(([a, b], [c, d]) => [a * c, b * d], [1n, 1n])
  function controls(m, s) {
    const r = Q(s.limit),
      S = Q(m.areaM2),
      g = Q(9.80665)
    need(
      Object.keys(s).sort().join(',') === 'density,limit,loadFactor,massRatio,speedMps',
      'Unknown trajectory'
    )
    const pair = (k) => {
      const z = s[k]
      need(Array.isArray(z) && z.length === 2, 'Need two endpoints.')
      return z.map(Q)
    }
    const w = pair('massRatio').map((f) => mul(f, Q(m.massKg))),
      n = pair('loadFactor'),
      d = pair('density'),
      v = pair('speedMps')
    const A = mul(g, Q(2)),
      B = mul(S, r)
    const sums = [0, 1, 2, 3].map(() => [0n, 1n])
    // Tensor product of three affine factors. The demand term uses 1 as its third factor.
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++)
        for (let k = 0; k < 2; k++) {
          const ix = i + j + k
          sums[ix] = add(sums[ix], sub(mul(A, w[i], n[j]), mul(B, d[i], v[j], v[k])))
        }
    const den = sums.reduce((p, [, q]) => p * q, 1n)
    return sums.map(([a, b], i) => a * (den / b) * (i === 0 || i === 3 ? 3n : 1n))
  }
  function classify(m, s, depth = 32) {
    need(Number.isInteger(depth) && depth >= 8 && depth <= 40, 'Choose 8 to 40 subdivision levels.')
    const c = controls(m, s),
      regions = []
    function walk([a, b, f, d], l, h, n) {
      const state =
        a <= 0n && b <= 0n && f <= 0n && d <= 0n
          ? 'within'
          : a > 0n && b > 0n && f > 0n && d > 0n
            ? 'exceeds'
            : n === 0
              ? 'unresolved'
              : null
      if (state) {
        const prev = regions.at(-1)
        if (prev?.state === state) prev.hi = h
        else regions.push({ state, lo: l, hi: h })
        return
      }
      const mid = (l + h) / 2,
        H = a + 3n * (b + f) + d
      walk([8n * a, 4n * (a + b), 2n * (a + 2n * b + f), H], l, mid, n - 1)
      walk([H, 2n * (b + 2n * f + d), 4n * (f + d), 8n * d], mid, h, n - 1)
    }
    walk(c, 0, 1, depth)
    return { schema: 'continuum.lift-path/1', depth, regions }
  }
  // Re-derive positivity on each claimed interval directly from endpoint values and derivatives.
  // A merged interval may need subdivision since positive polynomials can have negative controls.
  function verify(m, s, packet) {
    try {
      const { depth, regions } = packet
      need(
        packet.schema === 'continuum.lift-path/1' &&
          Number.isInteger(depth) &&
          depth >= 8 &&
          depth <= 40 &&
          Array.isArray(regions) &&
          regions.length <= 12,
        'Bad path record.'
      )
      const d = 1n << BigInt(depth),
        [a, b, c, h] = controls(m, s)
      const value = (t) =>
        a * (d - t) ** 3n + 3n * b * t * (d - t) ** 2n + 3n * c * t * t * (d - t) + h * t ** 3n
      const grad3 = (t) => (b - a) * (d - t) ** 2n + 2n * (c - b) * t * (d - t) + (h - c) * t * t
      let count = 0
      function check(x, y, state) {
        need(++count <= 4096, 'Path budget exceeded.')
        const f = value(x),
          g = value(y),
          p = f + (y - x) * grad3(x),
          q = g - (y - x) * grad3(y)
        if (state === 'within' && [f, p, q, g].every((v) => v <= 0n)) return
        if (state === 'exceeds' && [f, p, q, g].every((v) => v > 0n)) return
        if (state === 'unresolved' && y - x <= 6n) return
        need(y - x > 1n, 'Threshold assertion rejected.')
        const k = (x + y) >> 1n
        check(x, k, state)
        check(k, y, state)
      }
      let pos = 0
      for (const r of regions) {
        const { lo, hi, state } = r
        need(
          pos === lo &&
            typeof hi === 'number' &&
            lo < hi &&
            hi <= 1 &&
            Number.isInteger(hi * 2 ** depth) &&
            ['within', 'exceeds', 'unresolved'].includes(state),
          'Gap, overlap or invalid endpoint.'
        )
        check(BigInt(lo * 2 ** depth), BigInt(hi * 2 ** depth), state)
        pos = hi
      }
      need(pos === 1, 'Missing interval.')
      return { status: 'pass', checked: count }
    } catch (e) {
      return { status: 'hold', reason: e.message }
    }
  }
  const api = Object.freeze({ classify, verify })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else globalThis.ContinuumLiftPath = api
})()
