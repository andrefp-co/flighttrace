// Pages-only bootstrap. Desktop and source builds use the original scripts.
// Keep the assembly used by Drawing intact until CAD needs the full editor.
;(() => {
  const loaded = new Set()
  const pending = new Map()
  const names = {
    cad: 'CAD',
    pcb: 'Electronics',
    models: 'Package library',
    layout: 'PCB layout',
    solvers: 'Engineering studies',
  }
  let seed
  // Drawing stores the example aircraft on the first visit. Recreate only that
  // exact geometry here. Any edits, imported shapes or sketches go through CAD.
  function isExample(state) {
    if (state?.selected !== -1 || state.drawing || !Array.isArray(state.parts)) return false
    const original = initialDesign(Aero.defaults)
    if (state.parts.length !== original.parts.length || state.parts.some((part) => part?.shape))
      return false
    return JSON.stringify(state) === JSON.stringify(original)
  }
  const draft = {
    save: () => (seed ? structuredClone(seed) : null),
    validate(state) {
      if (!isExample(state)) throw Error('Load the CAD editor before restoring a design.')
    },
    restore(state) {
      if (state) draft.validate(state)
      seed = state ? initialDesign(Aero.defaults) : null
    },
    linkedPCB: () => undefined,
    flightStatus() {},
    reviewAssembly() {
      if (!seed) seed = initialDesign(p)
      return { built: Assembly.build(seed.parts, seed.params), draft: false }
    },
  }
  globalThis.Designer = draft
  const load = (name) => {
    if (loaded.has(name)) return Promise.resolve()
    if (pending.has(name)) return pending.get(name)
    const task = new Promise((resolve, reject) => {
      const tag = document.createElement('script')
      // Fetch concurrently, but evaluate the classic scripts in dependency order.
      tag.async = false
      tag.src = FTModules[name]
      tag.onerror = () => {
        tag.remove()
        reject(Error(names[name] + ' could not load. Check your connection and try again.'))
      }
      tag.onload = () => {
        try {
          if (name === 'cad') {
            if (globalThis.Designer === draft) throw Error('CAD did not initialize.')
            if (seed) Designer.restore(seed)
            seed = null
          }
          if (name === 'layout' && !globalThis.LayoutDesk) throw Error('Layout did not initialize.')
          if (name === 'pcb' && !globalThis.ProjectBoards)
            throw Error('Electronics did not initialize.')
          if (name === 'models') BrowserDesk.initializeModels()
          loaded.add(name)
          resolve()
        } catch (e) {
          reject(e)
        }
      }
      document.head.append(tag)
    }).finally(() => pending.delete(name))
    pending.set(name, task)
    return task
  }
  const cad = ['cad'],
    pcb = ['pcb', 'cad'],
    layout = ['pcb', 'cad', 'layout'],
    models = ['pcb', 'cad', 'models']
  const actions = new Map()
  function bind(ids, names) {
    for (const id of ids.split(' ')) actions.set(id, names)
  }
  bind(
    'modelTab solidOpen fleetCad drEdit editActive fromFlight inspectCad stepIn fleetOpen browserCAD dtFree study featuresOpen sketch',
    cad
  )
  bind('pcOpen toBoard boardAssembly powerTab monitorTab treeTab editBoard', pcb)
  bind(
    'solidBOM solidBoard mlPower mlPcb mlSheet circuitTab layoutTab sheetOpen sheetPCB analogTab',
    layout
  )
  bind('mainBoard dtLink pcLink linkedInspect brRemote brLive', models)
  bind('studiesOpen', ['cad', 'solvers'])
  const routes = {
    '#cad': cad,
    '#fleet': cad,
    '#pcb': pcb,
    '#electrical': pcb,
    '#firmware': pcb,
    '#layout': layout,
    '#circuit': layout,
    '#wiring': layout,
  }
  function route() {
    const desk = new URL(location.href).searchParams.get('desk')
    if (desk === 'board') return models
    if (['layout', 'assembly', 'schematic'].includes(desk)) return layout
    if (desk === 'freecad') return cad
    return routes[location.hash] || []
  }
  const need = (list) => list.filter((name) => !loaded.has(name))
  const ensure = (list) => Promise.all(need(list).map(load))
  async function prepare(data) {
    const ws = data?.workspace
    const names = new Set()
    if (ws?.boards) names.add('pcb')
    if (ws?.design && !loaded.has('cad') && (ws.boards || !isExample(ws.design))) names.add('cad')
    if (ws?.multilayer || ws?.boards?.items?.some((item) => item.sheet))
      for (const k of layout) names.add(k)
    if (ws?.design?.parts?.some((part) => part.linkedPCB)) for (const k of models) names.add(k)
    await ensure([...names])
  }
  let selection = 0
  const report = (message, isError = false) => {
    let note = document.getElementById('module-status')
    if (!note) {
      note = document.createElement('output')
      note.id = 'module-status'
      note.setAttribute('role', 'status')
      document.body.append(note)
    }
    note.hidden = !message
    note.textContent = message
    if (isError)
      setTimeout(() => {
        if (note.textContent === message) note.hidden = true
      }, 6500)
  }
  function whenReady(list, perform) {
    const missing = need(list)
    const run = ++selection
    if (!missing.length) {
      report('')
      perform()
      return
    }
    report('Loading ' + names[missing.at(-1)] + '…')
    ensure(missing)
      .then(() => {
        if (run !== selection || DeviceProfile.locked) return
        report('')
        perform()
      })
      .catch((e) => {
        if (run === selection) report(e.message, true)
      })
  }
  // Delegate before document navigation so loaders also cover menu commands,
  // shortcuts and secondary toolbars that call the original button.
  window.addEventListener(
    'click',
    (event) => {
      const target = event.target.closest?.('button')
      if (!target) return
      const deps = actions.get(target.id)
      if (!deps || !need(deps).length) {
        if (target.closest('nav.suite') || deps) {
          selection++
          report('')
        }
        return
      }
      event.preventDefault()
      event.stopImmediatePropagation()
      whenReady(deps, () => target.click())
    },
    true
  )
  globalThis.StudioModules = {
    prepare,
    command: (id, fn) => whenReady(actions.get(id) || [], fn),
    boot: () => ensure(route()),
    navigate: (fn) => whenReady(route(), fn),
  }
})()
