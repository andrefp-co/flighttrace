'use strict'
// Schedule only presentation and voluntary yields. Never change a solver's
// step, verification path, geometry, static pixel budget or recorded input.
;(() => {
  function create(base, environment = {}) {
    if (!base?.fps || !base?.status || !base?.blocked) throw Error('Missing power policy')
    const { battery, inputPending, dataSaver } = environment
    let pressure = false,
      last,
      span = 0,
      active = 0,
      delayed = 0,
      count = 0,
      hot = 0,
      quiet = 0
    const reset = () => {
      last = undefined
      span = active = count = delayed = hot = quiet = 0
      pressure = false
    }
    // Observe callbacks that are already required. No busy loop, long-task
    // observer, network request or timer runs on a motionless page.
    function observe(now, delta, work) {
      if (!Number.isFinite(now) || !Number.isFinite(delta) || delta <= 0 || !Number.isFinite(work))
        return
      if (delta > 500 || (last != null && (now <= last || now - last > 500))) {
        reset()
        return
      }
      last = now
      span += delta
      active += Math.max(0, work)
      count++
      if (delta > 42) delayed++
      if (span < 750) return
      const high = active > span * 0.27 || delayed > count * 0.22
      const easy = active < span * 0.14 && delayed < count * 0.08
      hot = high ? hot + 1 : 0
      quiet = easy ? quiet + 1 : 0
      if (hot >= 2) pressure = true
      if (quiet >= 6) pressure = false
      span = active = count = delayed = 0
    }
    function budget() {
      if (base.blocked()) return { cap: 0, rest: 60, reason: 'Cooling hold' }
      let discharging = false,
        depleted = false,
        saver = false,
        waiting = false
      try {
        const b = battery?.()
        discharging =
          b?.charging === false && Number.isFinite(b.level) && b.level >= 0 && b.level <= 1
        depleted = discharging && b.level <= 0.2
      } catch {
        /* Optional hints are not permissions. */
      }
      try {
        saver = dataSaver?.() === true
      } catch {
        /* Missing hint. */
      }
      try {
        waiting = inputPending?.() === true
      } catch {
        /* Missing hint. */
      }
      if (depleted || pressure)
        return { cap: 12, rest: 32, reason: depleted ? 'Low battery' : 'Frame load' }
      if (waiting) return { cap: 20, rest: 25, reason: 'Input pending' }
      if (discharging || saver)
        return { cap: 20, rest: 18, reason: discharging ? 'On battery' : 'Data saver' }
      return { cap: 30, rest: 5, reason: 'Automatic' }
    }
    function fps(mode = 'auto') {
      // Existing manual settings still obey native thermal limits.
      return mode === 'auto' ? Math.min(base.fps(mode), budget().cap) : base.fps(mode)
    }
    function status(mode = 'auto') {
      const s = base.status(mode)
      if (mode !== 'auto') return s
      const b = budget()
      return b.cap < s.fps ? { ...s, fps: b.cap, reason: b.reason } : s
    }
    function restMs() {
      return Math.max(base.fps() <= 20 ? 15 : 5, budget().rest)
    }
    // Keep deadline phase through several display refreshes. A dropped
    // callback cannot create a catch-up burst. Each viewport owns its gate.
    function paintGate() {
      let next, previous, previousRate
      return (now, moving) => {
        if (!moving || !Number.isFinite(now)) {
          next = previous = previousRate = undefined
          return true
        }
        const rate = fps()
        if (!rate) return false
        const period = 1000 / rate
        if (previous !== undefined && now > previous && rate === previousRate)
          observe(now, now - previous, 0)
        if (previous === undefined || now < previous || rate !== previousRate) next = now
        previous = now
        previousRate = rate
        if (now + 0.5 < next) return false
        next = (now - next < period * 0.5 ? next : now) + period
        return true
      }
    }
    function frame(now, delta, work) {
      base.frame(now, delta, work)
      observe(now, delta, work)
    }
    function idle() {
      reset()
      base.idle()
    }
    async function refresh() {
      await base.refresh()
      return status()
    }
    return Object.freeze({ ...base, fps, frame, idle, status, restMs, paintGate, refresh })
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { create }
    return
  }
  if (!globalThis.FTPower89 || globalThis.FTBudget94) return
  let battery
  const nav = globalThis.navigator
  // Query when supported. No subscription, storage, telemetry or permission escalation.
  try {
    nav?.getBattery?.()?.then(
      (b) => {
        battery = b
      },
      () => {}
    )
  } catch {
    /* Battery API absent or restricted. */
  }
  const policy = create(globalThis.FTPower89, {
    battery: () => battery,
    dataSaver: () => nav?.connection?.saveData,
    inputPending: () => nav?.scheduling?.isInputPending?.(),
  })
  globalThis.FTBudget94 = globalThis.FTPower89 = policy
})()
