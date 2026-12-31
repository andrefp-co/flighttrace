'use strict'
// Effect of added or covered parts on parasite drag. A part enters as a signed drag area,
// so a fairing that covers a blunt item can lower the total. Arithmetic on stated inputs:
// the drag areas themselves must come from a measurement, a flow study or a reference.
// See docs/REVIEW-CHECKS.md.
;(() => {
  const gravity = 9.80665
  const fail = (reason) => ({ ok: false, reason })
  const positive = (x) => Number.isFinite(x) && x > 0
  // Drag area of one entry in m2. Either dragAreaM2 directly, or frontalAreaM2 times cd.
  function area(entry) {
    if (Number.isFinite(entry?.dragAreaM2)) return entry.dragAreaM2
    if (positive(entry?.frontalAreaM2) && Number.isFinite(entry?.cd) && entry.cd >= 0)
      return entry.frontalAreaM2 * entry.cd
    return null
  }
  function change(x) {
    if (!x || typeof x !== 'object') return fail('Expected an object of inputs.')
    const rho = x.densityKgM3 ?? 1.225
    if (![x.areaM2, x.cd0, x.massKg, x.spanM, x.speedMps, rho].every(positive))
      return fail('areaM2, cd0, massKg, spanM, speedMps and density must be positive.')
    const oswald = x.oswald ?? 0.8
    if (!(oswald > 0 && oswald <= 1)) return fail('oswald must be above 0 and at most 1.')
    const efficiency = x.efficiency ?? 1
    if (!(efficiency > 0 && efficiency <= 1))
      return fail('efficiency must be above 0 and at most 1.')
    if (!Array.isArray(x.items) || !x.items.length) return fail('List at least one item.')
    const items = []
    let delta = 0
    for (const item of x.items) {
      const added = area(item)
      if (added === null || (item.dragAreaM2 === undefined && added < 0))
        return fail('Each item needs dragAreaM2, or frontalAreaM2 with cd.')
      // An item may cover something that was in the airflow before. That area is removed.
      let covered = 0
      if (item.covers !== undefined) {
        covered = area(item.covers)
        if (covered === null || covered < 0)
          return fail('covers needs a drag area of zero or more.')
      }
      const net = added - covered
      items.push({
        name: String(item.name ?? items.length + 1),
        addedM2: added,
        coveredM2: covered,
        netM2: net,
      })
      delta += net
    }
    const baseline = x.cd0 * x.areaM2
    const after = baseline + delta
    if (!(after > 0))
      return fail(
        'The change removes more drag area than the aircraft has. Check the covered items.'
      )
    const weight = x.massKg * gravity
    const aspect = (x.spanM * x.spanM) / x.areaM2
    const k = 1 / (Math.PI * oswald * aspect)
    const q = 0.5 * rho * x.speedMps ** 2
    const induced = (k * weight * weight) / (q * x.areaM2)
    const point = (dragArea) => {
      const cd0 = dragArea / x.areaM2
      const dragN = q * dragArea + induced
      return {
        cd0,
        dragAreaM2: dragArea,
        dragN,
        powerW: (dragN * x.speedMps) / efficiency,
        liftToDrag: weight / dragN,
        bestLiftToDrag: 1 / (2 * Math.sqrt(k * cd0)),
        minDragSpeedMps: Math.sqrt((2 * weight) / (rho * x.areaM2)) * (k / cd0) ** 0.25,
      }
    }
    const before = point(baseline),
      next = point(after)
    return {
      ok: true,
      items,
      deltaDragAreaM2: delta,
      deltaDragN: next.dragN - before.dragN,
      deltaPowerW: next.powerW - before.powerW,
      deltaPct: (100 * (next.dragN - before.dragN)) / before.dragN,
      before,
      after: next,
      notes: [
        'Level, steady flight at the stated speed. Induced drag uses the same span and efficiency before and after.',
        'Interference between the part and the airframe is not modelled. It can add or remove drag.',
      ],
    }
  }
  const api = Object.freeze({ change, area })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  if (typeof window !== 'undefined') window.DragArea = api
})()
