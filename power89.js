'use strict'
// A hint for rendering and work scheduling. Never change a physical time step
// or infer temperature from a callback interval. Times are monotonic ms.
;(() => {
  const bands = [30, 20, 15, 12]
  function create({ mac = false, small = false } = {}) {
    let level = 'unknown',
      lowPower = false,
      cooling = false,
      recoverSince,
      lastNominal,
      band = 0
    let start,
      intervals = 0,
      delayed = 0,
      work = 0,
      heavy = 0,
      quiet = 0
    const blocked = () => cooling
    function observe(sample, now) {
      const valid = ['nominal', 'fair', 'serious', 'critical'].includes(sample?.level)
      level = valid ? sample.level : 'unknown'
      lowPower = valid && sample.lowPower === true
      if (level === 'serious' || level === 'critical') {
        cooling = true
        recoverSince = undefined
        band = 3
        quiet = 0
      } else if (cooling) {
        if (level !== 'nominal' || !Number.isFinite(now)) recoverSince = undefined
        else if (recoverSince === undefined || now - lastNominal > 7500 || now < lastNominal)
          recoverSince = now
        else if (now - recoverSince >= 10000) {
          cooling = false
          recoverSince = undefined
        }
        lastNominal = now
      }
    }
    function resetWindow(t) {
      start = t
      intervals = delayed = work = 0
    }
    function idle() {
      resetWindow(undefined)
      heavy = quiet = 0
    }
    function frame(now, delta, cpu) {
      if (!Number.isFinite(now) || !Number.isFinite(delta) || delta <= 0 || !Number.isFinite(cpu))
        return
      if (start === undefined || start > now) resetWindow(now - delta)
      intervals++
      if (delta > 38) delayed++
      work += Math.max(0, cpu)
      const span = now - start
      if (span < 1000) return
      // Two stressed windows to step down, ten comfortable ones to step up.
      // A single missed callback or short GC pause won't change quality.
      const high = delayed >= Math.max(2, intervals * 0.2) || work / span > 0.34
      const easy = delayed / intervals < 0.05 && work / span < 0.16
      heavy = high ? heavy + 1 : 0
      quiet = easy ? quiet + 1 : 0
      resetWindow(now)
      if (heavy >= 2) {
        band = Math.min(3, Math.max(band, mac || small ? 1 : 0) + 1)
        heavy = quiet = 0
      } else if (quiet >= 10 && !cooling) {
        band = Math.max(0, band - 1)
        heavy = quiet = 0
      }
    }
    function fps(mode = 'auto') {
      if (cooling) return 0
      const preferred = ['20', '30', '60'].includes(mode)
        ? Number(mode)
        : Math.min(bands[band], mac || small ? 20 : 30)
      return Math.min(preferred, level === 'fair' ? 15 : lowPower ? 20 : 60)
    }
    function status(mode = 'auto') {
      const rate = fps(mode)
      const reason = cooling
        ? 'Cooling hold'
        : level === 'fair'
          ? 'Thermal pressure'
          : lowPower
            ? 'Low Power Mode'
            : mode !== 'auto'
              ? 'Manual'
              : band
                ? 'Frame load'
                : mac
                  ? 'Mac budget'
                  : small
                    ? 'Compact budget'
                    : 'Automatic'
      return { fps: rate, level, lowPower, reason, held: cooling }
    }
    function cadPixels(moving) {
      const n = fps()
      return n <= 15
        ? moving
          ? 240000
          : 950000
        : n <= 20
          ? moving
            ? 440000
            : 1800000
          : moving
            ? 800000
            : 3100000
    }
    return Object.freeze({ observe, frame, idle, blocked, fps, status, cadPixels })
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { create }
    return
  }
  const mac = /Mac/i.test(navigator.platform || '') || /Macintosh/.test(navigator.userAgent)
  const small = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4
  const policy = create({ mac, small })
  const local =
    mac &&
    location.hostname === '127.0.0.1' &&
    !!document.querySelector('meta[name="local-engine"]')
  const subscribers = new Set()
  let last = -Infinity,
    pending,
    retry
  const blocked = policy.blocked
  function schedule() {
    clearTimeout(retry)
    if (local && blocked() && !document.hidden) retry = setTimeout(refresh, 5100)
  }
  function refresh() {
    if (!local || document.hidden) return Promise.resolve(policy.status())
    if (pending) return pending
    if (performance.now() - last < 5000) return Promise.resolve(policy.status())
    const controller = new AbortController()
    const limit = setTimeout(() => controller.abort(), 1800)
    pending = (async () => {
      let result
      try {
        const res = await fetch('/engine/thermal89', {
          mode: 'same-origin',
          redirect: 'error',
          cache: 'no-store',
          signal: controller.signal,
        })
        if (res.ok) result = await res.json()
      } catch {
        /* Unsupported environments use callback feedback. */
      }
      clearTimeout(limit)
      last = performance.now()
      pending = undefined
      policy.observe(result, last)
      schedule()
      for (const notify of subscribers) notify()
      return policy.status()
    })()
    return pending
  }
  function request() {
    if (local && !document.hidden && !pending && performance.now() - last >= 5000) void refresh()
  }
  function subscribe(callback, signal) {
    subscribers.add(callback)
    signal.addEventListener('abort', () => subscribers.delete(callback), { once: true })
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(retry)
      policy.idle()
    } else if (blocked()) schedule()
  })
  globalThis.FTPower89 = Object.freeze({
    fps: policy.fps,
    status: policy.status,
    blocked,
    refresh,
    request,
    subscribe,
    frame: policy.frame,
    idle: policy.idle,
    cadPixels: policy.cadPixels,
  })
  if (local) request()
})()
