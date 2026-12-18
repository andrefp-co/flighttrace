'use strict'
// One command per isolate. Decoding, computation and serialization all run off the HTTP loop.
const { parentPort, workerData } = require('node:worker_threads')
const ft = require('./flighttrace.cjs')
const Circuit = require('../circuit')
function affordable(name, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  if (Array.isArray(input.rows)) {
    if (input.rows.length > 100000) return false
    let fields = 0
    for (const r of input.rows) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) return false
      const n = Object.keys(r).length
      if (n > 128 || (fields += n) > 1200000) return false
    }
  }
  if (name === 'ecad' && typeof input.tolerance === 'string') {
    const preset = input.preset || (input.net ? 'rc' : 'stage')
    const fallback = Object.hasOwn(Circuit.presets, preset) ? Circuit.presets[preset] : {}
    const steps = input.steps ?? fallback.steps
    const net = input.net ?? fallback.net
    // Protect the server even when a 65-run corners study would fit per-run limits.
    const n = Circuit.parse(net).parts.filter((p) => 'RCL'.includes(p.type)).length
    const cases = Math.min(64, 2 ** n)
    if (!Number.isInteger(steps) || steps * (cases + 3) > 250000) return false
  }
  return true
}
function execute() {
  const { name, bytes, maxOutput } = workerData
  const text = Buffer.from(bytes).toString('utf8')
  const input = text.trim() ? JSON.parse(text) : {}
  if (!affordable(name, input)) return { error: 'work_limit' }
  const out = JSON.stringify(ft.run(name, input))
  if (Buffer.byteLength(out) > maxOutput) return { error: 'output_limit' }
  return { out }
}
try {
  parentPort.postMessage(execute())
} catch {
  parentPort.postMessage({ error: 'invalid_input' })
}
