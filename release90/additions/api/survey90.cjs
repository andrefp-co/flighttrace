'use strict'
const M = require('../r14-mesh')
const S = require('./sections90.cjs')
const Metal = require('./metal90.cjs')
const pressure = require('./thermal89.cjs').create()
let active = false,
  provider,
  idle
function close() {
  clearTimeout(idle)
  provider?.close()
  provider = undefined
}
async function check(signal) {
  signal?.throwIfAborted()
  const state = await pressure.read()
  if (['critical', 'serious'].includes(state.level)) throw Error('Cooling hold')
  signal?.throwIfAborted()
}
async function review(raw, { signal } = {}) {
  if (active) return { status: 'hold', reason: 'Another section survey is running' }
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 524288)
    return { status: 'hold', reason: 'Expected a local XR recipe up to 512 KiB' }
  active = true
  clearTimeout(idle)
  try {
    await check(signal)
    const source = await M.load()
    const d = M.parse(raw, source)
    const parts = M.build(source, d.edits)
    const input = S.capture(parts),
      stations = S.standard()
    await check(signal)
    let packed,
      reason = 'Portable CPU index'
    if (Metal.enabled()) {
      try {
        provider ||= await Metal.open(signal)
        packed = await provider.classify(input.y, stations, signal)
        reason = 'Metal span index with checked CPU reconstruction'
      } catch {
        close()
        await check(signal)
        reason = 'Metal unavailable. Checked CPU fallback.'
      }
    }
    // Do not downgrade a bad interval to a success. Reject the entire survey.
    const result = S.checked(input, stations, packed || S.cpu(input.y, stations))
    await check(signal)
    return {
      status: 'pass',
      source: M.sourceHash,
      parts: input.parts,
      triangles: input.triangles,
      stations: stations.length,
      segments: result.segments,
      coordinates: result.coordinates,
      backend: packed ? 'metal' : 'cpu',
      reason,
      results: result.results.map(({ values, ...summary }) => summary),
    }
  } catch (e) {
    close()
    return {
      status: 'hold',
      reason: signal?.aborted
        ? 'Cancelled'
        : e.message === 'Cooling hold'
          ? 'Cooling hold'
          : 'Check the XR recipe and section coverage. No result accepted.',
    }
  } finally {
    active = false
    if (provider) idle = setTimeout(close, 20000).unref()
  }
}
module.exports = { review, close }
