'use strict'
;(() => {
  const box = $('fleetBox'),
    dialog = $('worldLab'),
    view = $('earthView'),
    rail = $('worldRail')
  const places = [
    ['New York · JFK', 40.641, -73.778, 'KJFK'],
    ['Seattle · Everett', 47.906, -122.282, 'KPAE'],
    ['San Francisco', 37.62, -122.38, 'KSFO'],
    ['Honolulu', 21.32, -157.92, 'PHNL'],
    ['Jackson Hole', 43.61, -110.74, 'KJAC'],
    ['Anchorage', 61.17, -150, 'PANC'],
    ['Miami', 25.8, -80.29, 'KMIA'],
    ['Washington · Dulles', 38.95, -77.46, 'KIAD'],
    ['Bogotá', 4.7, -74.15],
    ['Quito', -0.13, -78.36],
    ['London', 51.47, -0.45],
    ['Paris', 49.01, 2.55],
    ['Zürich', 47.46, 8.55],
    ['Cairo', 30.12, 31.4],
    ['Dubai', 25.25, 55.36],
    ['Himalayas', 27.89, 86.78],
    ['Tokyo', 35.55, 139.78],
    ['Sydney', -33.94, 151.18],
    ['Cape Town', -33.97, 18.6],
    ['Antarctica', -77.84, 166.66],
  ]
  let chosen = 1,
    state,
    initial,
    geometry,
    frames = [],
    flying = false,
    last = 0,
    raf,
    orbit = -0.6,
    elev = 0.24,
    pointer,
    weatherToken = 0,
    dirty = true
  const keys = new Set(),
    read = (id) => $(id).valueAsNumber
  const links = [
    'https://www.boeing.com/content/dam/boeing/v2/airports/acaps/787_Rev_P.pdf',
    'https://cessna.txtav.com/piston/skyhawk',
  ]
  function build(i, gear, snapshot) {
    let parts = i === -1 ? (snapshot ?? Designer.save()?.parts) : Fleet.make(i, gear || i === 3)
    if (!parts?.length) throw Error('Load an assembly in CAD first.')
    const { faces } = Assembly.build(parts, Aero.defaults)
    return {
      faces,
      propId: i === 3 ? parts.findIndex((p) => p.name === 'Rotor blades') : 0,
      parts: i === -1 ? parts : null,
      ...Assembly.bounds(faces),
    }
  }
  function select(i) {
    chosen = i
    $('fleetChoice').value = String(i)
    const m = Fleet.models[i],
      g = build(i, true),
      c = document.createElement('canvas').getContext('2d')
    c.canvas.width = 900
    c.canvas.height = 510
    c.clearRect(0, 0, 900, 510)
    Airframe.draw(c, g.faces, 450, 253, 635 / Math.max(m.span, m.length), 2.52, 0.49, 0, 0, {
      center: g.center,
      cad: true,
      ortho: true,
    })
    const preview = $('fleetPreview').getContext('2d')
    preview.clearRect(0, 0, 900, 510)
    preview.drawImage(c.canvas, 0, 0)
    $('fleetTitle').textContent = m.name
    $('fleetFacts').replaceChildren()
    const values = [
      ['Length', m.length],
      ['Span', m.span],
      ['Height', g.size[2]],
    ]
    if (m.kind === 'transport')
      values.push(
        ['Body width', m.width],
        ['Tail span', m.tail],
        ['Wheelbase', m.wheelbase],
        ['Main track', m.track],
        ['Inlet station', m.intake],
        ['Engine offset', m.engineOffset]
      )
    for (const [label, v] of values)
      add(add($('fleetFacts'), 'div', label), 'strong', v.toFixed(2) + ' m')
    $('fleetInfo').textContent =
      i < 3
        ? 'Boeing D6-58333 Rev P · §2.2.' +
          (i + 1) +
          '. Aircraft material mix by weight: 50% composites, 20% aluminum, 15% titanium, 10% steel and 5% other.'
        : i === 3
          ? 'Textron Aviation · Skyhawk exterior dimensions only. The trainer shape is illustrative.'
          : 'Original concept · dimensions are design choices.'
    if (m.profile)
      $('fleetInfo').textContent =
        'Concept model · opens in CAD or as a synthetic telemetry replay in World.'
    $('fleetRef').hidden = i > 3
    $('fleetRef').href = i < 3 ? links[0] + '#page=' + (20 + i) : links[1]
    ;[...$('fleetOptions').children].forEach((b, j) => b.setAttribute('aria-pressed', i === j))
  }
  Fleet.models.forEach((m, i) => {
    $('vehicle').add(new Option(m.name, i))
    $('fleetChoice').add(new Option(m.name, i))
    add($('fleetOptions'), 'button', m.name).onclick = () => select(i)
  })
  $('vehicle').add(new Option('Current CAD geometry', -1))
  places.forEach(([title], i) => $('region').add(new Option(title, i)))
  $('region').value = '1'
  function catalog() {
    // A link from the hub changes the preview only. Loading into CAD remains a user action.
    const index = $('fleetOpen').dataset.preview
    delete $('fleetOpen').dataset.preview
    if (/^(0|[1-9]\d?)$/.test(index) && Fleet.models[+index]) chosen = +index
    setRunning(false)
    if (!box.open) box.showModal()
    select(chosen)
  }
  $('fleetChoice').onchange = () => select(+$('fleetChoice').value)
  $('fleetOpen').onclick = catalog
  $('fleetClose').onclick = () => box.close()
  $('fleetCad').onclick = () => {
    box.close()
    $('modelTab').click()
    Designer.reference(Fleet.make(chosen))
  }
  $('fleetWorld').onclick = () => {
    box.close()
    open(chosen)
  }
  function number(id) {
    const el = $(id),
      v = read(id)
    if (!Number.isFinite(v) || v < +el.min || v > +el.max)
      throw Error(el.parentElement.firstChild.textContent + ' · use ' + el.min + ' to ' + el.max)
    return v
  }
  function region() {
    weatherToken++
    if ($('wSource').textContent.includes('NWS surface data')) {
      $('wWind').value = 8
      $('wOffset').value = 0
      $('wFrom').value = 280
    }
    const [, lat, lon, station] = places[+$('region').value]
    $('wLat').value = lat
    $('wLon').value = lon
    $('wWeather').disabled = !station
    $('wWeather').textContent = station ? 'Use ' + station + ' weather' : 'Manual conditions only'
    $('wSource').textContent =
      'Optional surface observation via api.weather.gov. Only the station ID is sent. Manual inputs remain until updated.'
  }
  // Stop before a recording exceeds the analyzer's tested mobile handoff budget.
  // A full recording always starts at the first sample, including during scrub.
  const capacity = 100000
  let reserve = 0
  let reading = -1,
    lastChart = -1,
    sequenceKey = '',
    lastCursor = -1
  const profile = () => Fleet.models[geometry?.vehicle]?.profile
  // Keep all of the source samples for export and inspection. Once a chart is
  // dense, reduce completed blocks to their time-ordered extrema for drawing.
  let trace
  function plotRows(k, width) {
    if (frames.length <= 2 * width) return frames
    const size = 2 ** Math.floor(Math.log2(frames.length / width))
    if (trace?.source !== frames || trace.channel !== k || trace.size !== size)
      trace = { source: frames, channel: k, size, index: 0, points: [] }
    // The last frame may be replaced when a failure coincides with a sample.
    while (trace.index + size < frames.length) {
      const start = trace.index
      let min = start,
        max = start
      for (let i = start + 1; i < start + size; i++) {
        if (frames[i][k] < frames[min][k]) min = i
        if (frames[i][k] > frames[max][k]) max = i
      }
      if (min > max) [min, max] = [max, min]
      if (!start && min !== 0) trace.points.push(frames[0])
      trace.points.push(frames[min])
      if (min !== max) trace.points.push(frames[max])
      trace.index += size
    }
    return trace.points.concat(frames.slice(trace.index))
  }
  function timeline(force = false) {
    if (!frames.length || !dialog.open || dialog.classList.contains('cinema')) return
    const index = reading < 0 ? frames.length - 1 : Math.min(reading, frames.length - 1),
      row = frames[index]
    if (!force && lastChart === frames.at(-1)[0] && lastCursor === index) return
    lastChart = frames.at(-1)[0]
    lastCursor = index
    const k = +$('runChannel').value,
      seq = MissionReplay.profiles[profile()]
    const phase = row[23] || 'Manual'
    $('runPhase').textContent = row[29] || row[28] || row[27] || phase
    $('runTime').textContent = row[0].toFixed(1) + ' s'
    $('runValue').textContent = Number.isFinite(row[k])
      ? row[k].toFixed(k === 10 ? 3 : 2)
      : 'No sample'
    $('runCount').textContent =
      frames.length + (frames.length >= capacity * 0.9 ? ' / ' + capacity + ' samples' : ' samples')
    $('runCursor').max = frames.length - 1
    $('runCursor').value = index
    $('runLive').disabled = reading < 0
    const key = profile() || 'manual'
    if (sequenceKey !== key) {
      sequenceKey = key
      $('runStages').replaceChildren()
      if (seq)
        for (const [start, label] of seq) {
          const button = add($('runStages'), 'button', label)
          button.title = start + ' s'
          button.onclick = () => inspect(frames.findIndex((r) => r[0] >= start - 0.000001))
        }
    }
    Array.from($('runStages').children).forEach((a, i) => {
      a.disabled = seq[i][0] > lastChart + 0.000001
      a.setAttribute('aria-pressed', seq[i][1] === phase)
    })
    const [g, w, h] = canvas('runPlot')
    if (w < 100 || h < 30) return
    const start = frames[0][0],
      span = Math.max(0.2, lastChart - start),
      x = (t) => 57 + ((t - start) / span) * (w - 68)
    const points = plotRows(k, w)
    let min = Infinity,
      max = -Infinity
    for (const r of points)
      if (Number.isFinite(r[k])) {
        min = Math.min(min, r[k])
        max = Math.max(max, r[k])
      }
    if (!Number.isFinite(min)) return
    const scale = Math.max(max - min, 0.000001),
      y = (v) => (max === min ? h / 2 : 9 + ((max - v) / scale) * (h - 20))
    g.font = '11px monospace'
    g.fillStyle = '#b9c5c4'
    g.textAlign = 'right'
    g.strokeStyle = '#394343'
    for (const v of max === min ? [min] : [min, max, (max + min) / 2]) {
      g.fillText(v.toFixed(Math.abs(v) >= 1000 ? 0 : k === 10 ? 3 : 1), 51, y(v) + 4)
      g.beginPath()
      g.moveTo(57, y(v))
      g.lineTo(w - 8, y(v))
      g.stroke()
    }
    if (seq)
      for (const [t] of seq)
        if (t >= start && t <= lastChart) {
          g.beginPath()
          g.moveTo(x(t), 0)
          g.lineTo(x(t), h)
          g.stroke()
        }
    g.beginPath()
    g.strokeStyle = '#74dfc0'
    g.lineWidth = 1.6
    let pen = false
    for (const r of points) {
      if (!Number.isFinite(r[k])) {
        pen = false
        continue
      }
      g[pen ? 'lineTo' : 'moveTo'](x(r[0]), y(r[k]))
      pen = true
    }
    g.stroke()
    g.strokeStyle = g.fillStyle = '#ffc26d'
    g.beginPath()
    g.moveTo(x(row[0]), 0)
    g.lineTo(x(row[0]), h)
    g.stroke()
    if (Number.isFinite(row[k])) {
      g.beginPath()
      g.arc(x(row[0]), y(row[k]), 3, 0, 2 * Math.PI)
      g.fill()
    }
  }
  function inspect(i) {
    if (i < 0) return
    pause()
    reading = i
    dirty = true
    timeline(true)
  }
  $('runCursor').oninput = (e) => inspect(+e.target.value)
  $('runLive').onclick = () => {
    reading = -1
    dirty = true
    timeline(true)
  }
  $('runChannel').onchange = () => timeline(true)
  const plot = $('runPlot')
  function probe(e) {
    if (!frames.length) return
    const rect = plot.getBoundingClientRect(),
      ratio = clamp((e.clientX - rect.left - 57) / (rect.width - 68), 0, 1)
    const t = frames[0][0] + ratio * (frames.at(-1)[0] - frames[0][0])
    let lo = 0,
      hi = frames.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (frames[mid][0] < t) lo = mid + 1
      else hi = mid
    }
    inspect(lo && t - frames[lo - 1][0] < frames[lo][0] - t ? lo - 1 : lo)
  }
  plot.onpointerdown = (e) => {
    plot.setPointerCapture(e.pointerId)
    probe(e)
  }
  plot.onpointermove = (e) => {
    if (plot.hasPointerCapture(e.pointerId)) probe(e)
  }
  new ResizeObserver(() => timeline(true)).observe(plot)

  function trainerMode() {
    dialog.classList.toggle('scripted', !!profile())
    for (const id of ['wSpeed', 'wBank', 'wPath', 'wAlt']) $(id).disabled = !!profile()
    $('worldTouches').hidden = !!profile()

    $('trainerInfo').textContent =
      geometry.vehicle === 3
        ? 'Trainer · speed, path and bank are targets. Limited power and lift.'
        : geometry.vehicle === -1
          ? 'CAD · prescribed motion'
          : 'Speed and path are targets. Stress accumulates beyond simulated limits.'
    if (Fleet.models[geometry.vehicle]?.kind === 'glider')
      $('trainerInfo').textContent =
        'Unpowered glider · set starting speed before launch. Airspeed changes with drag and descent.'
    if (profile())
      $('trainerInfo').textContent =
        'Synthetic sequence · ' +
        MissionReplay.profiles[profile()].at(-1)[0] +
        ' s · prescribed motion with wind drift. No vehicle performance prediction.'
    reserve = 0
  }
  $('trainerStart').onclick = () => {
    $('vehicle').value = 3
    $('vehicle').onchange()
  }
  function preset() {
    const i = +$('vehicle').value
    const m = Fleet.models[i] ?? Fleet.models[Designer.save()?.parts?.[0]?.reference]
    try {
      geometry = build(i, false)
    } catch (e) {
      $('vehicle').value = geometry?.vehicle ?? 1
      throw e
    }
    geometry.vehicle = i
    trainerMode()
    $('wAlt').value = m?.alt ?? 4000
    $('wSpeed').value = m?.speed ?? 65
    $('wPath').value = 0
    $('wBank').value = 0
    $('wCamera').selectedIndex = 0
    orbit = -0.66
    elev = 0.34
  }
  function conditions() {
    return {
      offset: number('wOffset'),
      wind: number('wWind'),
      from: number('wFrom'),
      gust: Math.min(number('wGust'), number('wWind')),
    }
  }
  function status(text) {
    $('worldNotice').textContent = text
  }
  function pause() {
    flying = false
    dirty = true
    $('worldPause').textContent = profile() ? (state?.done ? 'Replay' : 'Play') : 'Fly'
    keys.clear()
  }
  function saveRow(env = conditions()) {
    const a = Atmosphere.at(state.alt, state.speed, env.offset),
      v = Atmosphere.vectors(state, env)
    if (frames.at(-1)?.[0] === state.time) frames.pop()
    if (frames.length + 1 === capacity && !state.stop) {
      state.stop = 'Recorder full'
      pause()
      status('Recorder full · all samples retained. Export CSV before restarting.')
    } else if (frames.length + 1 === capacity * 0.9) {
      status('Recorder 90% full · pauses at ' + capacity + ' samples. Save CSV to keep this run.')
    }
    frames.push([
      state.time,
      state.lat,
      state.lon,
      state.alt,
      state.heading,
      state.path,
      state.bank,
      state.speed,
      v.groundSpeed,
      v.vertical,
      a.mach,
      a.temperatureK,
      a.pressurePa,
      a.density,
      a.qPa,
      env.wind,
      env.from,
      env.gust,
      state.alpha ?? '',
      state.throttle ?? '',
      state.load ?? '',
      state.alt - Earth.ground(state.lat, state.lon),
      state.distance,
      state.phase || 'Manual',
      state.pitch ?? state.path + (state.alpha || 0),
      geometry.vehicle,
      state.damage ?? '',
      state.warning || '',
      state.failure || '',
      state.stop || '',
      !!state.stall,
    ])
  }
  function reset() {
    pause()
    const next = {
      time: 0,
      distance: 0,
      lat: number('wLat'),
      lon: number('wLon'),
      alt: number('wAlt'),
      heading: number('wHead'),
      speed: number('wSpeed'),
      path: number('wPath'),
      bank: number('wBank'),
    }
    conditions()
    const floor = Earth.ground(next.lat, next.lon)
    next.alt = profile()
      ? floor + MissionReplay.profiles[profile()][0][2]
      : Math.max(next.alt, floor + 100)
    if (profile()) {
      Object.assign(next, MissionReplay.sample(profile(), 0, next))
      $('wAlt').value = next.alt.toFixed(2)
    }
    reading = -1
    lastChart = -1
    $('worldPause').textContent = profile() ? 'Play' : 'Fly'
    reserve = 0
    initial = next
    state = { ...initial }
    frames = []
    trace = undefined
    saveRow()
    dirty = true
    status(
      profile()
        ? ''
        : next.alt !== read('wAlt')
          ? 'Raised start 100 m above sampled terrain'
          : 'Arrows steer · W/S speed · drag to orbit'
    )
  }
  function guarded(fn) {
    return () => {
      try {
        fn()
      } catch (e) {
        pause()
        status(e.message)
      }
    }
  }
  $('loadWorld').onclick = guarded(reset)
  $('worldReset').onclick = guarded(() => {
    if (!initial) return
    for (const [k, v] of Object.entries({
      wLat: 'lat',
      wLon: 'lon',
      wAlt: 'alt',
      wHead: 'heading',
      wPath: 'path',
      wBank: 'bank',
      wSpeed: 'speed',
    }))
      $(k).value = initial[v]
    reset()
  })
  $('vehicle').onchange = guarded(() => {
    preset()
    reset()
  })
  $('region').onchange = guarded(() => {
    region()
    reset()
  })
  $('worldPause').onclick = guarded(() => {
    if (flying) {
      pause()
      if (state.time > frames.at(-1)[0]) saveRow()
      return
    }
    if (state?.stop && !state.done && state.stop !== 'Surface')
      return status(state.stop + ' · export CSV or reset to restart')
    if (state?.failure) return status(state.failure + ' · reset aircraft to restart')
    if (!state || !Earth.ready()) return
    conditions()
    reading = -1
    if (state.done || (!profile() && state.alt <= Earth.ground(state.lat, state.lon))) {
      reset()
    }
    last = performance.now()
    flying = true
    $('worldPause').textContent = 'Pause'
    status('')
  })
  $('worldClose').onclick = () => dialog.close()
  dialog.onclose = () => {
    if (dialog.open) return
    opening++
    if (mode === 'fly') Scenery.showPhotos()
    pause()
    cancelAnimationFrame(raf)
    weatherToken++
  }
  $('levelWorld').onclick = () => {
    $('wPath').value = $('wBank').value = 0
    dirty = true
  }
  rail.oninput = (e) => {
    dirty = true
    if (['wWind', 'wOffset', 'wFrom', 'wLat', 'wLon'].includes(e.target.id)) {
      weatherToken++
      $('wSource').textContent = 'Manual conditions.'
      $('wWeather').disabled = !places[+$('region').value][3]
    }
  }
  $('wWeather').onclick = async () => {
    const station = places[+$('region').value][3]
    if (!station) return
    const token = ++weatherToken
    $('wWeather').disabled = true
    $('wSource').textContent = 'Loading observation…'
    try {
      const res = await fetch(
        'https://api.weather.gov/stations/' + station + '/observations/latest',
        { signal: AbortSignal.timeout(9000), referrerPolicy: 'no-referrer', credentials: 'omit' }
      )
      if (!res.ok) throw Error('Station unavailable.')
      const obs = Atmosphere.observation((await res.json()).properties)
      if (token !== weatherToken) return
      $('wWind').value = obs.wind.toFixed(2)
      $('wFrom').value = obs.from
      $('wOffset').value = obs.offset.toFixed(1)
      $('wSource').textContent =
        station +
        ' · ' +
        obs.time +
        ' · NWS surface data held constant as wind and temperature offset. Check timestamp.'
      dirty = true
    } catch (e) {
      if (token === weatherToken)
        $('wSource').textContent = 'Weather unavailable. Retained prior inputs. ' + e.message
    } finally {
      if (token === weatherToken) $('wWeather').disabled = false
    }
  }
  function command(key, delta, id) {
    const el = $(id)
    if (keys.has(key)) el.value = clamp(+el.value + delta, +el.min, +el.max).toFixed(2)
  }
  function adjustTargets(dt) {
    command('ArrowUp', dt * 25, 'wPath')
    command('ArrowDown', -dt * 25, 'wPath')
    command('ArrowRight', dt * 42, 'wBank')
    command('ArrowLeft', -dt * 42, 'wBank')
    command('KeyW', dt * 100, 'wSpeed')
    command('KeyS', -dt * 100, 'wSpeed')
  }
  function controls(dt) {
    // A paused edit changes only the targets, never the recorded aircraft state.
    if (!flying && !profile() && keys.size) adjustTargets(dt)
  }
  function stop(reason, env, message) {
    state.stop = reason
    saveRow(env)
    pause()
    status(message)
  }
  function fly(dt) {
    const env = conditions(),
      kind = Fleet.models[geometry.vehicle]?.kind,
      trainer = geometry.vehicle === 3,
      sequence = profile(),
      step = Aero.dt
    const demand = sequence
      ? null
      : { path: number('wPath'), speed: number('wSpeed'), bank: number('wBank') }
    // All inputs, actuators and forces advance on the same simulation clock.
    // A render can carry zero, one or many complete steps.
    reserve += dt
    const n = Math.floor((reserve + 1e-10) / step)
    reserve = Math.max(0, reserve - n * step)
    for (let i = 0; i < n; i++) {
      const t = Math.round((state.time + step) * 1e6) / 1e6
      if (sequence) {
        state = MissionReplay.advance(sequence, state, initial, env, t - state.time)
        state.time = t
        if (sequence === 'rocket') state.alt += Earth.ground(state.lat, state.lon) - initial.alt
        const ground = Earth.ground(state.lat, state.lon)
        if (state.alt < ground - 1e-6 && (state.time > 1 || state.done)) {
          state.alt = ground
          state.done = true
          state.phase = 'Surface'
        }
        if (state.done) {
          stop(
            state.phase,
            env,
            state.phase === 'Surface'
              ? 'Surface reached · replay stopped'
              : 'Recording complete · select a stage to inspect'
          )
          return
        }
        if (Math.round(t / step) % 10 === 0) saveRow(env)
        if (!flying) return
        continue
      }
      if (keys.size) {
        adjustTargets(step)
        demand.path = number('wPath')
        demand.bank = number('wBank')
        demand.speed = number('wSpeed')
      }
      const warning = state.warning,
        stall = state.stall
      let limit
      if (trainer) {
        if (state.alt > 11000 || state.speed > 180) {
          stop('Trainer limit', env, 'Trainer limit · restart lower or slower')
          return
        }
        state = Trainer.advance(state, demand, env)
        if (state.alt > 11000 || state.speed > 180) limit = 'Trainer limit'
      } else {
        const commandAxis = (k, rate) => {
          state[k] += clamp(
            (demand[k] - state[k]) * (1 - Math.exp(-step * 5)),
            -rate * step,
            rate * step
          )
        }
        commandAxis('bank', 45)
        if (kind) {
          const air = Atmosphere.at(state.alt, state.speed, env.offset)
          Envelope.turn(state, demand.path, kind, step, air.density, demand.speed)
        } else {
          commandAxis('path', 28)
          commandAxis('speed', 120)
        }
        if (state.speed > 3500) {
          state.speed = 3500
          limit = 'Atmosphere speed limit'
        }
        const lateral = kind
          ? (state.load * Math.sin(state.bank * rad)) / Math.max(0.15, Math.cos(state.path * rad))
          : Math.tan(state.bank * rad)
        state.heading =
          (state.heading + 360 + (step * 9.80665 * lateral) / Math.max(25, state.speed) / rad) % 360
        const climbing = state.path > 0
        state = Atmosphere.advance(state, env, step)
        if (climbing && state.alt >= 85999) limit = 'Atmosphere ceiling'
      }
      state.time = t
      const floor = Earth.ground(state.lat, state.lon)
      if (state.alt <= floor) {
        state.alt = floor
        stop('Surface', env, 'Surface reached · Fly to restart')
        return
      }
      if (limit) {
        stop(limit, env, limit + ' · model boundary reached. Restart lower or slower.')
        return
      }
      if (kind) {
        const air = Atmosphere.at(state.alt, state.speed, env.offset)
        state = Envelope.assess(
          { ...state, ias: state.speed * Math.sqrt(air.density / 1.225) * 1.94384, mach: air.mach },
          kind,
          step
        )
        if (state.failure) {
          stop(state.failure, env, state.failure + ' · reset aircraft to restart')
          return
        }
      }
      if (
        Math.round(t / step) % 10 === 0 ||
        !!stall !== !!state.stall ||
        (warning || '') !== (state.warning || '')
      )
        saveRow(env)
      if (!flying) return
    }
  }
  let satellite = false
  $('wSat').onclick = () => {
    satellite = !satellite
    $('wSat').setAttribute('aria-pressed', satellite)
    $('wSat').textContent = satellite ? 'Disable NASA imagery' : 'Enable NASA imagery'
    if (!satellite) {
      Earth.clearImages()
      $('wTiles').textContent = 'Offline relief'
    }
    dirty = true
  }
  let cameraTarget
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  $('wCamera').onchange = () => {
    const preset = [
      [-0.66, 0.34],
      [-1.55, 0.14],
      [2.46, 0.24],
      [0, 1.29],
    ][$('wCamera').selectedIndex]
    if (preset) {
      if (reducedMotion.matches) {
        cameraTarget = null
        ;[orbit, elev] = preset
      } else
        cameraTarget = [
          orbit + Math.atan2(Math.sin(preset[0] - orbit), Math.cos(preset[0] - orbit)),
          preset[1],
        ]
    }
    dirty = true
  }
  $('wCinema').onclick = () => {
    const active = dialog.classList.toggle('cinema')
    $('wCinema').textContent = active ? 'Instruments' : 'Cinema'
    dirty = true
  }
  view.onwheel = (e) => {
    e.preventDefault()
    $('wZoom').value = +$('wZoom').value * Math.exp(-0.001 * e.deltaY)
    dirty = true
  }
  let quality = 1,
    budget = 0
  // Scrub the display without rewinding or mutating the live simulation.
  function displayedState() {
    const r = frames[reading]
    if (!r) return state
    return {
      time: r[0],
      lat: r[1],
      lon: r[2],
      alt: r[3],
      heading: r[4],
      path: r[5],
      bank: r[6],
      speed: r[7],
      alpha: r[18] === '' ? undefined : r[18],
      throttle: r[19],
      load: r[20],
      distance: Number(r[22]),
      phase: r[23],
      pitch: r[24],
      damage: Number.isFinite(r[26]) ? r[26] : undefined,
      warning: r[27],
      failure: r[28],
      stop: r[29],
      stall: r[30],
    }
  }
  function paint(target, state = displayedState()) {
    const [ctx, w, h] = target ? [target.getContext('2d'), 3840, 2160] : canvas('earthView')
    if (!w || !h) return
    const row = frames[reading]
    const env = row
        ? {
            wind: row[15],
            from: row[16],
            gust: row[17],
            offset: row[11] - Atmosphere.at(row[3], row[7], 0).temperatureK,
          }
        : conditions(),
      a = Atmosphere.at(state.alt, state.speed, env.offset),
      v = Atmosphere.vectors(state, env)
    if (satellite)
      Earth.images(state, (note) => {
        $('wTiles').textContent = note
        dirty = true
      })
    const ultra = $('wQuality').value === 'Ultra',
      auto = $('wRender').value === 'Auto' && Renderer.available(),
      magnification = +$('wZoom').value
    Earth.render(
      ctx,
      w,
      h,
      state,
      state.heading * rad + orbit,
      -elev * 0.49,
      $('wLight').value,
      !!target,
      auto ? 0 : +$('wCloud').value,
      ultra,
      target || !flying ? 1 : quality
    )
    const gpu =
      auto &&
      Renderer.draw(
        ctx,
        w,
        h,
        geometry,
        state,
        orbit,
        elev,
        $('wLight').value,
        +$('wCloud').value,
        magnification,
        !!target,
        ultra,
        target || !flying ? 1 : quality
      )
    $('wBackend').textContent = gpu
      ? 'WebGL 2 · ' + Renderer.resolution() + ' px'
      : 'CPU · compatibility mode'
    if (!gpu) {
      if (auto && +$('wCloud').value)
        Earth.render(
          ctx,
          w,
          h,
          state,
          state.heading * rad + orbit,
          -elev * 0.49,
          $('wLight').value,
          !!target,
          +$('wCloud').value,
          ultra
        )
      const extent = Math.max(...geometry.size)
      // Reuse the shaded mesh while only scenery and instruments are changing.
      const key = [
        w,
        h,
        magnification,
        orbit,
        elev,
        state.bank,
        state.pitch ?? state.path,
        state.alpha,
        $('wLight').value,
      ].join('/')
      if (target || geometry.lastView !== key) {
        const layer = target || document.createElement('canvas')
        if (!target) {
          layer.width = w
          layer.height = h
        }
        Airframe.draw(
          layer.getContext('2d'),
          geometry.faces,
          w / 2,
          h * 0.52,
          (Math.min(w * 0.69, h * 0.8) * magnification) / extent,
          orbit,
          elev,
          state.bank * rad,
          (state.pitch ?? state.path + (state.alpha || 0)) * rad,
          {
            center: geometry.center,
            aerial: true,
            lighting: $('wLight').value,
            perspective: 0.36 / extent,
          }
        )
        if (target) return
        geometry.layer = layer
        geometry.lastView = key
      }
      ctx.drawImage(geometry.layer, 0, 0, w, h)
    }
    if (target) return
    if (!dialog.classList.contains('cinema')) Earth.inset(ctx, w, h, state)
    $('worldRead').textContent =
      'M ' +
      a.mach.toFixed(3) +
      '    /    ' +
      a.regime.toUpperCase() +
      '   ·   ' +
      state.speed.toFixed(0) +
      ' m/s TAS\n' +
      state.alt.toFixed(0) +
      ' m MSL    ' +
      (state.alt - Earth.ground(state.lat, state.lon)).toFixed(0) +
      ' m AGL    ' +
      state.heading.toFixed(1) +
      '° HDG\n' +
      state.lat.toFixed(4) +
      '°    ' +
      state.lon.toFixed(4) +
      '°    ' +
      (state.distance / 1000).toFixed(1) +
      ' km'
    if (state.alpha != null)
      $('worldRead').textContent +=
        '\n' +
        (state.stall ? 'STALL  ' : '') +
        state.alpha.toFixed(1) +
        '° AoA   ' +
        (100 * state.throttle).toFixed() +
        '% power   ' +
        state.load.toFixed(2) +
        ' g'
    if (state.damage != null)
      $('worldRead').textContent +=
        '\n' +
        state.load.toFixed(2) +
        ' g · stress ' +
        Math.round(state.damage * 100) +
        '% ' +
        (state.failure || state.warning || '')
    $('airRead').textContent = [
      'Air temp   ' + (a.temperatureK - 273.15).toFixed(2) + ' °C',
      'Pressure   ' + a.pressurePa.toPrecision(5) + ' Pa',
      'Density    ' + a.density.toPrecision(5) + ' kg/m³',
      'Sound      ' + a.sound.toFixed(2) + ' m/s',
      'Dynamic q  ' + a.qPa.toPrecision(5) + ' Pa',
      'Ground     ' + v.groundSpeed.toFixed(2) + ' m/s',
      'Climb      ' + v.vertical.toFixed(2) + ' m/s',
      'Time       ' + state.time.toFixed(1) + ' s',
      a.mach >= 5 ? 'Ideal gas only. Real-gas heating excluded.' : '',
    ].join('\n')
    $('gustRead').textContent = env.gust + ' m/s (limited to wind speed)'
  }
  function loop(now) {
    if (!dialog.open) return
    const dt = clamp((now - last) / 1000, 0, 0.18)
    if (flying) {
      budget += dt > 0.042 ? 1 : dt < 0.023 ? -1 : 0
      if (budget >= 3) {
        quality = Math.max(0.55, quality - 0.15)
        budget = 0
      }
      if (budget <= -40) {
        quality = Math.min(1, quality + 0.15)
        budget = 0
      }
    }
    last = now
    if (cameraTarget) {
      const f = 1 - Math.exp(-13 * dt)
      orbit += (cameraTarget[0] - orbit) * f
      elev += (cameraTarget[1] - elev) * f
      if (Math.hypot(cameraTarget[0] - orbit, cameraTarget[1] - elev) < 0.002) {
        ;[orbit, elev] = cameraTarget
        cameraTarget = null
      }
      dirty = true
    }
    if (state && (flying || dirty || keys.size)) {
      dirty = false
      guarded(() => {
        controls(dt)
        if (flying) fly(+$('wRate').value * dt)
        paint()
        timeline()
      })()
    }
    raf = requestAnimationFrame(loop)
  }
  let opening = 0
  async function open(i = 1) {
    const token = ++opening
    setRunning(false)
    if (!dialog.open) dialog.showModal()
    status('Loading global elevation…')
    $('vehicle').value = i
    try {
      await Promise.all([
        Earth.load(),
        ...['swPrint', 'swEmblem'].map((id) =>
          $(id)
            .decode()
            .catch(() => {})
        ),
      ])
      if (!dialog.open || token !== opening) return
      region()
      cancelAnimationFrame(raf)
      last = performance.now()
      loop(last)
      requestAnimationFrame(() => {
        if (!dialog.open || token !== opening) return
        Earth.loadCoast().then(() => {
          dirty = true
        })
      })
      if (i === -1 && !Designer.save()?.parts?.length) {
        $('vehicle').value = 1
        preset()
        reset()
        status('Empty CAD. Previewing the 787-9 instead.')
        return
      }
      preset()
      reset()
    } catch (e) {
      if (dialog.open && token === opening) status(e.message)
    }
  }
  $('worldOpen').onclick = () => open()
  $('worldCAD').onclick = () => open(-1)
  // One explicit local checkpoint for long traversals, independent of studio autosave.
  async function checkpoint(value) {
    const slot = DeviceProfile.scope('swort-world-runs')
    if (DeviceProfile.cloud) {
      if (!value) return JSON.parse(DeviceProfile.storage().getItem(slot))
      DeviceProfile.storage().setItem(slot, JSON.stringify(value))
      return
    }
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open(slot, 1)
      r.onupgradeneeded = () => r.result.createObjectStore('slot')
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => reject(r.error)
    })
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('slot', value ? 'readwrite' : 'readonly'),
          store = tx.objectStore('slot')
        const request = value ? store.put(value, 'flight') : store.get('flight')
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  }
  const settingIds = [
    'vehicle',
    'region',
    'wRate',
    'wSpeed',
    'wBank',
    'wPath',
    'wWind',
    'wOffset',
    'wFrom',
    'wGust',
    'wLight',
    'wCloud',
    'wLat',
    'wLon',
    'wAlt',
    'wHead',
  ]
  $('saveWorld').onclick = async () => {
    try {
      pause()
      if (!state || !geometry) return status('Load an aircraft first.')
      conditions()
      if (state.time > frames.at(-1)[0]) saveRow()
      if ((await checkpoint()) && !confirm('Replace the saved World checkpoint on this device?'))
        return
      await checkpoint({
        version: 1,
        state,
        initial,
        frames,
        orbit,
        elev,
        parts: geometry.parts,
        source: $('wSource').textContent,
        inputs: Object.fromEntries(settingIds.map((id) => [id, $(id).value])),
      })
      status(
        (DeviceProfile.cloud ? 'Saved in this tab · ' : 'Saved locally · ') +
          frames.length +
          ' samples'
      )
    } catch (e) {
      status('Checkpoint failed · ' + e.message)
    }
  }
  $('restoreWorld').onclick = async () => {
    try {
      pause()
      const record = await checkpoint()
      if (!record || record.version !== 1)
        return status('No World checkpoint saved on this device.')
      const id = Number(record.inputs.vehicle)
      if (
        !Number.isInteger(id) ||
        id < -1 ||
        id >= Fleet.models.length ||
        !Array.isArray(record.frames) ||
        !record.frames.length ||
        record.frames.length > capacity ||
        record.frames.some(
          (r, i) =>
            !Array.isArray(r) ||
            r.length < 21 ||
            !Number.isFinite(r[0]) ||
            (i && r[0] <= record.frames[i - 1][0])
        )
      )
        throw Error('Invalid recording')
      const next = build(id, false, record.parts)
      next.vehicle = id
      for (const k of ['time', 'alt', 'lat', 'lon', 'heading', 'path', 'bank', 'speed', 'distance'])
        if (!Number.isFinite(record.state[k])) throw Error('Invalid flight state')
      if (!dialog.open) return
      $('region').value = record.inputs.region
      region()
      for (const k of settingIds) $(k).value = record.inputs[k]
      state = record.state
      initial = record.initial
      frames = record.frames.map((r) => {
        const row =
          r.length >= 26 ? r : [...r, r[3] - Earth.ground(r[1], r[2]), '', 'Manual', r[5], id]
        return row.length >= 31 ? row : [...row, '', '', '', '', false]
      })
      trace = undefined
      reading = -1
      lastChart = -1
      cameraTarget = null
      orbit = record.orbit
      elev = record.elev
      geometry = next
      trainerMode()
      pause()
      $('wSource').textContent = record.source
      dirty = true
      status(
        'Restored · ' +
          frames.length +
          ' samples' +
          (frames[0][0] > 0 ? ' · legacy run starts at ' + frames[0][0].toFixed(2) + ' s' : '')
      )
    } catch (e) {
      status('Restore failed · ' + e.message)
    }
  }
  function exportRun() {
    if (!frames.length) throw Error('Start a run first.')
    if (state.time > frames.at(-1)[0]) saveRow()
    if (frames.length < 2) throw Error('Press Fly to record before exporting.')
    return [
      'time_s,latitude,longitude,altitude_m,heading_deg,path_deg,roll_deg,airspeed_mps,speed_mps,climb_m_s,mach,temp_K,pressure_Pa,rho_kg_m3,q_pa,wind_mps,wind_from_deg,gust_mps,alpha_deg,throttle,load_g,height_agl_m,distance_m,event,pitch_deg,vehicle_id,stress_fraction,overspeed,load_limit,failed,stopped,stall',
      ...frames.map((r, i) => {
        const last = frames[i - 1],
          csv = r.slice(0, 27)
        const events = []
        if (r[23] !== last?.[23]) events.push(r[23])
        if (r[27] !== (last?.[27] || '')) events.push(r[27] || 'Limit cleared')
        if (!!r[30] !== !!last?.[30]) events.push(r[30] ? 'Stall' : 'Stall cleared')
        if (r[28]) events.push(r[28])
        if (r[29]) events.push(r[29])
        csv[23] = [...new Set(events)].join(' · ')
        csv.push(+(r[27] === 'OVERSPEED'), +(r[27] === 'LOAD LIMIT'), +!!r[28], +!!r[29], +!!r[30])
        return csv.join(',')
      }),
    ].join('\n')
  }
  $('wScope').onclick = () => {
    pause()
    FlightStudio.scope(frames, inspect)
  }
  $('worldCsv').onclick = guarded(() => downloadText('world-flight.csv', exportRun()))
  $('worldLogs').onclick = async () => {
    const button = $('worldLogs')
    button.disabled = true
    try {
      pause()
      const csv = exportRun()
      const name =
        $('vehicle').selectedOptions[0].text +
        (profile()
          ? ' · Synthetic replay'
          : geometry.vehicle === 3
            ? ' · Trainer dynamics'
            : ' · Kinematic World')
      if (csv.length <= 2_000_000) {
        try {
          sessionStorage.setItem(
            DeviceProfile.scope('swort.flighttrace.review'),
            JSON.stringify({ name, csv })
          )
          location.assign('analyzer.html#run')
          return
        } catch {
          // A low storage quota can affect even a small flight.
        }
      }
      status('Preparing the complete recording for analysis…')
      const run = frames
      const id = await window.FlightRecording.storeCSV(csv, name)
      if (run === frames && dialog.open)
        location.assign('analyzer.html#recording=' + encodeURIComponent(id))
    } catch (e) {
      status('Cannot transfer recording · ' + e.message + ' Export CSV to keep this run.')
    } finally {
      button.disabled = false
    }
  }
  $('worldShot').onclick = guarded(() => {
    const out = document.createElement('canvas')
    out.width = 3840
    out.height = 2160
    paint(out)
    out.toBlob((blob) => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'world-3840x2160.png'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    })
  })
  dialog.onkeydown = (e) => {
    if (profile() || e.target.matches('input,select')) return
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS'].includes(e.code)) {
      keys.add(e.code)
      e.preventDefault()
    }
  }
  dialog.onkeyup = (e) => keys.delete(e.code)
  window.addEventListener('blur', () => {
    if (dialog.open) pause()
  })
  for (const btn of document.querySelectorAll('#worldTouches [data-key]')) {
    btn.onpointerdown = (e) => {
      btn.setPointerCapture(e.pointerId)
      keys.add(btn.dataset.key)
    }
    btn.onlostpointercapture = () => keys.delete(btn.dataset.key)
  }
  view.onpointerdown = (e) => {
    cameraTarget = null
    pointer = [e.clientX, e.clientY, orbit, elev]
    view.setPointerCapture(e.pointerId)
  }
  view.onpointermove = (e) => {
    if (pointer) {
      $('wCamera').selectedIndex = 4
      orbit = pointer[2] + (e.clientX - pointer[0]) * 0.008
      elev = clamp(pointer[3] + (e.clientY - pointer[1]) * 0.006, -0.35, 1.3)
      dirty = true
    }
  }
  view.onlostpointercapture = () => (pointer = null)
  new ResizeObserver(() => (dirty = true)).observe(view)
})()
