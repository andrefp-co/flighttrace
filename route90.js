'use strict'
// Work is selected per output. The reference path owns no router state.
// Entries never cross an engine boundary, leave the process or trust a client label.
;(() => {
  function bank() {
    const slots = new Map()
    return {
      find(key, produce) {
        if (slots.has(key)) {
          const v = slots.get(key)
          slots.delete(key)
          slots.set(key, v)
          return [structuredClone(v), true]
        }
        const result = produce()
        const copy = structuredClone(result)
        if (slots.size >= 6) slots.delete(slots.keys().next().value)
        slots.set(key, copy)
        return [result, false]
      },
      reset: () => slots.clear(),
    }
  }
  function create(deps) {
    const { P, D, L, B, F, S, Power, reference } = deps
    const baseline = reference.create(deps)
    const beams = bank(),
      lifts = bank(),
      powers = bank(),
      solver = B.solver?.()
    let lastPlan
    const cut = S.create(),
      checked = deps.geometry?.checked?.()
    function reset() {
      lastPlan = undefined
      for (const engine of [beams, lifts, powers, solver, cut, checked, baseline]) engine?.reset()
    }
    function run(parts, design, options = {}) {
      try {
        if (options.full || globalThis.SWORT_CONTINUUM?.enabled === false) {
          const r = baseline.run(parts, design, { full: true })
          return {
            ...r,
            route: {
              mode: 'full',
              steps: Object.fromEntries(
                Object.keys(r.data).map((k) => [k, k.endsWith('Check') ? 'verify' : 'calculate'])
              ),
            },
          }
        }
        const model = options.prepared || P.compute(parts, design.equipment, design)
        const dense = P.denseStations(model.wingStations)
        const before = D.wingStats?.()
        const flight = D.properties(model)
        const plan = L.plan(design, model, lastPlan).calculate()
        const pack = plan.report.assumptions
        const { massKg, areaM2, spanM } = model
        const q = { massKg, areaM2, spanM, speedMps: pack.speed }
        const opts = { limit: pack.clMax, addedPct: 0, loadFactor: 1, density: pack.rho }

        const [lift, liftHit] = lifts.find(L.canonical([q, opts]), () => F.run(q, opts))
        const liftCheck = F.verify(q, opts, lift)
        if (liftCheck.status !== 'pass') throw Error(liftCheck.reason)
        let factors = 0
        const [beam, beamHit] = beams.find(B.prepare(model).scope, () => {
          if (!solver) return B.produce(model)
          const r = solver.solve(model)
          factors = r.hits
          return r.witness
        })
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

        const [cruise, cruiseHit] = powers.find(L.canonical(cruiseInputs), () =>
          Power.analyze(cruiseInputs)
        )
        const start = performance.now()
        const pair = options.verifySection && checked ? checked.review(parts) : undefined
        const slice = pair?.slice ?? cut.update(parts)
        const checkedCutMs = pair ? performance.now() - start : undefined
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

        lastPlan = structuredClone({ keys: plan.keys, results: plan.results })
        const choose = (hit) => (hit ? 'reuse' : 'calculate')
        const steps = {
          model: options.prepared ? 'reuse' : 'calculate',
          dense: 'reconstruct',
          flight: 'calculate',
          linked:
            plan.recomputed.length === 0
              ? 'reuse'
              : plan.recomputed.length === Object.keys(plan.results).length
                ? 'calculate'
                : 'reconstruct',
          lift: choose(liftHit),
          liftCheck: 'verify',
          beam: factors === 2 ? 'reconstruct' : choose(beamHit),
          beamCheck: 'verify',
          cruiseInputs: 'calculate',
          cruise: choose(cruiseHit),
          section: slice.reused
            ? 'reuse'
            : slice.changed.length < parts.length
              ? 'reconstruct'
              : 'calculate',
        }
        const linked = Object.fromEntries(
          Object.keys(plan.results).map((k) => [k, choose(audit.reused.includes(k))])
        )
        return {
          data,
          receipt: pair?.receipt,
          checkedCutMs,
          audit,
          route: { mode: 'adaptive', steps, linked, wing: choose(audit.wing), factors },
        }
      } catch (err) {
        reset()
        throw err
      }
    }
    return Object.freeze({ run, reset })
  }
  const api = Object.freeze({ create })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else globalThis.FTRoute90 = api
})()
