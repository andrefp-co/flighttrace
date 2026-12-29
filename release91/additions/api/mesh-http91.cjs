'use strict'
// One reservation per local server. Never accept arbitrary geometry or executable paths.
function create() {
  let busy = false
  const limit = 524288
  return async (req, res, { send, refuse }) => {
    if (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity')
      return refuse()
    function hold(reason) {
      res.setHeader('Connection', 'close')
      send({ status: 'hold', reason })
    }
    if (busy) return hold('Another mesh check is pending')
    if (Number(req.headers['content-length']) > limit) return hold('Recipe exceeds 512 KiB')
    busy = true
    const ctrl = new AbortController()
    const stop = () => ctrl.abort()
    res.once('close', stop)
    req.once('aborted', stop)
    const timeout = setTimeout(stop, 90000).unref()
    try {
      const buf = Buffer.allocUnsafe(limit)
      let used = 0
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        if (chunk.length + used > limit) return hold('Recipe exceeds 512 KiB')
        used += chunk.copy(buf, used)
      }
      if (!req.complete || res.destroyed) return
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(0, used))
      const result = await require('./mesh91.cjs').review(raw, { signal: ctrl.signal })
      if (!res.destroyed) send(result)
    } catch {
      if (!res.destroyed) hold('Invalid recipe or mesh check unavailable')
    } finally {
      clearTimeout(timeout)
      res.off('close', stop)
      req.off('aborted', stop)
      busy = false
    }
  }
}
module.exports = { create }
