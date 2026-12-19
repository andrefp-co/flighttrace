'use strict'
// Keep existing command IDs and keyboard bindings when grouping tools.
;(() => {
  const byId = (id) => document.getElementById(id)
  const icons = {
    treeTab: 'M3 5h7l2 3h9v12H3z M7 11v5h4m3-2h4v4h-4z',
    circuitTab: 'M3 6h4v12h10v-5M7 6h5m6 0h3v7h-4m-5-10h6v6h-6z M3 4v4',
    layoutTab: 'M3 4h18v16H3zM9 9h6v6H9zM3 7h3v5h3M15 12h3v5h3M12 4v5M12 15v5',
    monitorTab: 'M6 6h12v12H6zM9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4M18 9h4m-4 6h4M10 10h4v4h-4z',
    drawingTab: 'M4 2h12l4 4v16H4zM15 2v6h5M7 12h10M7 16h6M7 19h4',
    modelTab: 'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5M12 12v10',
    powerTab: 'M2 12h4l2-6 4 12 4-12 2 6h4',
    pcOpen: 'M3 3h18v18H3zM3 9h5l3 3v5m3-14v5h3m4 7h-5v6M6 16h1M17 8h1',
    mainBoard: 'm2 8 10-5 10 5-10 5L2 8Zm0 4 10 5 10-5M2 16l10 5 10-5',
    codeTab: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
    labTab: 'M3 4h18v14H3zM6 11h3V8h3v6h3v-3h3M9 21h6',
    flyTab: 'M12 2q2 0 2 7l8 5v2l-8-2-1 5 2 2v1l-3-1-3 1v-1l2-2-1-5-8 2v-2l8-5q0-7 2-7Z',
    partsIndex: 'M3 4h5v16H3zm5 0h5v16H8zm6 1 4-1 4 15-4 1z',
    toolMenu: 'M4 11h2v2H4zm7 0h2v2h-2zm7 0h2v2h-2z',
    sketch: 'M4 20l1-5L17 3l4 4L9 19l-5 1ZM14 6l4 4M4 4v6m-3-3h6',
    featuresOpen: 'M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4M9 17v4',
    stepIn: 'M12 2v13m-5-5 5 5 5-5M4 14v6h16v-6',
    studiesOpen: 'M3 4v16h18M6 15l5-6 4 4 6-9',
    moveCAD: 'M2 12h20M12 2v20M5 9l-3 3 3 3m14-6 3 3-3 3M9 5l3-3 3 3M9 19l3 3 3-3',
    orbitCAD: 'M12 6a8 8 0 1 1-7 4M12 6l-4-4M12 6l-4 4',
    assistant: 'M4 4h16v13H9l-5 4zM8 9h8m-8 4h5',
    versions: 'M2 6V4h7l3 3h10v13H2V6Zm0 4h20',
    open: 'M2 18V4h7l3 3h9v3M2 20l4-9h16l-4 9z',
    export: 'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
    demoRun: 'M5 5v14l14-7z',
  }
  const ns = 'http://www.w3.org/2000/svg'
  function icon(node, path) {
    const svg = document.createElementNS(ns, 'svg'),
      d = document.createElementNS(ns, 'path')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('class', 'frameIcon')
    d.setAttribute('d', path)
    svg.append(d)
    node.prepend(svg)
  }
  // Use vector controls consistently on platforms without the symbol glyphs.
  for (const [id, path] of [
    ['restart', 'M3 11a9 9 0 1 1 2.8 7.5 M3 4v7h7'],
    ['full', 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6'],
  ]) {
    byId(id).replaceChildren()
    icon(byId(id), path)
  }
  const header = document.querySelector('body>header'),
    project = document.querySelector('.project'),
    nav = header.querySelector('nav')
  nav.setAttribute('aria-label', 'Workspaces')
  byId('toolMenu').textContent = 'More'
  byId('export').textContent = 'Export'
  byId('open').textContent = 'Open'
  byId('open').title = 'Open project'
  byId('blank').textContent = 'New'
  byId('sketch').textContent = 'Sketch'
  byId('sketch').title = 'Sketch, extrude, revolve, taper, twist or offset'
  byId('assistant').title = 'Assistant (Ctrl K)'
  byId('help').title = 'Guide and shortcuts'
  const right = header.querySelector('.right')
  header.insertBefore(project, right)
  right.prepend(byId('versions'), byId('assistant'))
  project.append(byId('saved'))
  byId('units').before(byId('demoRun'))
  const sources = document.createElement('div')
  sources.id = 'boardSources'
  const heading = document.createElement('h3')
  heading.textContent = 'Board source'
  sources.append(heading, ...['brLive', 'blPick', 'blWatch', 'brRemote', 'blDemo'].map(byId))
  byId('blList').parentElement.prepend(sources)
  const title = document.createElement('strong')
  title.textContent = 'Board Link'
  byId('blTools').prepend(title)
  byId('blDetails').setAttribute('aria-label', 'Selected component pins')
  byId('versions').setAttribute('aria-label', 'Projects')
  byId('assistant').setAttribute('aria-label', 'Assistant')
  byId('open').setAttribute('aria-label', 'Open project')

  // Keep the native button's font metrics intact in compact layouts.
  for (const id of ['open', 'assistant', 'versions']) {
    const action = byId(id)
    const label = document.createElement('span')
    label.className = 'actionLabel'
    label.textContent = action.textContent
    action.replaceChildren(label)
  }
  for (const [id, path] of Object.entries(icons)) icon(byId(id), path)
  const rail = nav.querySelectorAll(':scope > button')
  for (const item of rail) item.title = item.textContent.trim()
  function group(id, label, ids) {
    const first = byId(ids[0]),
      button = document.createElement('button'),
      pop = document.createElement('div')
    pop.id = id
    pop.popover = 'auto'
    pop.className = 'actionList'
    button.textContent = label + ' ▾'
    button.type = 'button'
    button.setAttribute('popovertarget', id)
    first.before(button)
    document.body.append(pop)
    for (const key of ids) pop.append(byId(key))
    pop.addEventListener('beforetoggle', (e) => {
      if (e.newState !== 'open') return
      const r = button.getBoundingClientRect()
      pop.style.left = Math.max(6, Math.min(innerWidth - 210, r.left)) + 'px'
      pop.style.top = r.bottom + 5 + 'px'
    })
    pop.addEventListener('click', () => pop.hidePopover())
  }
  group('cadPresets', 'Templates', ['fleetOpen', 'factory', 'fromFlight'])
  group('cadExports', 'Export', ['sheet', 'wingDxf', 'stlOut', 'surface'])
  byId('factory').textContent = 'Touring aircraft'
  byId('fleetOpen').textContent = 'Vehicle library'
  byId('fromFlight').textContent = 'Copy active flight'
  byId('ribbon').prepend(
    byId('blank'),
    byId('stepIn'),
    document.querySelector('[popovertarget="cadPresets"]'),
    document.createElement('i')
  )
  byId('ribbon').insertBefore(document.querySelector('[popovertarget="cadExports"]'), byId('send'))
  byId('sketch').after(byId('revolve'), byId('featuresOpen'), byId('planeToggle'))
  byId('ribbon').insertBefore(byId('studiesOpen'), byId('liveConnect'))
  byId('toolPanel').addEventListener('beforetoggle', (e) => {
    if (e.newState === 'open' && matchMedia('(min-width:1001px)').matches) {
      const r = byId('toolMenu').getBoundingClientRect()
      byId('toolPanel').style.left = '78px'
      byId('toolPanel').style.top = Math.max(6, Math.min(r.top, innerHeight - 335)) + 'px'
    }
  })
})()
