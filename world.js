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
    $('fleetRef').hidden = i > 3
    $('fleetRef').href = i < 3 ? links[0] + '#page=' + (20 + i) : links[1]
    ;[...$('fleetOptions').children].forEach((b, j) => b.setAttribute('aria-pressed', i === j))
  }
  Fleet.models.forEach((m, i) => {
    $('vehicle').add(new Option(m.name, i))
    add($('fleetOptions'), 'button', m.name).onclick = () => select(i)
  })
  $('vehicle').add(new Option('Current CAD geometry', -1))
  places.forEach(([title], i) => $('region').add(new Option(title, i)))
  $('region').value = '1'
  function catalog() {
    setRunning(false)
    box.showModal()
    select(chosen)
  }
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
  let reserve = 0
  function trainerMode() {
    $('trainerInfo').textContent =
      geometry.vehicle === 3
        ? 'Trainer · speed, path and bank are targets. Limited power and lift.'
        : geometry.vehicle === -1
          ? 'CAD · prescribed motion'
          : 'Speed and path are targets. Stress accumulates beyond simulated limits.'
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
    $('worldPause').textContent = 'Fly'
    keys.clear()
  }
  function saveRow() {
    const env = conditions(),
      a = Atmosphere.at(state.alt, state.speed, env.offset),
      v = Atmosphere.vectors(state, env)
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
    ])
    if (frames.length > 36000) frames.splice(0, 1000)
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
    next.alt = Math.max(next.alt, floor + 100)
    reserve = 0
    initial = next
    state = { ...initial }
    frames = []
    saveRow()
    dirty = true
    status(
      next.alt !== read('wAlt')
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
    if (flying) return pause()
    if (state?.failure) return status(state.failure + ' · reset aircraft to restart')
    if (!state || !Earth.ready()) return
    conditions()
    if (state.alt <= Earth.ground(state.lat, state.lon)) {
      reset()
    }
    last = performance.now()
    flying = true
    $('worldPause').textContent = 'Pause'
    status('')
  })
  $('worldClose').onclick = () => dialog.close()
  dialog.onclose = () => {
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
  function controls(dt) {
    command('ArrowUp', dt * 25, 'wPath')
    command('ArrowDown', -dt * 25, 'wPath')
    command('ArrowRight', dt * 42, 'wBank')
    command('ArrowLeft', -dt * 42, 'wBank')
    command('KeyW', dt * 100, 'wSpeed')
    command('KeyS', -dt * 100, 'wSpeed')
    if (geometry.vehicle === 3) return
    for (const [k, id, limit] of [
      ['bank', 'wBank', 45],
      ['path', 'wPath', 28],
      ['speed', 'wSpeed', 120],
    ]) {
      if (Fleet.models[geometry.vehicle] && (!flying || k !== 'bank')) continue
      const delta = number(id) - state[k]
      state[k] += flying ? clamp(delta * (1 - Math.exp(-dt * 5)), -limit * dt, limit * dt) : delta
    }
  }
  function fly(dt) {
    const env = conditions(),
      trainer = geometry.vehicle === 3,
      n = trainer ? Math.floor((dt + reserve) / Aero.dt) : Math.ceil(dt / 0.04)
    const kind = Fleet.models[geometry.vehicle]?.kind
    if (trainer) reserve += dt - n * Aero.dt
    const demand = { path: number('wPath'), speed: number('wSpeed'), bank: number('wBank') }
    for (let j = 0; j < n; j++) {
      if (trainer) {
        if (state.alt > 11000 || state.speed > 180) {
          pause()
          status('Trainer limit · restart lower or slower')
          break
        }
        state = Trainer.advance(state, demand, env)
      } else {
        const step = dt / n
        if (kind) {
          const air = Atmosphere.at(state.alt, state.speed, env.offset)
          Envelope.turn(state, demand.path, kind, step, air.density, demand.speed)
        }
        const lateral = kind
          ? (state.load * Math.sin(state.bank * rad)) / Math.max(0.15, Math.cos(state.path * rad))
          : Math.tan(state.bank * rad)
        state.heading =
          (state.heading + 360 + (step * 9.80665 * lateral) / Math.max(25, state.speed) / rad) % 360
        state = Atmosphere.advance(state, env, step)
        if (state.alt === 85999 && state.path === 0) {
          $('wPath').value = 0
          status('Atmosphere ceiling · leveled at 85,999 m')
        }
      }
      if (kind) {
        const air = Atmosphere.at(state.alt, state.speed, env.offset)
        state = Envelope.assess(
          { ...state, ias: state.speed * Math.sqrt(air.density / 1.225) * 1.94384, mach: air.mach },
          kind,
          trainer ? Aero.dt : dt / n
        )
        if (state.failure) {
          saveRow()
          pause()
          status(state.failure + ' · reset aircraft to restart')
          break
        }
      }
      const floor = Earth.ground(state.lat, state.lon)
      if (state.alt <= floor) {
        state.alt = floor
        saveRow()
        pause()
        status('Surface reached · Fly to restart')
        break
      }
      if (state.time - frames.at(-1)[0] >= 0.99) saveRow()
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
  $('wCamera').onchange = () => {
    const preset = [
      [-0.66, 0.34],
      [-1.55, 0.14],
      [2.46, 0.24],
      [0, 1.29],
    ][$('wCamera').selectedIndex]
    if (preset) [orbit, elev] = preset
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
  function paint(target) {
    const [ctx, w, h] = target ? [target.getContext('2d'), 3840, 2160] : canvas('earthView')
    if (!w || !h) return
    const env = conditions(),
      a = Atmosphere.at(state.alt, state.speed, env.offset),
      v = Atmosphere.vectors(state, env)
    if (satellite)
      Earth.images(state, (note) => {
        $('wTiles').textContent = note
        dirty = true
      })
    const ultra = $('wQuality').value === 'Ultra',
      auto = $('wRender').value === 'Auto',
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
      ultra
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
        ultra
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
        state.path,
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
          (state.path + (state.alpha || 0)) * rad,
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
    last = now
    if (state && (flying || dirty || keys.size)) {
      dirty = false
      guarded(() => {
        controls(dt)
        if (flying) fly(+$('wRate').value * dt)
        paint()
      })()
    }
    raf = requestAnimationFrame(loop)
  }
  async function open(i = 1) {
    setRunning(false)
    dialog.showModal()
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
      if (!dialog.open) return
      region()
      cancelAnimationFrame(raf)
      last = performance.now()
      loop(last)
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
      status(e.message)
    }
  }
  $('worldOpen').onclick = () => open()
  $('worldCAD').onclick = () => open(-1)
  // One explicit local checkpoint for long traversals, independent of studio autosave.
  async function checkpoint(value) {
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open('swort-world-runs', 1)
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
      controls(0)
      conditions()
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
      status('Saved locally · ' + frames.length + ' samples')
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
        record.frames.length > 36000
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
      frames = record.frames
      orbit = record.orbit
      elev = record.elev
      geometry = next
      trainerMode()
      $('wSource').textContent = record.source
      dirty = true
      status('Restored · ' + frames.length + ' samples')
    } catch (e) {
      status('Restore failed · ' + e.message)
    }
  }
  function exportRun() {
    if (!frames.length) throw Error('Start a run first.')
    if (state.time > frames.at(-1)[0]) saveRow()
    if (frames.length < 2) throw Error('Press Fly to record before exporting.')
    return [
      'time_s,latitude,longitude,altitude_m,heading_deg,path_deg,roll_deg,airspeed_mps,speed_mps,climb_m_s,mach,temp_K,pressure_Pa,rho_kg_m3,q_pa,wind_mps,wind_from_deg,gust_mps,alpha_deg,throttle,load_g',
      ...frames.map((r) => r.join(',')),
    ].join('\n')
  }
  $('worldCsv').onclick = guarded(() => downloadText('world-flight.csv', exportRun()))
  $('worldLogs').onclick = guarded(() => {
    pause()
    const csv = exportRun()
    const name =
      $('vehicle').selectedOptions[0].text +
      (geometry.vehicle === 3 ? ' · Trainer dynamics' : ' · Kinematic World')
    try {
      sessionStorage.setItem('swort.flighttrace.review', JSON.stringify({ name, csv }))
    } catch {
      throw Error('Run too large for this tab. Export CSV instead.')
    }
    location.assign('analyzer.html#run')
  })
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
    if (e.target.matches('input,select')) return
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
