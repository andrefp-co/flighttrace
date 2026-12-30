'use strict'

// Offline comparison for paired virtual feedback trials. Caller supplies
// the tolerances and keys. Never treat an interrupted run as a success.
function auditFeedback(before, after, limits) {
  const fields = ['heightError', 'speedError', 'lateBank', 'lateSlip']
  if (!limits || fields.some(k => !Number.isFinite(limits[k]) || limits[k] < 0))
    throw RangeError('Invalid limits')
  const index = rows => {
    const result = new Map()
    for (const row of rows) {
      if (typeof row.key !== 'string' || !row.key || result.has(row.key))
        throw Error('Missing or duplicate scenario')
      if (typeof row.condition !== 'string' || !row.condition ||
          !['complete', 'rejected', 'terrain', 'model-limit', 'interrupted'].includes(row.status))
        throw Error('Invalid scenario')
      if (typeof row.planned !== 'boolean' || typeof row.exposed !== 'boolean' ||
          (row.exposed && !row.planned) || (row.exposed && row.status === 'rejected'))
        throw Error('Invalid exposure')
      const complete = row.status === 'complete'
      if (complete && fields.some(k => !Number.isFinite(row[k])))
        throw Error('Missing terminal evidence')
      const within = k => Math.abs(row[k]) <= limits[k]
      const tracked = complete && within('heightError') && within('speedError')
      const pass = tracked && within('lateBank') && within('lateSlip') &&
        (!row.planned || row.exposed)
      result.set(row.key, { ...row, tracked, pass })
    }
    return result
  }
  const a = index(before), b = index(after)
  if (!a.size || a.size !== b.size) throw Error('Unpaired trials')
  const groups = { recovered: [], regressed: [], both: [], neither: [] }
  const tally = rows => {
    const count = predicate => Array.from(rows.values()).filter(predicate).length
    return {
      total: rows.size, planned: count(r => r.planned), exposed: count(r => r.exposed),
      complete: count(r => r.status === 'complete'), terrain: count(r => r.status === 'terrain'),
      modelLimits: count(r => r.status === 'model-limit'), tracked: count(r => r.tracked),
      passed: count(r => r.pass)
    }
  }
  for (const [key, u] of a) {
    const v = b.get(key)
    if (!v || u.condition !== v.condition || u.planned !== v.planned)
      throw Error('Unpaired trials')
    groups[u.pass ? v.pass ? 'both' : 'regressed' : v.pass ? 'recovered' : 'neither'].push(key)
  }
  return { before: tally(a), after: tally(b), ...groups }
}
if (typeof module !== 'undefined' && module.exports) module.exports = { auditFeedback }
