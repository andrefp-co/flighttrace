// Independent reporting. A trace that reaches a stop may still exceed a site constraint.
;(function (root) {
  'use strict'
  const finite = (value, label) => {
    if (!Number.isFinite(value)) throw new TypeError('Missing or invalid ' + label)
    return value
  }
  function audit({ result, power, pack, runwayM, requestedLidarW, requestedRecorderW }) {
    if (!result || typeof result.end !== 'string' || !result.end.trim())
      throw new TypeError('Missing outcome')
    const positive = (v, k) => {
      if (finite(v, k) <= 0) throw new RangeError(k)
      return v
    }
    const flags = [],
      complete = result.end === 'Roll complete'
    const runway = positive(runwayM, 'runway')
    const current = positive(pack.amps, 'current ceiling')
    const voltage = positive(pack.volts, 'nominal voltage')
    const reserve = finite(pack.reserve, 'reserve')
    if (reserve < 0 || reserve > 100) throw new RangeError('reserve')
    const usable = positive(pack.wh, 'energy') * (1 - reserve / 100)
    const condition = (test, n) => {
      if (test) flags.push(n)
    }
    const survey = (id, request) => {
      const matches = power.rails.filter((r) => r.key === id)
      if (matches.length !== 1) throw new TypeError('Missing or duplicate ' + id)
      const actual = finite(matches[0].W, id)
      if (actual < 0 || finite(request, id) < 0) throw new RangeError(id)
      condition(actual + 1e-6 < request, id + ' shortfall')
    }
    survey('lidar', requestedLidarW)
    survey('recorder', requestedRecorderW)
    const fans = power.activeFans
    if (!Number.isInteger(fans) || fans < 0 || fans > 2) throw new RangeError('fan state')
    condition(fans === 0, 'cooling lost')
    condition(fans === 1, 'one cooling path')
    condition(finite(power.bridgeHotC, 'fuse temperature') >= 80, 'fuse screen')
    condition(power.control !== true, 'control supply')
    condition(power.survey !== true, 'survey supply')
    if (!complete) flags.push(result.end)
    const metric = (key, threshold, reason) => {
      const v = result[key]
      if (v == null && !complete) return
      if (finite(v, key) < 0) throw new RangeError(key)
      condition(threshold(v), reason)
    }
    metric('liftoffX_m', (v) => v > runway, 'takeoff distance')
    metric('rollout_m', (v) => v > runway, 'landing distance')
    metric('peakA', (v) => v > current + 1e-6, 'current ceiling')
    metric('minBus_V', (v) => v < voltage * 0.8 - 1e-6, 'voltage floor')
    metric('Wh', (v) => v > usable + 1e-6, 'energy reserve')
    return { complete, runwayM: runway, flags, release: 'HOLD' }
  }
  // Compare identical, explicitly keyed inputs. Never infer a match from row order.
  function paired(before, after, key, pass) {
    const index = (rows) => {
      const m = new Map()
      for (const row of rows) {
        const id = key(row)
        if (typeof id !== 'string' || !id.trim() || m.has(id))
          throw new Error('Invalid or duplicate scenario')
        const ok = pass(row)
        if (typeof ok !== 'boolean') throw new TypeError('Missing pass criterion')
        m.set(id, ok)
      }
      return m
    }
    const a = index(before),
      b = index(after)
    if (!a.size || a.size !== b.size) throw new Error('Scenario count mismatch')
    const out = { recovered: [], regressed: [], both: [], neither: [] }
    for (const [k, prev] of a) {
      if (!b.has(k)) throw new Error('Scenario mismatch')
      out[prev ? (b.get(k) ? 'both' : 'regressed') : b.get(k) ? 'recovered' : 'neither'].push(k)
    }
    return out
  }
  const api = Object.freeze({ audit, paired })
  if (typeof module === 'object' && module.exports) module.exports = api
  else root.missionAudit = api
})(globalThis)
