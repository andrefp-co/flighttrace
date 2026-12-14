'use strict'
// Small, reproducible verification problems in SI. Each model has a closed-form check.
const Studies = (() => {
  function solve({
    kind = 'beam',
    n = 16,
    length = 0.25,
    width = 0.025,
    depth = 0.005,
    E = 69e9,
    force = 10,
    gap = 0.004,
    gradient = 50,
    mu = 0.001,
    rho = 1000,
  } = {}) {
    if (!Number.isInteger(n) || n < 2 || n > 64) throw Error('Use 2 to 64 elements')
    if (
      ![length, width, depth, E, force, gap, gradient, mu, rho].every(
        (x) => Number.isFinite(x) && x >= 1e-9 && x <= 1e13
      )
    )
      throw Error('Use positive finite values in SI')
    const beam = kind === 'beam'
    if (!beam && kind !== 'channel') throw Error('Choose beam or channel')
    const count = beam ? n * 2 : n - 1,
      h = (beam ? length : gap) / n,
      I = (width * depth ** 3) / 12
    const K = Array.from({ length: count }, () => new Float64Array(count + 1))
    if (beam) {
      // Cubic Hermite interpolation, displacement and slope at each free node.
      const ke = [
        [12, 6 * h, -12, 6 * h],
        [6 * h, 4 * h * h, -6 * h, 2 * h * h],
        [-12, -6 * h, 12, -6 * h],
        [6 * h, 2 * h * h, -6 * h, 4 * h * h],
      ]
      for (let e = 0; e < n; e++)
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 4; j++) {
            const a = 2 * e - 2 + i,
              b = 2 * e - 2 + j
            if (a >= 0 && b >= 0) K[a][b] += (ke[i][j] * E * I) / h ** 3
          }
      K[count - 2][count] = force
    } else {
      // Steady momentum balance between stationary parallel plates.
      for (let i = 0; i < count; i++) {
        if (i) K[i][i - 1] = -1
        K[i][i] = 2
        if (i < count - 1) K[i][i + 1] = -1
        K[i][count] = (gradient * h * h) / mu
      }
    }
    for (let i = 0; i < count; i++) {
      let pivot = i
      for (let j = i + 1; j < count; j++) if (Math.abs(K[j][i]) > Math.abs(K[pivot][i])) pivot = j
      ;[K[pivot], K[i]] = [K[i], K[pivot]]
      for (let j = i + 1; j < count; j++) {
        const f = K[j][i] / K[i][i]
        for (let k = i; k <= count; k++) K[j][k] -= f * K[i][k]
      }
    }
    const x = new Float64Array(count)
    for (let i = count - 1; i >= 0; i--) {
      let v = K[i][count]
      for (let j = i + 1; j < count; j++) v -= K[i][j] * x[j]
      x[i] = v / K[i][i]
      if (!Number.isFinite(x[i])) throw Error('Ill-conditioned system')
    }
    const profile = Array.from({ length: n + 1 }, (_, i) => [
      i * h,
      i === 0 ? 0 : beam ? x[2 * i - 2] : i === n ? 0 : x[i - 1],
    ])
    const value = beam ? x[count - 2] : x.reduce((a, v) => a + v, 0) / n
    const exact = beam ? (force * length ** 3) / (3 * E * I) : (gradient * gap ** 2) / (12 * mu)
    const Re = (2 * gap * rho * value) / mu
    return {
      kind,
      n,
      profile,
      value,
      exact,
      relativeError: Math.abs(value / exact - 1),
      ...(beam
        ? {
            rootStressPa: (force * length * depth) / (2 * I),
            warning:
              length / depth < 10 || value > 0.05 * length
                ? 'Check slenderness and small-deflection assumptions.'
                : '',
          }
        : { Re, warning: Re > 1000 ? 'Check laminar-flow assumption.' : '' }),
    }
  }
  return { solve }
})()
if (typeof module !== 'undefined') module.exports = Studies
