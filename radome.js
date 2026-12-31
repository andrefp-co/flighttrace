'use strict'
// Plane wave through one flat dielectric wall. Exact for a uniform, isotropic, non-magnetic
// slab. Curvature, ribs, infill patterns and the antenna near field are not modelled.
// See docs/REVIEW-CHECKS.md for the equations and the worked checks.
;(() => {
  const c0 = 299792458
  const fail = (reason) => ({ ok: false, reason })
  // Complex helpers on [re, im] pairs.
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]]
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
  const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]
  const div = (a, b) => {
    const d = b[0] * b[0] + b[1] * b[1]
    return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]
  }
  const abs2 = (a) => a[0] * a[0] + a[1] * a[1]
  // Principal square root, then the branch that decays into the wall.
  function root(a) {
    const m = Math.hypot(a[0], a[1])
    const re = Math.sqrt((m + a[0]) / 2),
      im = Math.sign(a[1] || 1) * Math.sqrt((m - a[0]) / 2)
    return im > 0 ? [-re, -im] : [re, im]
  }
  const expj = (z) => {
    // exp(-j z) for complex z = [re, im]
    const g = Math.exp(z[1])
    return [g * Math.cos(z[0]), -g * Math.sin(z[0])]
  }
  function checked(x) {
    const v = { angleDeg: 0, lossTangent: 0, polarization: 'TE', ...x }
    if (!(v.frequencyHz >= 1e6 && v.frequencyHz <= 3e11))
      return fail('frequencyHz must be between 1 MHz and 300 GHz.')
    if (!(v.thicknessM >= 0 && v.thicknessM <= 1)) return fail('thicknessM must be 0 to 1 m.')
    if (!(v.permittivity >= 1 && v.permittivity <= 100))
      return fail('permittivity must be between 1 and 100.')
    if (!(v.lossTangent >= 0 && v.lossTangent <= 1)) return fail('lossTangent must be 0 to 1.')
    if (!(v.angleDeg >= 0 && v.angleDeg < 90)) return fail('angleDeg must be 0 to under 90.')
    if (!['TE', 'TM'].includes(v.polarization)) return fail('polarization must be TE or TM.')
    return v
  }
  function wall(x) {
    const v = checked(x)
    if (v.ok === false) return v
    const k0 = (2 * Math.PI * v.frequencyHz) / c0
    const theta = (v.angleDeg * Math.PI) / 180
    const eps = [v.permittivity, -v.permittivity * v.lossTangent]
    const cos = Math.cos(theta),
      sin2 = Math.sin(theta) ** 2
    // Normal wavenumbers divided by k0, in air and in the wall.
    const n0 = [cos, 0],
      n1 = root(sub(eps, [sin2, 0]))
    const r =
      v.polarization === 'TE'
        ? div(sub(n0, n1), add(n0, n1))
        : div(sub(mul(eps, n0), n1), add(mul(eps, n0), n1))
    const phase = [n1[0] * k0 * v.thicknessM, n1[1] * k0 * v.thicknessM]
    const once = expj(phase),
      twice = expj([2 * phase[0], 2 * phase[1]])
    const r2 = mul(r, r),
      den = sub([1, 0], mul(r2, twice))
    const reflected = div(mul(r, sub([1, 0], twice)), den)
    const through = div(mul(sub([1, 0], r2), once), den)
    const transmission = abs2(through),
      reflection = abs2(reflected)
    // Phase delay beyond the same thickness of air, wrapped to one turn.
    let delay = -Math.atan2(through[1], through[0]) - k0 * v.thicknessM * cos
    delay = ((delay % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
    return {
      ok: true,
      transmission,
      reflection,
      absorbed: Math.max(0, 1 - transmission - reflection),
      lossDb: -10 * Math.log10(transmission),
      returnLossDb: reflection > 0 ? -10 * Math.log10(reflection) : Infinity,
      phaseDelayDeg: (delay * 180) / Math.PI,
      wavelengthM: c0 / v.frequencyHz,
    }
  }
  // Thickness of the n-th half-wave wall, where reflections from the two faces cancel.
  function halfWave(frequencyHz, permittivity, angleDeg = 0, order = 1) {
    const s = Math.sin((angleDeg * Math.PI) / 180) ** 2
    if (!(frequencyHz > 0 && permittivity > s && Number.isInteger(order) && order > 0)) return null
    return (order * c0) / (2 * frequencyHz * Math.sqrt(permittivity - s))
  }
  const span = (value, name) => {
    const list = Array.isArray(value) ? value : [value]
    if (!list.length || list.length > 2 || !list.every(Number.isFinite))
      throw Error(name + ' must be a number or a [low, high] pair.')
    return list.length === 1 ? [list[0], list[0]] : [Math.min(...list), Math.max(...list)]
  }
  const steps = ([lo, hi], n) =>
    lo === hi ? [lo] : Array.from({ length: n }, (_, i) => lo + ((hi - lo) * i) / (n - 1))
  // Worst one-way loss of a wall over a band, a range of angles, both polarizations and an
  // uncertain permittivity, plus the thickness windows that stay under the loss limit.
  function review(x) {
    let frequency, permittivity, angle
    try {
      frequency = span(x?.frequencyHz, 'frequencyHz')
      permittivity = span(x?.permittivity, 'permittivity')
      angle = span(x?.angleDeg ?? 0, 'angleDeg')
    } catch (e) {
      return fail(e.message)
    }
    const limitDb = x.limitDb ?? 0.5,
      maxThicknessM = x.maxThicknessM ?? 0.01,
      polarizations = x.polarization ? [x.polarization] : ['TE', 'TM']
    if (!(limitDb > 0 && limitDb <= 20)) return fail('limitDb must be above 0 and up to 20.')
    if (!(maxThicknessM > 0 && maxThicknessM <= 0.2))
      return fail('maxThicknessM must be up to 0.2.')
    const cases = []
    for (const f of steps(frequency, 5))
      for (const e of steps(permittivity, 5))
        for (const a of steps(angle, 7))
          for (const p of polarizations)
            cases.push({
              frequencyHz: f,
              permittivity: e,
              angleDeg: a,
              polarization: p,
              lossTangent: x.lossTangent ?? 0,
            })
    const first = wall({ ...cases[0], thicknessM: 0 })
    if (!first.ok) return first
    const worst = (thicknessM) => {
      let loss = 0,
        at = null
      for (const c of cases) {
        const w = wall({ ...c, thicknessM })
        if (w.lossDb > loss) {
          loss = w.lossDb
          at = c
        }
      }
      return { lossDb: loss, at }
    }
    const count = 2000,
      windows = []
    let open = null
    for (let i = 0; i <= count; i++) {
      const t = (maxThicknessM * i) / count
      const good = worst(t).lossDb <= limitDb
      if (good && open === null) open = t
      if ((!good || i === count) && open !== null) {
        windows.push([open, good ? t : (maxThicknessM * (i - 1)) / count])
        open = null
      }
    }
    const out = {
      ok: true,
      limitDb,
      windowsM: windows,
      halfWaveM: halfWave(
        (frequency[0] + frequency[1]) / 2,
        (permittivity[0] + permittivity[1]) / 2
      ),
      cases: cases.length,
      notes: [
        'Flat uniform wall and a plane wave. Printed infill, ribs and curvature change the result.',
        'Permittivity and loss tangent must be measured or taken from a datasheet at this frequency.',
      ],
    }
    if (Number.isFinite(x.thicknessM)) {
      const w = worst(x.thicknessM)
      out.thicknessM = x.thicknessM
      out.worstLossDb = w.lossDb
      out.worstCase = w.at
      out.within = w.lossDb <= limitDb
    }
    if (Number.isFinite(x.minPrintableM)) {
      // A thin wall is only buildable if the first window reaches the printable floor.
      out.minPrintableM = x.minPrintableM
      out.buildableWindowsM = windows
        .filter(([, hi]) => hi >= x.minPrintableM)
        .map(([lo, hi]) => [Math.max(lo, x.minPrintableM), hi])
      out.thinWallBuildable =
        windows.length > 0 && windows[0][0] === 0 && windows[0][1] >= x.minPrintableM
    }
    return out
  }
  const api = Object.freeze({ wall, halfWave, review })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  if (typeof window !== 'undefined') window.Radome = api
})()
