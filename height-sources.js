'use strict'
// Common-cause review for redundant height sources. A cross-check between sources can only
// see a fault that moves them apart. A cause that moves every source together passes any
// comparison and carries straight into the estimate. This module works from the causes the
// engineer declares. It cannot discover a dependency that was not listed.
// See docs/REVIEW-CHECKS.md.
;(() => {
  const fail = (reason) => ({ ok: false, reason })
  // Starting lists only. Edit them for the installation under review.
  const typical = Object.freeze({
    barometer: ['static pressure field', 'pressure reference setting', 'temperature model'],
    gnss: ['satellite geometry and atmosphere', 'antenna multipath', 'vertical datum model'],
    lidar: ['ground surface and vegetation', 'attitude solution', 'lever arm', 'time base'],
    radarAltimeter: [
      'ground surface and vegetation',
      'attitude solution',
      'lever arm',
      'time base',
    ],
  })
  // Standard normal distribution function, absolute error below 1.5e-7.
  function phi(x) {
    const t = 1 / (1 + 0.3275911 * Math.abs(x) * Math.SQRT1_2)
    const poly =
      t *
      (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))))
    const erf = 1 - poly * Math.exp((-x * x) / 2)
    return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2
  }
  function median(list) {
    const a = [...list].sort((p, q) => p - q),
      m = a.length >> 1
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2
  }
  function analyze(x) {
    if (!x || !Array.isArray(x.sources) || x.sources.length < 2)
      return fail('List at least two height sources.')
    if (x.sources.length > 16) return fail('At most 16 sources.')
    const estimator = x.estimator ?? 'median'
    if (!['mean', 'weighted', 'median'].includes(estimator))
      return fail('estimator must be mean, weighted or median.')
    const gateM = x.gateM,
      biasM = x.biasM
    if (!(gateM > 0) || !Number.isFinite(gateM)) return fail('gateM must be a positive number.')
    if (!Number.isFinite(biasM) || biasM === 0) return fail('biasM must be a non-zero number.')
    const names = new Set()
    const sources = []
    for (const s of x.sources) {
      const name = String(s?.name ?? '')
      if (!name || names.has(name)) return fail('Each source needs a unique name.')
      names.add(name)
      if (!Array.isArray(s.causes) || !s.causes.every((c) => typeof c === 'string' && c))
        return fail('Each source needs a list of causes. Use an empty list only with intent.')
      const sigmaM = s.sigmaM ?? 0,
        weight = s.weight ?? 1
      if (!(sigmaM >= 0) || !(weight > 0)) return fail('sigmaM must be 0 or more, weight positive.')
      sources.push({ name, causes: [...new Set(s.causes)], sigmaM, weight })
    }
    const n = sources.length
    const total = sources.reduce((sum, s) => sum + s.weight, 0)
    const estimate = (readings) =>
      estimator === 'median'
        ? median(readings)
        : estimator === 'mean'
          ? readings.reduce((a, b) => a + b, 0) / n
          : readings.reduce((a, b, i) => a + b * sources[i].weight, 0) / total
    const causes = [...new Set(sources.flatMap((s) => s.causes))]
    const size = Math.abs(biasM)
    const rows = causes.map((cause) => {
      const hit = sources.map((s) => s.causes.includes(cause))
      const affected = sources.filter((_, i) => hit[i]).map((s) => s.name)
      const m = affected.length
      const readings = hit.map((h) => (h ? biasM : 0))
      const errorM = estimate(readings)
      // Any comparison between sources sees at most the bias itself, and nothing if all move.
      const residualM = m === n ? 0 : size
      const detected = residualM > gateM
      let outcome, afterM
      if (m === n) {
        outcome = 'undetectable'
        afterM = biasM
      } else if (!detected) {
        outcome = 'below gate'
        afterM = errorM
      } else if (2 * m > n) {
        // A vote sides with the affected majority and rejects the healthy sources.
        outcome = 'majority affected'
        afterM = biasM
      } else if (2 * m === n) {
        outcome = 'ambiguous'
        afterM = errorM
      } else {
        outcome = 'isolable'
        afterM = 0
      }
      // With noise, the quietest affected and healthy pair gives the best single comparison.
      // flagProbability is how often it passes the gate with the fault present, and
      // falseAlarmProbability how often with no fault. Close values mean it cannot tell.
      let comparison = null,
        flagProbability = null,
        falseAlarmProbability = null
      if (m < n) {
        const quiet = (want) =>
          sources.filter((_, i) => hit[i] === want).reduce((a, b) => (b.sigmaM < a.sigmaM ? b : a))
        const a = quiet(true),
          b = quiet(false)
        const s = Math.hypot(a.sigmaM, b.sigmaM)
        comparison = [a.name, b.name]
        flagProbability = s > 0 ? 1 - phi((gateM - size) / s) + phi((-gateM - size) / s) : +detected
        falseAlarmProbability = s > 0 ? 2 * phi(-gateM / s) : 0
      }
      return {
        cause,
        affected,
        shared: m > 1,
        errorM,
        residualM,
        detected,
        outcome,
        errorAfterIsolationM: afterM,
        comparison,
        flagProbability,
        falseAlarmProbability,
      }
    })
    const sharedCauses = rows.filter((r) => r.shared).map((r) => r.cause)
    const undetectable = rows.filter((r) => r.outcome === 'undetectable').map((r) => r.cause)
    // Causes whose whole bias still reaches the estimate after the cross-check has acted.
    const defeatedBy = rows
      .filter((r) => Math.abs(r.errorAfterIsolationM) >= 0.999 * size)
      .map((r) => r.cause)
    const worst = rows.reduce((w, r) => Math.max(w, Math.abs(r.errorAfterIsolationM)), 0)
    return {
      ok: true,
      estimator,
      gateM,
      biasM,
      rows,
      sharedCauses,
      undetectable,
      defeatedBy,
      verdict: sharedCauses.length ? 'shared cause declared' : 'no shared cause declared',
      worstErrorM: worst,
      notes: [
        'Only declared causes are examined. An unlisted shared cause is not found.',
        'No shared cause declared is not evidence that the sources are independent.',
        'One cause is applied at a time as a steady bias of the stated size.',
      ],
    }
  }
  const api = Object.freeze({ analyze, typical, phi })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  if (typeof window !== 'undefined') window.HeightSources = api
})()
