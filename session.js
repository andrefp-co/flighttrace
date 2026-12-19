'use strict'
;(() => {
  const key = Revisions.key
  let checkpoint
  function scheduleSnapshot(json) {
    clearTimeout(checkpoint)
    const name = $('projectName').value
    checkpoint = setTimeout(() => {
      if (active && !conflict && previous === json)
        Revisions.add('Auto · ' + name, json, true).catch(() => {
          status.title = 'Autosaved, but revision storage is unavailable. Export a copy.'
        })
    }, 15000)
  }
  let active = false,
    previous = null,
    baseline = null,
    timer,
    warning = false,
    conflict = false
  const status = $('saved')
  // Share the active document with the hub and review pages in this tab.
  // Reconstruct from the visible editors. Never persist arbitrary hashes or URL parameters.
  function rememberView() {
    if (!active || DeviceProfile.locked) return
    const view = $('worldLab').open
      ? '#world'
      : $('mlDesk').open
        ? $('mlDesk').querySelector('[data-doc="circuitTab"][aria-pressed="true"]')
          ? '#circuit'
          : '#layout'
        : $('sheetDesk').open
          ? '#wiring'
          : $('pcb').open
            ? '#pcb'
            : mode === 'power' && $('dcFirmware').getAttribute('aria-pressed') === 'true'
              ? '#firmware'
              : {
                  drawing: '#drawing',
                  model: '#cad',
                  power: '#electrical',
                  lab: '#bench',
                  code: '#code',
                  fly: '#flight',
                }[mode]
    if (!view) return
    try {
      const key = DeviceProfile.scope('swort.studio.last-view.v1')
      if (sessionStorage.getItem(key) !== view) sessionStorage.setItem(key, view)
    } catch {}
  }
  addEventListener('pagehide', rememberView)
  addEventListener('pageshow', rememberView)
  addEventListener('hashchange', () => requestAnimationFrame(rememberView))
  const watchView = new MutationObserver(rememberView)
  for (const rail of document.querySelectorAll('nav.suite, nav.docRail'))
    watchView.observe(rail, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] })
  for (const name of ['worldLab', 'mlDesk', 'sheetDesk', 'pcb'])
    watchView.observe($(name), { attributes: true, attributeFilter: ['open'] })
  function persist(reopening = false) {
    if (!active || DeviceProfile.locked) return true
    try {
      const value = saveProject(true)
      if (conflict) throw Error('Newer project in another tab')
      // A restored project that nobody edited is not written back. Opening a second
      // tab would otherwise replace the stored copy and block saving in the first.
      if (reopening === true) baseline = value
      if (value !== previous && value !== baseline) {
        baseline = null
        if (DeviceProfile.storage().getItem(key) !== previous) {
          conflict = true
          throw Error('Newer project in another tab')
        }
        DeviceProfile.storage().setItem(key, value)
        if (previous && !DeviceProfile.cloud) scheduleSnapshot(value)
        previous = value
      }
      status.textContent = DeviceProfile.cloud ? 'Saved in this tab' : 'Saved locally'
      warning = false
      return true
    } catch (e) {
      warning = true
      status.textContent = 'Unsaved · Export JSON'
      status.title = e.message
      return false
    }
  }
  window.flushWorkspace = () => active && persist()
  function queue() {
    if (!active) return
    clearTimeout(timer)
    timer = setTimeout(persist, 500)
  }
  for (const type of ['input', 'change', 'click', 'pointerup', 'keyup'])
    document.addEventListener(type, queue, true)
  window.addEventListener('pagehide', persist)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) persist()
  })
  window.addEventListener('beforeunload', (e) => {
    if (!DeviceProfile.locked && (!persist() || warning)) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  setInterval(() => {
    if (active && running) persist()
  }, 5000)
  status.onclick = () => {
    if (warning) {
      $('export').click()
      return
    }
    if (
      confirm(
        'Remove this browser’s saved project and stop autosaving until reload? Export JSON first to keep a copy.'
      )
    ) {
      try {
        DeviceProfile.storage().removeItem(key)
        active = false
        status.textContent = 'Autosave off'
        status.disabled = true
      } catch {
        status.textContent = 'Storage unavailable'
      }
    }
  }
  $('units').onclick = () => {
    units(!aviation)
    try {
      localStorage.setItem('swort.flighttrace.units', aviation ? 'aviation' : 'metric')
    } catch {}
  }
  $('cloudOpen').onclick = () => {
    if (persist()) location.assign('hub.html#projects')
  }
  $('mlBuy').onclick = () => {
    if (persist()) location.assign('hub.html#fabricate')
  }
  $('validateRun').onclick = () => {
    if (rows.length < 2) return alert('Record a flight before comparing.')
    setRunning(false)
    try {
      sessionStorage.setItem(
        DeviceProfile.scope('swort.flighttrace.validation'),
        JSON.stringify({ name: $('projectName').value, csv: telemetryText() })
      )
      if (persist()) location.assign('validate.html?v=65#run')
    } catch {
      alert('No room for this run. Export Telemetry CSV and open it in Validation.')
    }
  }
  function reviewCSV() {
    const csv = telemetryText()
    let data
    try {
      data = Compute.circuit(busValues(), rows, $('firmware').value).data
    } catch {
      return csv
    }
    const lines = csv.split('\n')
    lines[0] += ',bus_v,current_a,monitor_warning,event'
    let flagged = false
    for (const [i, sample] of data.entries()) {
      const next = sample.values.warning !== 0
      const event = flagged === next ? '' : next ? 'Monitor warning' : 'Monitor cleared'
      lines[i + 1] += ',' + [sample.bus_v, sample.current, sample.values.warning, event].join(',')
      flagged = next
    }
    return lines.join('\n')
  }
  $('reviewRun').onclick = () => {
    if (rows.length < 2) return
    setRunning(false)
    try {
      sessionStorage.setItem(
        DeviceProfile.scope('swort.flighttrace.review'),
        JSON.stringify({ name: $('projectName').value, csv: reviewCSV() })
      )
      if (window.flushWorkspace()) location.assign('analyzer.html#run')
      else alert('Export a project copy before leaving Studio.')
    } catch {
      alert('No space for the run in this tab. Export Telemetry CSV and open it in Log analysis.')
    }
  }
  // A sampled grid with an exact inset serves the first example. Gate new
  // trajectories and high resolution captures on the complete grid.
  for (const id of ['play', 'batch', 'demoRun', 'uhd', 'replay']) {
    const el = $(id),
      action = el.onclick
    el.onclick = async (e) => {
      if (!ready || el.disabled) return
      if (!Scenery.detailed() && (id !== 'uhd' || mode === 'fly')) {
        el.disabled = true
        try {
          await Scenery.detail()
        } catch (err) {
          alert(err.message)
          return
        } finally {
          el.disabled = false
        }
      }
      action.call(el, e)
    }
  }
  function navigate() {
    window.followingRoute = true
    try {
      for (const [id, hash] of [
        ['mlDesk', '#layout'],
        ['sheetDesk', '#wiring'],
        ['pcb', '#pcb'],
        ['worldLab', '#world'],
      ]) {
        if (
          $(id).open &&
          location.hash !== hash &&
          !(id === 'mlDesk' && location.hash === '#circuit')
        )
          $(id).close()
      }
      route()
    } finally {
      window.followingRoute = false
    }
  }
  function route() {
    const dest = {
      '#drawing': 'drawing',
      '#cad': 'model',
      '#electrical': 'power',
      '#bench': 'lab',
      '#code': 'code',
      '#flight': 'fly',
    }[location.hash]
    if (location.hash === '#console') {
      desk('drawing')
      ControlRoom.open()
    } else if (location.hash === '#layout') LayoutDesk.open()
    else if (location.hash === '#circuit') LayoutDesk.open('sheet')
    else if (location.hash === '#wiring') $('sheetOpen').click()
    else if (location.hash === '#firmware') Documents.monitor()
    else if (location.hash === '#pcb') $('pcOpen').click()
    else if (location.hash === '#world') {
      desk('fly')
      $('worldOpen').click()
    } else if (location.hash === '#fleet') {
      const url = new URL(location.href)
      $('fleetOpen').dataset.preview = url.searchParams.get('vehicle') || ''
      if (location.protocol !== 'file:' && url.searchParams.has('vehicle')) {
        url.searchParams.delete('vehicle')
        history.replaceState(history.state, '', url)
      }
      $('modelTab').click()
      $('fleetOpen').click()
    } else if (location.hash === '#schematic') {
      $('labTab').click()
      $('schematic').click()
    } else if (location.hash === '#projects') {
      $('versions').click()
    } else if (location.hash === '#review') {
      $('labTab').click()
      $('openReview').click()
    } else if (dest) $(dest + 'Tab').click()
    else desk('drawing')
  }
  // The overview includes exact DEM samples across the example corridor.
  // Check both traces before restoring. Only trajectories outside this inset
  // need the full terrain grids to recompute above-ground height.
  function prepareTerrain(project) {
    const outside = (r) => r.x < -2400 || r.x > 7600 || r.y < -9300 || r.y > 700
    if (project.rows.some(outside) || project.pin?.rows?.some(outside)) return Scenery.detail()
  }
  async function boot() {
    await DeviceProfile.ready
    if (DeviceProfile.locked) return
    $('alert').textContent = 'Preparing the example flight'
    await Promise.all([Scenery.load(), globalThis.StudioModules?.boot()])
    launch(Aero.defaults)
    ready = true
    let restored = false
    try {
      previous = DeviceProfile.storage().getItem(key)
      if (previous) {
        const saved = JSON.parse(previous)
        await prepareTerrain(saved)
        await globalThis.StudioModules?.prepare(saved)
        restoreRun(saved, true)
        restored = true
      }
      units(localStorage.getItem('swort.flighttrace.units') === 'aviation')
    } catch (e) {
      if (previous) {
        conflict = true
        alert('Could not restore the saved project. The saved copy will be preserved. ' + e.message)
      }
    }
    let openedRevision = false
    if (!conflict) {
      try {
        const chosen = await Revisions.take(previous)
        if (chosen) {
          await prepareTerrain(chosen)
          await globalThis.StudioModules?.prepare(chosen)
          if (DeviceProfile.storage().getItem(key) !== previous)
            throw Error('Project changed in another tab')
          restoreRun(chosen)
          openedRevision = restored = true
        }
      } catch (err) {
        alert('Could not open the revision. ' + err.message)
      }
    }
    if (
      !conflict &&
      !restored &&
      !previous &&
      new URL(location.href).searchParams.get('example') === 'teton'
    ) {
      try {
        const response = await fetch('teton-project.json')
        if (!response.ok) throw Error('Example unavailable')
        const sample = await response.json()
        await prepareTerrain(sample)
        await globalThis.StudioModules?.prepare(sample)
        restoreRun(sample)
        openedRevision = restored = true
      } catch (e) {
        alert('Could not load the hub example. Opening the default project. ' + e.message)
      }
    }
    if (
      location.hash === '#bus-study' &&
      (!restored || confirm('Load the bus example in place of the current project?'))
    ) {
      pin = null
      populate(Aero.defaults)
      launch(Aero.defaults)
      await Scenery.detail()
      busStudy()
    } else {
      if (!restored) {
        busInputs.limit.value = 2.2
        $('projectName').value = 'Teton 01'
        exampleFlight(false)
        seek(rows.length - 1)
      }
      if (rows.length > 1) $('channel').value = 'bank'
      // Scripts after this one attach the dialogs that a deep link opens.
      if (document.readyState === 'loading')
        await new Promise((done) => addEventListener('DOMContentLoaded', done, { once: true }))
      if (['#layout', '#circuit', '#wiring'].includes(location.hash)) desk('power')
      navigate()
    }
    window.MoveCoach?.flight()
    active = true
    activeStudio = true
    rememberView()
    persist(restored && !openedRevision)
    window.addEventListener('hashchange', () =>
      globalThis.StudioModules ? StudioModules.navigate(navigate) : navigate()
    )
    BrowserDesk.boot()
    const deskLink = new URL(location.href).searchParams.get('desk')
    if (
      location.hash === '#electrical' &&
      ['layout', 'schematic'].includes(deskLink) &&
      location.protocol !== 'file:'
    ) {
      const clean = new URL(location.href)
      clean.searchParams.delete('desk')
      clean.hash = deskLink === 'layout' ? '#layout' : '#wiring'
      history.replaceState(null, '', clean)
      navigate()
    }
    if (location.hash === '#electrical' && deskLink === 'layout') LayoutDesk.open()
    if (location.hash === '#electrical' && ['schematic', 'assembly'].includes(deskLink)) {
      $('sheetOpen').click()
      if (deskLink === 'assembly' && !$('seReview').disabled) $('seReview').click()
    }
    if (
      new URL(location.href).searchParams.get('coach') === 'best' &&
      !document.querySelector('dialog[open]')
    ) {
      window.MoveCoach?.open()
      requestAnimationFrame(() => $('studyTab').click())
    }
    requestAnimationFrame(loop)
  }
  populate(Aero.defaults)
  boot().catch((e) => {
    $('alert').textContent = 'Project unavailable. ' + e.message
    console.error(e)
  })
})()
