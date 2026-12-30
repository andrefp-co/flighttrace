'use strict'
// Three-dimensional P82 linear elasticity. Independent of the optional mesh solve.
// No decimal integration, displacement solve, guessed convergence order or coercivity estimate.
;(() => {
  const node = typeof module !== 'undefined' && !!module.exports
  const source = '67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f'
  const pin = 'ca771caafb8a27632517e5969954aa174bcc100c777992da57634bbcd6187616'
  function need(ok, reason) {
    if (!ok) throw Error(reason)
  }
  // Sparse polynomials in x, y and z. The key is the base-32 exponent tuple.
  // Every polynomial has a single positive denominator.
  const X = 1,
    Y = 32,
    Z = 1024
  const degree = (key, axis) => Math.floor(key / axis) % 32
  function gcd(a, b) {
    if (a < 0n) a = -a
    if (b < 0n) b = -b
    while (b) [a, b] = [b, a % b]
    return a
  }
  function poly(m, d = 1n) {
    need(d > 0n, 'Invalid polynomial denominator')
    let g = d
    for (const [i, n] of m) {
      if (!n) m.delete(i)
      else if (g !== 1n) g = gcd(n, g)
    }
    if (g > 1n) for (const [i, n] of m) m.set(i, n / g)
    return { m, d: d / g }
  }
  const rat = (n, d = 1) => poly(new Map([[0, BigInt(n)]]), BigInt(d))
  const val = (a) => (typeof a === 'object' ? a : rat(a))
  const mul = (...xs) =>
    xs.map(val).reduce((a, b) => {
      const m = new Map()
      for (const [i, s] of a.m)
        for (const [j, t] of b.m) {
          for (const k of [X, Y, Z]) need(degree(i, k) + degree(j, k) < 32, 'Degree overflow')
          m.set(i + j, (m.get(i + j) || 0n) + s * t)
        }
      return poly(m, a.d * b.d)
    })
  const add = (...xs) =>
    xs.map(val).reduce((a, b) => {
      const m = new Map()
      for (const [i, n] of a.m) m.set(i, n * b.d)
      for (const [i, n] of b.m) m.set(i, (m.get(i) || 0n) + n * a.d)
      return poly(m, a.d * b.d)
    })
  const sub = (a, b) => add(a, mul(-1, b))
  const sq = (a) => mul(a, a)
  const scalar = (a) => {
    need(
      [...a.m.keys()].every((i) => !i),
      'Unintegrated polynomial'
    )
    return a.m.get(0) || 0n
  }
  const div = (a, b) => mul(a, rat(val(b).d, scalar(val(b))))
  const eq = (a, b) => need(!sub(a, b).m.size, 'Field compatibility failed')
  const [x, y, z] = [X, Y, Z].map((i) => poly(new Map([[i, 1n]])))
  function diff(a, k) {
    const m = new Map()
    for (const [i, n] of val(a).m) {
      const e = degree(i, k)
      if (e) m.set(i - k, n * BigInt(e))
    }
    return poly(m, val(a).d)
  }
  function at(a, k, point) {
    const q = val(point),
      n = scalar(q)
    let ans = rat(0)
    for (const [i, t] of val(a).m) {
      const e = degree(i, k)
      ans = add(ans, poly(new Map([[i - k * e, t * n ** BigInt(e)]]), val(a).d * q.d ** BigInt(e)))
    }
    return ans
  }
  function integrate(a, k, l, r) {
    const left = val(l),
      right = val(r)
    const ln = scalar(left),
      rn = scalar(right)
    let ans = rat(0)
    for (const [i, t] of a.m) {
      const e = degree(i, k),
        p = BigInt(e + 1)
      const coeff = rat((rn * left.d) ** p - (ln * right.d) ** p, (left.d * right.d) ** p * p)
      ans = add(ans, mul(poly(new Map([[i - k * e, t]]), a.d), coeff))
    }
    return ans
  }
  const h = rat(3, 4),
    b = rat(31399, 1000),
    end = rat(321, 10)
  function volume(a, x0, x1, y0, y1) {
    return mul(4, integrate(integrate(integrate(a, Z, mul(-1, h), h), X, x0, x1), Y, y0, y1))
  }

  // An admissible displacement, zero at and beyond the inscribed span ends.
  // Optimize its single amplitude analytically by maximizing 2L(v) - a(v,v).
  function primal(border, beta, drop) {
    const B = add(div(b, 4), div(1, mul(12, b))),
      A = sub(B, rat(1, 4))
    const C = sub(mul(B, sq(b), rat(1, 2)), mul(b, add(sq(b), 1), rat(1, 12)))
    const inner = add(C, rat(1, 48), mul(rat(-1, 2), A, sq(y)), mul(rat(1, 48), sq(sq(y))))
    const outer = add(C, mul(rat(-1, 2), B, sq(y)), mul(rat(1, 12), y, add(sq(y), 1)))
    const ramp = div(sub(b, y), sub(b, border)),
      tail = div(sub(b, y), sub(b, drop))
    const regions = [
      [0, 1, inner, 1, 1],
      [1, border, outer, 1, 1],
      [border, drop, outer, ramp, 1],
      [drop, b, outer, ramp, tail],
    ]
    let energy = rat(0),
      work = rat(0),
      last
    for (const [lo, hi, w, taper, eta] of regions) {
      const slope = diff(w, Y),
        f = mul(taper, diff(slope, Y))
      const u = [
        mul(-1, beta, x, z, f),
        mul(z, slope),
        add(
          mul(-1, w),
          mul(div(beta, 2), sub(sq(x), 3), f),
          mul(rat(-3, 14), sub(eta, mul(beta, taper)), sub(sq(z), rat(3, 16)), diff(slope, Y))
        ),
      ]
      if (last) u.forEach((v, i) => eq(at(v, Y, lo), last[i]))
      else {
        eq(at(u[1], Y, 0), 0)
        const down = mul(-1, at(u[2], Z, h))
        work = integrate(integrate(down, X, 0, 1), Y, 0, 1)
      }
      last = u.map((v) => at(v, Y, hi))
      eq(at(u[0], X, 0), 0)
      const grad = u.map((v) => [X, Y, Z].map((k) => diff(v, k)))
      const diag = grad.map((g, i) => g[i])
      const shear = [
        [0, 1],
        [1, 2],
        [0, 2],
      ].map(([i, j]) => add(grad[i][j], grad[j][i]))
      const density = add(
        mul(1200, sq(add(...diag))),
        mul(1600, add(...diag.map(sq))),
        mul(800, add(...shear.map(sq)))
      )
      energy = add(energy, volume(density, 0, 3, lo, hi))
    }
    last.forEach((v) => eq(v, 0))
    return div(sq(work), energy)
  }
  // Equilibrated stress generated by in-plane bending moments.
  // sigma_ab=G'' B_ab, sigma_az=-G' (div B)_a, sigma_zz=G div div B.
  const trims = [
    [25, 3144],
    [50, 3154],
    [75, 3172],
    [90, 3190],
    [100, 3210],
  ]
  function dual(A, border, k) {
    const t = div(add(z, h), mul(2, h)),
      G = mul(sq(t), sub(3, mul(2, t)))
    const dz = diff(G, Z),
      ddz = diff(dz, Z)
    const middle = sub(A, div(sq(y), 4))
    const outer = sub(add(A, rat(1, 4)), div(y, 2))
    const width = sub(b, border),
      r = div(sub(b, y), width)
    // C1 quartic from full-width bending at the inner end to the narrow ribbon.
    const blend = mul(
      sq(r),
      add(
        mul(at(outer, Y, border), sub(3, mul(2, r))),
        mul(div(width, 2), sub(r, 1)),
        mul(k, sq(sub(1, r)))
      )
    )
    const regions = [
      [0, 1, middle, middle],
      [1, border, outer, outer],
      [border, b, outer, blend],
      [b, end, outer, 0],
    ]
    let result = rat(0)
    const across = new Map()
    for (const [left, right, n, P] of [
      [0, 1, rat(1, 2), sub(div(sq(x), 6), rat(1, 2))],
      [1, 3, 0, mul(rat(-1, 12), sq(sub(3, x)))],
    ]) {
      let previous
      for (const [lo, hi, M, H] of regions) {
        const xx = rat(0)
        const xy = mul(rat(1, 2), diff(P, X), diff(H, Y))
        const yy = sub(mul(n, M), mul(sub(n, rat(1, 6)), H))
        const zz = add(diff(diff(xx, X), X), mul(2, diff(diff(xy, X), Y)), diff(diff(yy, Y), Y))
        const sx = mul(ddz, xx),
          sy = mul(ddz, yy),
          sz = mul(G, zz)
        const sxy = mul(ddz, xy)
        const sxz = mul(-1, dz, add(diff(xx, X), diff(xy, Y))),
          syz = mul(-1, dz, add(diff(yy, Y), diff(xy, X)))
        eq(add(diff(sx, X), diff(sxy, Y), diff(sxz, Z)), 0)
        eq(add(diff(sy, Y), diff(sxy, X), diff(syz, Z)), 0)
        eq(add(diff(sxz, X), diff(syz, Y), diff(sz, Z)), 0)
        eq(at(sz, Z, h), lo === 0 && left === 0 ? rat(-1, 4) : 0)
        for (const v of [sxz, syz, sz]) eq(at(v, Z, mul(-1, h)), 0)
        for (const v of [sxz, syz]) eq(at(v, Z, h), 0)
        const tx = [sx, sxy, sxz],
          ty = [sy, sxy, syz]
        if (left === 0) {
          eq(at(sxz, X, 0), 0)
          eq(at(sxy, X, 0), 0)
          across.set(
            lo,
            tx.map((v) => at(v, X, 1))
          )
        } else {
          tx.forEach((v, i) => {
            eq(at(v, X, 1), across.get(lo)[i])
            eq(at(v, X, 3), 0)
          })
        }
        if (previous) ty.forEach((v, i) => eq(at(v, Y, lo), previous[i]))
        else {
          eq(at(syz, Y, 0), 0)
          eq(at(sxy, Y, 0), 0)
        }
        previous = ty.map((v) => at(v, Y, hi))
        if (hi === end && left === 1) previous.forEach((v) => eq(v, 0))
        const norm = add(sq(sx), sq(sy), sq(sz), mul(2, add(sq(sxy), sq(sxz), sq(syz))))
        const density = div(sub(norm, mul(rat(3, 13), sq(add(sx, sy, sz)))), 1600)
        result = add(result, volume(density, left, right, lo, hi))
        if (hi === end && !left) {
          let previousX = 0
          for (const [xMax, yMin] of trims) {
            result = sub(result, volume(density, previousX, rat(xMax, 100), rat(yMin, 100), end))
            previousX = rat(xMax, 100)
          }
        }
      }
    }
    return result
  }

  // The byte pin fixes the entire oriented source triangulation. Additionally
  // check the geometric facts required by the support and bore exclusions.
  async function geometry(p) {
    need(p?.id === 'P82' && p.part?.material === 'PETG' && !p.edit?.omit, 'Restore stock P82.')
    const v = p.pos
    need(
      v instanceof Float32Array && v.length === 5364 && v.buffer instanceof ArrayBuffer,
      'Unexpected P82 surface.'
    )
    const snapshot = new Float32Array(v)
    const digest = await globalThis.crypto.subtle.digest('SHA-256', snapshot)
    const hash = Array.from(new Uint8Array(digest), (c) => c.toString(16).padStart(2, '0')).join('')
    need(hash === pin, 'Only the original P82 position and profile are supported.')
    const q = (n) => {
      // All x,y entries are exact binary32 and lie on this integer grid.
      const scaled = n * 1048576
      need(Number.isSafeInteger(scaled), 'Unexpected coordinate.')
      return BigInt(scaled) * 100n
    }
    const ring = [new Map(), new Map()]
    const lo = snapshot[2]
    let z0 = lo,
      z1 = lo
    for (let i = 0; i < snapshot.length; i += 3) {
      const x = snapshot[i] - 115,
        y = snapshot[i + 1],
        z = snapshot[i + 2]
      z0 = Math.min(z, z0)
      z1 = Math.max(z, z1)
      if (Math.abs(x) === 3 && Math.abs(y) === 38) continue
      need(10n * q(Math.abs(y)) >= 31399n * 1048576n, 'Trial displacement crosses a support.')
      ring[+(y > 0)].set([x, y].join(','), [q(x), q(Math.abs(y))])
    }
    need(z1 - z0 === 1.5, 'Unexpected thickness.')
    const orient = ([x, y], [u, v], [r, s]) => (u - x) * (s - y) - (v - y) * (r - x)
    for (const wall of ring) {
      const points = [...wall.values()]
      need(points.length === 72, 'Bore boundary missing.')
      const angle = ([x, y]) => Math.atan2(Number(y - 3250n * 1048576n), Number(x))
      points.sort((p, q) => angle(p) - angle(q))
      for (const [i, a] of points.entries()) {
        const b = points[(i + 1) % 72]
        need(
          points.every((c) => orient(a, b, c) >= 0n),
          'Expected convex bore.'
        )
        for (const [X, Y] of trims)
          for (const sign of [-1, 1]) {
            const corner = [BigInt(sign * X) * 1048576n, BigInt(Y) * 1048576n]
            need(orient(a, b, corner) > 0n, 'Stress support extends beyond the fixed wall.')
          }
      }
    }
    return () => p.id === 'P82' && p.part?.material === 'PETG' && p.pos === v &&
      !p.edit?.omit && snapshot.every((x, i) => Object.is(x, v[i]))
  }
  const scale = 1000000n
  const ceil = (a, b) => (a + b - 1n) / b
  const asMm = (n) => Number(n) / Number(scale)
  // Return exact fractions for audit. The display endpoints are outward-rounded
  // integer millionths of a millimetre. Decimal strings carry those exact values.
  function interval() {
    const L = primal(rat(139, 5), rat(27, 100), rat(156, 5))
    const U = dual(rat(83, 10), rat(144, 5), rat(-45, 2))
    need(
      scalar(L) > 0n && scalar(sub(U, L)) > 0n && scalar(sub(1, U)) > 0n,
      'Invalid compliance bounds.'
    )
    return { L, U }
  }
  const fraction = (v) => scalar(v).toString() + '/' + v.d.toString()
  function enclosure(L, U) {
    const l = (scalar(L) * scale) / L.d,
      u = ceil(scalar(U) * scale, U.d)
    return {
      lowerMm: asMm(l),
      upperMm: asMm(u),
      gapMm: asMm(u - l),
      lowerExact: fraction(L),
      upperExact: fraction(U),
      lowerMillionths: Number(l),
      upperMillionths: Number(u),
    }
  }
  // For an estimate in exact integer millionths, this bounds total discrepancy
  // to the PDE output. A mesh residual is not a discretization estimate.
  function errorMillionths(n) {
    need(
      Number.isSafeInteger(n) && Math.abs(n) <= 5000000,
      'Expected signed integer millionths of a millimetre.'
    )
    const { L, U } = interval()
    const value = rat(n, scale)
    const distance = (a) => {
      const r = sub(value, a),
        k = scalar(r)
      return ceil((k < 0n ? -k : k) * scale, r.d)
    }
    const a = distance(L),
      b = distance(U)
    return Number(a > b ? a : b)
  }
  const hold = (reason) => ({
    status: 'hold',
    id: 'P82',
    source,
    reason,
    designRelease: 'hold',
    stressStatus: 'hold',
  })
  const quantity = 'mean downward displacement over the loaded patch'
  const method = 'kinematic and complementary energy'
  const scope =
    'Linear isotropic 3D model, bore walls fixed. Uniform central pressure differs from the three point loads. No stress, clearance or physical error bound.'
  async function review(parts, { signal } = {}) {
    try {
      signal?.throwIfAborted()
      need(Array.isArray(parts) && parts.length === 96, 'Use the 96-part Article 14 XR assembly.')
      const bars = parts.filter((p) => p.id === 'P82')
      need(bars.length === 1, 'Expected one P82 retaining bar.')
      const unchanged = await geometry(bars[0])
      signal?.throwIfAborted()
      const current = parts.filter((p) => p?.id === 'P82')
      need(parts.length === 96 && current.length === 1 && current[0] === bars[0] && unchanged(),
        'Geometry or material changed during review.')
      const { L, U } = interval()
      return {
        status: 'pass',
        id: 'P82',
        source,
        surface: pin,
        loadN: 1,
        pressureMPa: 0.25,
        patchMm: [2, 2],
        quantity,
        method,
        ...enclosure(L, U),
        scope,
        designRelease: 'hold',
        stressStatus: 'hold',
      }
    } catch (e) {
      return hold(signal?.aborted ? 'Cancelled.' : e.message || 'P82 enclosure unavailable.')
    }
  }
  function certify(candidate) {
    const { L, U } = interval()
    const expected = enclosure(L, U)
    need(
      candidate && typeof candidate === 'object' &&
        [null, Object.prototype].includes(Object.getPrototypeOf(candidate)) &&
        Reflect.ownKeys(candidate).length === Object.keys(expected).length + 12 &&
        ['status', 'id', 'source', 'surface', 'loadN', 'pressureMPa', 'patchMm', 'quantity',
          'method', 'scope', 'designRelease', 'stressStatus', ...Object.keys(expected)]
          .every((k) => Object.hasOwn(Object.getOwnPropertyDescriptor(candidate, k) || {}, 'value')) &&
        candidate?.status === 'pass' &&
        candidate.id === 'P82' &&
        candidate.source === source &&
        candidate.surface === pin &&
        candidate.loadN === 1 &&
        candidate.pressureMPa === 0.25 &&
        candidate.quantity === quantity &&
        candidate.method === method &&
        candidate.scope === scope &&
        Array.isArray(candidate.patchMm) &&
        Reflect.ownKeys(candidate.patchMm).length === 3 &&
        candidate.patchMm.length === 2 &&
        candidate.patchMm[0] === 2 &&
        candidate.patchMm[1] === 2 &&
        candidate.designRelease === 'hold' &&
        candidate.stressStatus === 'hold' &&
        Object.keys(expected).every((k) => candidate[k] === expected[k]),
      'Incorrect or unsupported P82 enclosure.'
    )
    return true
  }
  const api = Object.freeze({ review, certify, errorMillionths })
  if (node) module.exports = api
  else globalThis.FTBound92 = api
})()
