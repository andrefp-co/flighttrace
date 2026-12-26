'use strict'
// A dependency-free, local level-lift requirement check. No trim or stall model.
;(() => {
  const stock = /* STOCK */ []
  const models = Object.freeze(stock.map((m) => Object.freeze(m)))
  const need = (p, m) => {
    if (!p) throw Error(m)
  }
  const valid = (x, a, b, k) => {
    need(Number.isFinite(x) && x >= a && x <= b, 'Unsupported ' + k)
    return x
  }
  const label = (v) =>
    String(v)
      .replace(/[\u0000-\u001f<>]/g, '')
      .slice(0, 96)
  function fromDesign(d) {
    need(d && typeof d === 'object' && !Array.isArray(d), 'Supply a solved design.')
    return Object.freeze({
      id: 'design',
      name: label(d.name || 'Local design'),
      massKg: valid(d.massKg ?? d.mass, 0.01, 1e6, 'mass'),
      areaM2: valid(d.areaM2 ?? d.area, 0.001, 1e4, 'area'),
      spanM: valid(d.spanM ?? d.span, 0.01, 500, 'span'),
      speedMps: valid(d.speedMps ?? d.speed ?? 18, 0.1, 1000, 'speed'),
      source: label(d.revision ?? 'Local SI inputs'),
    })
  }
  function request(id, opts = {}) {
    const model = typeof id === 'string' ? models.find((m) => m.id === id) : fromDesign(id)
    need(model, 'Unknown aircraft.')
    need(
      opts &&
        typeof opts === 'object' &&
        !Array.isArray(opts) &&
        Object.keys(opts).every((k) =>
          ['addedPct', 'density', 'speedMps', 'limit', 'loadFactor'].includes(k)
        ),
      'Unknown operating condition.'
    )
    const pick = (k, v, lo, hi) => valid(Object.hasOwn(opts, k) ? opts[k] : v, lo, hi, k)
    return {
      model,
      addedPct: pick('addedPct', 10, 0, 200),
      density: pick('density', 1, 0.01, 1.225),
      speedMps: pick('speedMps', model.speedMps, 0.1, 1000),
      limit: pick('limit', 1, 0.01, 10),
      loadFactor: pick('loadFactor', 1, 1, 10),
    }
  }
  // Every input denotes its JSON decimal representation. Internally use unbounded integers.
  function rational(x) {
    const [s, e = '0'] = String(x).split('e'),
      [a, b = ''] = s.split('.')
    const n = BigInt(a + b),
      k = b.length - Number(e)
    return [n * 10n ** BigInt(Math.max(0, -k)), 10n ** BigInt(Math.max(0, k))]
  }
  const mult = (...qs) => qs.reduce(([a, b], [c, d]) => [a * c, b * d], [1n, 1n])
  const inv = ([a, b]) => [b, a]
  const ceilSatisfies = ([a, b], [c, d]) => a * d <= b * c
  function floorRoot(n) {
    if (n < 2n) return n
    let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2))
    for (;;) {
      const y = (x + n / x) >> 1n
      if (y >= x) return x
      x = y
    }
  }
  const ticks = 100000000n
  function bound([a, b], root = false) {
    const t = root ? floorRoot((a * ticks * ticks) / b) : (a * ticks) / b
    // One spare tick at each end protects the numeric presentation.
    need(t < 2n ** 50n, 'Output exceeds presentation precision.')
    const display = (x) => Number(x) / Number(ticks)
    return [display(t > 0n ? t - 1n : 0n), display(t + 2n)]
  }
  function run(id, opts) {
    const q = request(id, opts),
      [a, b] = rational(q.addedPct)
    const scale = mult(
      [196133n, 10000n],
      rational(q.model.massKg),
      [100n * b + a, 100n * b],
      rational(q.loadFactor),
      inv(rational(q.density)),
      inv(rational(q.model.areaM2))
    )
    const v = inv(rational(q.speedMps)),
      peak = mult(scale, v, v),
      threshold = rational(q.limit)
    return {
      schema: 'continuum.lift/1',
      request: q,
      result: {
        peakCL: bound(peak),
        minSpeedMps: bound(mult(scale, inv(threshold)), true),
        decision: ceilSatisfies(peak, threshold) ? 'within' : 'exceeds',
      },
    }
  }
  function matches(a, b) {
    if (a === b) return true
    if (
      !a ||
      !b ||
      typeof a !== 'object' ||
      typeof b !== 'object' ||
      Array.isArray(a) !== Array.isArray(b)
    )
      return false
    const ks = Object.keys(a)
    return (
      ks.length === Object.keys(b).length &&
      ks.every((k) => Object.hasOwn(b, k) && matches(a[k], b[k]))
    )
  }
  // Review by cross-multiplying the force balance. No inversion or square root.
  function verify(id, opts, p) {
    try {
      const q = request(id, opts)
      need(
        p?.schema === 'continuum.lift/1' && Object.keys(p).length === 3 && matches(q, p.request),
        'Different model or conditions.'
      )
      const r = p.result
      need(r && Object.keys(r).length === 3, 'Incomplete claim.')
      const [a, b] = rational(q.addedPct)
      const weight = mult(
        rational(q.model.massKg),
        [980665n, 100000n],
        [a + 100n * b, 100n * b],
        rational(q.loadFactor)
      )
      function force(v, c) {
        return mult(
          [1n, 2n],
          rational(q.density),
          rational(v),
          rational(v),
          rational(q.model.areaM2),
          rational(c)
        )
      }
      function interval(z, calc) {
        need(
          Array.isArray(z) &&
            z.length === 2 &&
            z.every((x) => Number.isFinite(x) && x >= 0 && x < 12000000) &&
            z[0] <= z[1],
          'Invalid bracket.'
        )
        const [l, u] = z.map(rational)
        need((u[0] * l[1] - u[1] * l[0]) * 100000000n <= 4n * u[1] * l[1], 'Claim too wide.')
        need(
          ceilSatisfies(calc(z[0]), weight) && ceilSatisfies(weight, calc(z[1])),
          'Force is not bracketed.'
        )
      }
      interval(r.peakCL, (c) => force(q.speedMps, c))
      interval(r.minSpeedMps, (v) => force(v, q.limit))
      need(
        r.decision === (ceilSatisfies(weight, force(q.speedMps, q.limit)) ? 'within' : 'exceeds'),
        'Incorrect decision.'
      )
      return {
        status: 'pass',
        reason: 'Demand and required speed enclosed for the complete input box.',
        checked: 3,
      }
    } catch (e) {
      return { status: 'hold', reason: e.message }
    }
  }
  const api = Object.freeze({ models, fromDesign, run, verify })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else globalThis.ContinuumFleet = api
})()
