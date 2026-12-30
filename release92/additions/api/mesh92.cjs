'use strict'
// Local-only adapter to the portable P82 variational check.
const kernel = require('../mesh-bound92')
const M = require('../r14-mesh')
const thermal = require('./thermal89.cjs').create()
let busy = false
function hold(reason) {
  return {
    status: 'hold',
    id: 'P82',
    source: M.sourceHash,
    stressStatus: 'hold',
    designRelease: 'hold',
    reason,
  }
}
async function review(raw, { signal } = {}) {
  if (busy) return hold('Another P82 review is running.')
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 524288)
    return hold('Expected a local XR recipe.')
  busy = true
  async function check() {
    signal?.throwIfAborted()
    if (['fair', 'serious', 'critical'].includes((await thermal.read()).level))
      throw Error('Cooling hold')
    signal?.throwIfAborted()
  }
  try {
    await check()
    const parts = await require('./stock91.cjs').build(raw)
    await check()
    const r = await kernel.review(parts, { signal })
    await check()
    return r
  } catch (e) {
    return hold(
      signal?.aborted
        ? 'Cancelled.'
        : e.message === 'Cooling hold'
          ? 'Cooling hold.'
          : 'Use a supported XR recipe.'
    )
  } finally {
    busy = false
  }
}
module.exports = {
  review,
  certify: kernel.certify,
  errorMillionths: kernel.errorMillionths,
}
