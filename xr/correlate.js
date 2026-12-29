// Offline bench comparison for numerical models. A match is never a release.
;((root) => {
  'use strict'
  const header =
    'origin,run_id,hardware_id,setup_id,calibration_id,review_plan_id,raw_capture_sha256,predictions_sha256,case,channel,observed,expanded_uncertainty,absolute_tolerance'
  const digest = /^[a-f0-9]{64}$/
  const id = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/
  const required = (ok, message) => {
    if (!ok) throw Error(message)
  }
  // The interchange format deliberately excludes embedded separators or quoted fields.
  function parse(text) {
    required(typeof text === 'string' && text.length <= 4000000, 'CSV size limit')
    const lines = text
      .replace(/^\uFEFF/, '')
      .trimEnd()
      .split(/\r?\n/)
    required(
      lines.shift() === header && lines.length > 0 && lines.length <= 10000,
      'Use the record template with 1 to 10000 rows'
    )
    const fields = header.split(',')
    return lines.map((line, i) => {
      const data = line.split(',')
      required(
        data.length === fields.length && data.every((v) => v.trim() && !v.includes('"')),
        'Missing or invalid fields at line ' + (i + 2)
      )
      const record = Object.fromEntries(fields.map((k, n) => [k, data[n].trim()]))
      for (const k of fields.slice(-3)) {
        required(
          /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(record[k]),
          'Invalid decimal at line ' + (i + 2)
        )
        record[k] = Number(record[k])
      }
      return record
    })
  }
  function compare({ workerHash, predictionHash, predictions, records }) {
    required(digest.test(workerHash) && digest.test(predictionHash), 'Missing reference digest')
    const info = new Map(),
      runs = new Map(),
      limits = new Map(),
      seen = new Set()
    const keys = (...items) => JSON.stringify(items)
    for (const p of predictions) {
      required(p.worker_sha256 === workerHash, 'Model changed')
      const key = keys(p.case, p.channel)
      required(!info.has(key) && Number.isFinite(p.prediction), 'Duplicate or invalid reference')
      info.set(key, p)
    }
    required(Array.isArray(records) && records.length > 0, 'No measurements')
    const details = records.map((m) => {
      required(['physical_pending_review', 'synthetic'].includes(m.origin), 'Unknown origin')
      required(m.predictions_sha256 === predictionHash, 'Predictions changed')
      required(digest.test(m.raw_capture_sha256), 'Missing capture digest')
      const setup = [m.hardware_id, m.setup_id, m.calibration_id, m.review_plan_id]
      required(
        [...setup, m.case, m.channel, m.run_id].every((x) => typeof x === 'string' && id.test(x)),
        'Invalid identifier'
      )
      const run = keys(m.origin, ...setup, m.raw_capture_sha256)
      required(!runs.has(m.run_id) || runs.get(m.run_id) === run, 'Mixed run provenance')
      runs.set(m.run_id, run)
      const ref = info.get(keys(m.case, m.channel)),
        k = keys(m.run_id, m.case, m.channel)
      required(ref && !seen.has(k), 'Unknown or repeated measurement')
      seen.add(k)
      const { observed: x, expanded_uncertainty: u, absolute_tolerance: t } = m
      required(
        [x, u, t].every(Number.isFinite) && u > 0 && t > 0,
        'Check measurement, uncertainty and tolerance'
      )
      const limitKey = keys(m.review_plan_id, m.channel)
      required(!limits.has(limitKey) || limits.get(limitKey) === t, 'Review plan tolerance changed')
      limits.set(limitKey, t)
      const residual = x - ref.prediction,
        delta = Math.abs(residual)
      required(Number.isFinite(delta + u), 'Numeric overflow')
      const status = delta + u <= t ? 'within' : delta - u > t ? 'outside' : 'uncertain'
      return { ...m, domain: ref.domain, predicted: ref.prediction, residual, status }
    })
    const count = (label) => details.filter((x) => x.status === label).length
    return {
      release: 'HOLD',
      provenanceVerified: false,
      workerHash,
      predictionHash,
      within: count('within'),
      outside: count('outside'),
      uncertain: count('uncertain'),
      synthetic: details.filter((x) => x.origin === 'synthetic').length,
      details,
    }
  }
  const api = Object.freeze({ compare, parse, header })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.BenchCorrelation = api
})(globalThis)
