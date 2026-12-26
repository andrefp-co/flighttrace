'use strict'
// Deterministic revision review. Solvers are supplied by the local application.
// No equality decision uses display precision or an approximate tolerance.
;(() => {
  const own = Object.hasOwn
  function compare(actual, expected) {
    const counts = { numbers: 0, values: 0 }
    function visit(a, b, path) {
      function different(reason) {
        throw Error(path + ' · ' + reason)
      }
      if (typeof a === 'number') {
        if (!Number.isFinite(a) || !Number.isFinite(b)) different('non-finite or missing number')
        counts.numbers++
      }
      if (a === null || typeof a !== 'object') {
        if (typeof a === 'function' || typeof a === 'symbol' || !Object.is(a, b))
          different('unequal result')
        counts.values++
        return
      }
      if (
        b === null ||
        typeof b !== 'object' ||
        Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)
      )
        different('different types')
      if (Array.isArray(a)) {
        if (a.length !== b.length) different('array length')
      } else if (Object.getPrototypeOf(a) !== Object.prototype && Object.getPrototypeOf(a) !== null)
        different('expected a plain result')
      const keys = Object.keys(a)
      if (keys.length !== Object.keys(b).length) different('field count')
      for (const k of keys) {
        if (!own(b, k)) different('unexpected field ' + k)
        visit(a[k], b[k], path + '.' + k)
      }
    }
    visit(actual, expected, 'revision')
    return counts
  }
  // Separate consistency checks: fields returned by the solver must match the
  // full rebuild. Reuse metadata, clock times and revision UI state stay outside.
  function create({ P, D, L, B, F, S, Power }) {
    let lastPlan, lastBeam, lastPower, lastLift
    const cut = S.create()
    function reset() {
      lastPlan = lastBeam = lastPower = lastLift = undefined
      cut.reset()
    }
    function step(parts, design, model, full) {
      const dense = P.denseStations(model.wingStations)
      const before = D.wingStats?.()
      const flight = D.properties(model)
      const plan = L.plan(design, model, full ? undefined : lastPlan).calculate()
      const pack = plan.report.assumptions
      const { massKg, areaM2, spanM } = model
      const q = { massKg, areaM2, spanM, speedMps: pack.speed }
      const opts = { limit: pack.clMax, addedPct: 0, loadFactor: 1, density: pack.rho }
      const key = L.canonical([q, opts])
      const liftHit = !full && lastLift?.key === key
      const lift = liftHit ? lastLift.lift : F.run(q, opts)
      const liftCheck = F.verify(q, opts, lift)
      if (liftCheck.status !== 'pass') throw Error(liftCheck.reason)
      const beamHit = !full && lastBeam?.scope === B.prepare(model).scope
      const beam = beamHit ? lastBeam : B.produce(model)
      const beamCheck = B.certify(model, beam)
      if (beamCheck.status !== 'pass') throw Error(beamCheck.reason)
      const cruiseInputs = {
        massKg,
        areaM2,
        spanM,
        cd0: pack.cd0,
        clMax: pack.clMax,
        oswald: pack.e,
        efficiency: pack.eff / 100,
        auxW: pack.aux,
        availableW: pack.volts * pack.amps,
        usableWh: pack.wh * (1 - pack.reserve / 100),
        altitudeM: 0,
        deltaC: 0,
        headwindMps: 0,
        stallMargin: 1.3,
        maxSpeedMps: 60,
      }
      const cruiseKey = L.canonical(cruiseInputs)
      const cruiseHit = !full && lastPower?.key === cruiseKey
      const cruise = cruiseHit ? lastPower.result : Power.analyze(cruiseInputs)
      const slice = full ? { section: S.full(parts), reused: false } : cut.update(parts)
      const data = {
        model,
        dense,
        flight,
        linked: plan.report,
        lift,
        liftCheck,
        beam,
        beamCheck,
        cruiseInputs,
        cruise,
        section: slice.section,
      }
      const audit = {
        recomputed: plan.recomputed.slice(),
        reused: Object.keys(plan.results).filter((k) => !plan.recomputed.includes(k)),
        wing: !!before && D.wingStats().reused > before.reused,
        beam: beamHit,
        lift: liftHit,
        cruise: cruiseHit,
        section: slice.reused,
        changed: slice.changed,
        scanned: slice.scanned,
        triangles: slice.totalTriangles,
        cutTriangles: slice.scannedTriangles,
      }
      // Keep no caller-owned mutable output in the persistent cache.
      if (!full) {
        lastPlan = structuredClone({ keys: plan.keys, results: plan.results })
        if (!beamHit) lastBeam = structuredClone(beam)
        if (!liftHit) lastLift = { key, lift: structuredClone(lift) }
        if (!cruiseHit) lastPower = { key: cruiseKey, result: structuredClone(cruise) }
      }
      if (beamHit) data.beam = structuredClone(beam)
      if (liftHit) data.lift = structuredClone(lift)
      if (cruiseHit) data.cruise = structuredClone(cruise)
      return { data, audit }
    }
    function run(parts, d, options = {}) {
      const full = !!options.full || globalThis.SWORT_CONTINUUM?.enabled === false
      const state = globalThis.SWORT_CONTINUUM
      try {
        if (full) globalThis.SWORT_CONTINUUM = { enabled: false }
        const model =
          options.prepared && !full
            ? options.prepared
            : (full && P.computeFresh ? P.computeFresh : P.compute)(parts, d.equipment, d)
        return step(parts, d, model, full)
      } catch (err) {
        reset()
        throw err
      } finally {
        if (full) {
          if (state === undefined) delete globalThis.SWORT_CONTINUUM
          else globalThis.SWORT_CONTINUUM = state
        }
      }
    }
    return Object.freeze({ run, reset })
  }
  const api = Object.freeze({ create, compare })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else globalThis.FTRevision87 = api
})()
