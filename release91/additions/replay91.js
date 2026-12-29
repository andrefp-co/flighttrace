'use strict'
// A session is an in-memory history of one deterministic XR trajectory.
// One checkpoint every 0.5 s at 100 Hz bounds the rewind work to 49 steps.
;(() => {
  const node = typeof module !== 'undefined' && module.exports
  const flights = () => (node ? require('./r14-dynamics') : globalThis.R14Dynamics)
  const stride = 50
  function need(ok, message) {
    if (!ok) throw Error(message)
  }
  // Exact comparisons include -0, optional fields and array lengths.
  function same(a, b) {
    if (Object.is(a, b)) return true
    if (
      !a ||
      !b ||
      typeof a !== 'object' ||
      typeof b !== 'object' ||
      Object.getPrototypeOf(a) !== Object.getPrototypeOf(b) ||
      (Array.isArray(a) && a.length !== b.length)
    )
      return false
    if (a instanceof Uint16Array) {
      if (a.length !== b.length) return false
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
      return true
    }
    const keys = Object.keys(a)
    if (keys.length !== Object.keys(b).length) return false
    for (const k of keys) if (!Object.hasOwn(b, k) || !same(a[k], b[k])) return false
    return true
  }
  function freeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      for (const k in value) if (Object.hasOwn(value, k)) freeze(value[k])
      Object.freeze(value)
    }
    return value
  }
  // RK4 publishes four nested output fields, each containing only scalar
  // values. The regression walks every field to guard this shape assumption.
  function lockFrame(frame) {
    Object.freeze(frame.quat)
    Object.freeze(frame.wind)
    if (frame.pack) Object.freeze(frame.pack)
    if (frame.touchdown) Object.freeze(frame.touchdown)
    return Object.freeze(frame)
  }
  function context(model, options) {
    const D = flights()
    const profile = [...D.scenarios, ...D.experiments].find(
      (p) => p.id === (options.scenario ?? 'calm')
    )
    const mode = options.environment ?? profile?.environment ?? 'flat'
    const env =
      mode === 'flat' ? null : node ? require('./r14-environment') : globalThis.R14Environment
    const grid = mode === 'teton' ? env.site() : null
    return {
      model,
      options,
      profile,
      objects: mode === 'field' ? [env.hangars, env.tower] : null,
      terrain: grid ? [grid.sha256, grid.origin, grid.cell, grid.maxGradient, grid.dem] : null,
    }
  }
  function command(pilot = {}) {
    need(pilot && Object.getPrototypeOf(pilot) === Object.prototype, 'Use a plain control record.')
    const { pitch = 0, roll = 0, throttle, assist } = pilot
    need(
      Number.isFinite(pitch) &&
        Math.abs(pitch) <= 1 &&
        Number.isFinite(roll) &&
        Math.abs(roll) <= 1,
      'Pitch and roll must be in range.'
    )
    need(
      throttle === undefined || (Number.isFinite(throttle) && throttle >= 0 && throttle <= 1),
      'Throttle must be in range.'
    )
    need(assist === undefined || typeof assist === 'boolean', 'Invalid control law.')
    return { pitch, roll, throttle, assist }
  }
  const match = (a, b) =>
    Object.is(a.pitch, b.pitch) &&
    Object.is(a.roll, b.roll) &&
    Object.is(a.throttle, b.throttle) &&
    a.assist === b.assist
  function track(session) {
    const { model, options } = session
    const engine = flights().create(model, options, true)
    let frames = [lockFrame(engine.state)],
      controls = [],
      checkpoints = [engine.checkpoint()],
      backup
    const max = Math.round(180 / engine.dt)
    function append(control) {
      if (engine.state.stop) return engine.state
      need(controls.length < max, '180 s recording limit.')
      const sample = lockFrame(engine.step(control))
      controls.push(control)
      frames.push(sample)
      if (controls.length % stride === 0) checkpoints.push(engine.checkpoint())
      return sample
    }
    // A rewind re-evaluates the small bridge before it exposes the new tip.
    // The prefix retains its original frame identities. A failed comparison
    // restores the previous terminal state and leaves the recording intact.
    function truncate(index, undo) {
      need(
        Number.isSafeInteger(index) && index >= 0 && index < controls.length,
        'Select an earlier frame.'
      )
      const stop = engine.checkpoint()
      const slot = Math.floor(index / stride)
      const start = slot * stride
      try {
        checkpoints[slot]()
        need(engine.state === frames[start], 'Stale checkpoint.')
        for (let i = start; i < index; i++)
          need(same(engine.step(controls[i]), frames[i + 1]), 'Replay diverged. Restart from trim.')
      } catch (e) {
        stop()
        throw e
      }
      if (undo) backup = { frames, controls, checkpoints, stop }
      frames = frames.slice(0, index + 1)
      controls = controls.slice(0, index)
      checkpoints = checkpoints.slice(0, slot + 1)
      return { prefix: index, restored: start, bridge: index - start }
    }
    const sim = Object.freeze({
      dt: engine.dt,
      trim: freeze(engine.trim),
      info: freeze(engine.info),
      get state() {
        return frames.at(-1)
      },
      get canUndo() {
        return !!backup
      },
      step(pilot) {
        return append(command(pilot))
      },
      branch(index) {
        need(!backup, 'Restore the original or reset before branching again.')
        need(
          same(session, context(model, options)),
          'Flight environment changed. Restart from trim.'
        )
        return truncate(index, true)
      },
      undo() {
        need(backup, 'No previous flight to restore.')
        backup.stop()
        ;({ frames, controls, checkpoints } = backup)
        backup = undefined
        return frames.length - 1
      },
    })
    function apply(commands, mode) {
      need(commands.length <= max, '180 s recording limit.')
      let prefix = 0
      while (
        prefix < controls.length &&
        prefix < commands.length &&
        match(commands[prefix], controls[prefix])
      )
        prefix++
      const audit =
        prefix < controls.length ? truncate(prefix, false) : { prefix, restored: prefix, bridge: 0 }
      for (let i = prefix; i < commands.length && !engine.state.stop; i++) append(commands[i])
      const newSteps = controls.length - prefix
      return Object.freeze({
        frames: Object.freeze(frames.slice()),
        dt: sim.dt,
        trim: sim.trim,
        info: sim.info,
        audit: Object.freeze({
          ...audit,
          mode: mode || (!newSteps && !audit.bridge ? 'reuse' : prefix ? 'suffix' : 'full'),
          newSteps,
          integrated: audit.bridge + newSteps,
          avoided: audit.restored,
        }),
      })
    }
    return { sim, apply }
  }
  function record(model, options = {}) {
    need(
      options.windAt == null && options.controlAt == null,
      'External traces require a fresh flight.'
    )
    if (globalThis.SWORT_CONTINUUM?.enabled === false) return flights().create(model, options)
    return track(structuredClone(context(model, options))).sim
  }
  function create() {
    let prior, history
    function reset() {
      prior = history = undefined
    }
    function run(model, options = {}, inputs = []) {
      try {
        need(Array.isArray(inputs) && inputs.length <= 72000, 'Expected a bounded control history.')
        const controls = new Array(inputs.length)
        for (let i = 0; i < inputs.length; i++) controls[i] = command(inputs[i])
        // User callbacks have arbitrary hidden history. Always evaluate them.
        if (
          options.windAt != null ||
          options.controlAt != null ||
          globalThis.SWORT_CONTINUUM?.enabled === false
        ) {
          reset()
          const s = flights().create(model, options)
          need(controls.length <= Math.round(180 / s.dt), '180 s recording limit.')
          const frames = [freeze(s.state)]
          for (const c of controls) {
            if (s.state.stop) break
            frames.push(freeze(s.step(c)))
          }
          const count = frames.length - 1
          return freeze({
            frames,
            info: s.info,
            trim: s.trim,
            dt: s.dt,
            audit: {
              mode: 'direct',
              prefix: 0,
              restored: 0,
              bridge: 0,
              newSteps: count,
              integrated: count,
              avoided: 0,
            },
          })
        }
        // Read a fresh by-value snapshot. A mutable input retaining its object
        // identity is insufficient proof that it still describes this flight.
        const fresh = structuredClone(context(model, options))
        let mode
        if (!prior || !same(fresh, prior)) {
          mode = 'full'
          history = track(fresh)
          prior = fresh
        }
        return history.apply(controls, mode)
      } catch (e) {
        reset()
        throw e
      }
    }
    return Object.freeze({ run, reset })
  }
  const api = Object.freeze({ create, record, stride })
  if (node) module.exports = api
  else globalThis.FTReplay91 = api
})()
