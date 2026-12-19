'use strict'

// The document editors own their own focus and close handlers. Reuse their
// command buttons so every path runs the same saving and routing logic.
;(() => {
  // Preview geometry only joins an assembly after an explicit link action.
  function nextCheck(report, editorOpen, documentId) {
    // Offer a relevant next check on the current document. A missing PCB is
    // expected when working on a mechanical design or an independent run.
    if (!report && !editorOpen) {
      const actions = {
        modelTab: [
          'Check the assembly dimensions and parts list before simulation.',
          'View drawing',
          'drawingTab',
        ],
        drawingTab: [
          'Select a part in the assembly to edit its geometry.',
          'Edit assembly',
          'modelTab',
        ],
        labTab: [
          'Compare your bench design against a proposed change.',
          'Design review',
          'openReview',
        ],
        powerTab: [
          'Check how the monitor responds when voltage or current crosses a limit.',
          'Inspect firmware',
          'monitorTab',
        ],
        monitorTab: [
          'Inspect the supply limits and the loads used by this monitor.',
          'Power system',
          'powerTab',
        ],
        flyTab: [
          'Compare this run with a measurement or a reference trace.',
          'Compare run',
          'validateRun',
        ],
        codeTab: [
          'Inspect the recorded channels used in this worksheet.',
          'Flight replay',
          'flyTab',
        ],
        pcOpen: [
          'Compare the prototype against its component list and package data.',
          'Libraries',
          'partsIndex',
        ],
      }
      if (actions[documentId]) return actions[documentId]
    }
    if (!report && editorOpen)
      return [
        'This preview is outside your project. Link the displayed board to include it in the assembly.',
        'Link PCB to CAD',
        'mlCad',
      ]
    if (!report)
      return [
        'No multilayer PCB is attached. Start a board or edit the controller example.',
        'Open schematic',
        'circuitTab',
      ]
    if (report.warnings)
      return [
        'Review the board checks before routing or fabrication.',
        'Show warnings',
        'layoutTab',
        'mlCheckTab',
      ]
    if (report.unassigned > report.intentional)
      return [
        'Assign open pins or mark unused pins as intentional.',
        'Inspect pins',
        'layoutTab',
        'mlPinsTab',
      ]
    if (report.air)
      return [
        'Finish routing the outstanding board connections.',
        'Show connections',
        'layoutTab',
        'mlNetTab',
      ]
    return [
      'Inspect assembly fit and check the power budget before release.',
      'Power system',
      'powerTab',
    ]
  }
  if (typeof document === 'undefined') {
    module.exports = { nextCheck }
    return
  }
  const get = (id) => document.getElementById(id)
  const primary = document.querySelector('header nav.suite')
  const groups = [
    ['Project', 'treeTab', 'partsIndex'],
    ['Electronics', 'circuitTab', 'layoutTab', 'powerTab', 'pcOpen', 'mainBoard'],
    ['Software', 'monitorTab', 'codeTab'],
    ['Mechanical', 'modelTab', 'drawingTab'],
    ['Simulation', 'labTab', 'flyTab'],
  ]
  const labels = {
    treeTab: 'Explorer',
    partsIndex: 'Libraries',
    circuitTab: 'Schematic',
    drawingTab: 'Drawing',
    layoutTab: 'PCB layout',
    pcOpen: 'Prototype PCB',
    monitorTab: 'Firmware',
    mainBoard: 'Board link',
    codeTab: 'Worksheet',
    modelTab: 'CAD assembly',
    powerTab: 'Power system',
    flyTab: 'Flight',
    labTab: 'Circuit bench',
  }
  const workflow = document.createElement('dialog')
  workflow.id = 'ftWorkflow'
  workflow.setAttribute('aria-labelledby', 'ftProjectTitle')
  workflow.innerHTML = `
    <div class="ftFlowHead">
      <div><small id="ftContext">Project tools</small><h2 id="ftProjectTitle"></h2></div>
      <button type="button" id="ftReturn" aria-label="Close workflow" autofocus>×</button>
    </div>
    <div class="ftPrompt"><p id="ftNext"></p><button type="button" id="ftContinue"></button></div>
    <div class="ftSearch"><input id="ftFind" type="search" aria-label="Find a tool" autocomplete="off" enterkeyhint="go" placeholder="Find a tool or task" aria-controls="ftResults" /><output id="ftCount" role="status"></output></div>
    <div class="ftStages" role="group" aria-label="Filter by stage"></div>
    <div id="ftResults" class="ftFlowList"></div>
    <div id="ftEmpty" hidden><strong>No tools found</strong><p>Try a task like “sketch”, “route” or “test flight”.</p><button type="button">Show all tools</button></div>
    <div class="ftFlowFoot">
      <output id="ftPersistence" aria-live="polite"></output>
      <button type="button" id="ftBackup" hidden>Export JSON</button>
      <a href="hub.html#home">Project overview</a>
      <a href="learn.html">Courses</a>
    </div>`
  document.body.append(workflow)
  const list = workflow.querySelector('.ftFlowList')
  get('ftReturn').onclick = () => workflow.close()
  workflow.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Escape' && !e.isComposing) {
      e.preventDefault()
      workflow.close()
    }
  })
  workflow.addEventListener('click', (e) => {
    if (e.target !== workflow) return
    const bounds = workflow.getBoundingClientRect()
    if (
      e.clientX < bounds.left ||
      e.clientX > bounds.right ||
      e.clientY < bounds.top ||
      e.clientY > bounds.bottom
    )
      workflow.close()
  })
  function checkpoint() {
    const ok = window.flushWorkspace()
    get('ftPersistence').textContent = get('saved').textContent
    get('ftBackup').hidden = ok
    return ok
  }
  // Never silently move away from edits that failed to persist.
  workflow.addEventListener('click', (e) => {
    if (e.target.closest('a') && !checkpoint()) {
      e.preventDefault()
      get('ftPersistence').textContent = 'Export a copy before leaving this tab.'
      get('ftBackup').focus()
    }
  })
  get('ftBackup').onclick = () => get('export').click()

  const query = get('ftFind')
  // The finder indexes the work an editor can do as well as its display name.
  // No project data is sent to a search service.
  const tasks = {
    treeTab: 'project tree documents',
    'hub.html#projects': 'save restore versions history',
    partsIndex: 'component parts library datasheet',
    modelTab: 'mechanical 3d model sketch extrude revolve assembly step',
    drawingTab: 'dimensions print drawing parts list',
    circuitTab: 'electronics schematic wiring symbols pins',
    layoutTab: 'electronics route routing multilayer copper gerber board',
    mainBoard: 'link board pcb cad',
    powerTab: 'electrical battery power bus voltage load',
    monitorTab: 'controller monitor code',
    codeTab: 'math calculations code',
    labTab: 'electrical spice simulation',
    flyTab: 'test flight simulation replay run',
    worldOpen: 'terrain environment simulator',
    'validate.html': 'simulation compare measured validation',
    'telemetry.html#current':
      'signals review channels group chat team notes thresholds graphs csv current recording',
    'diagnosis.html': 'fault isolation csia sensor trust nasa battery wiring replay',
    'analyzer.html': 'flight logs csv ulog events px4 dataflash ardupilot',
    fleetOpen: 'airplane drone vehicle library quadcopter uav models aircraft',
    pcOpen: 'prototype board',
    fcOpen: 'flight computer console',
    'hub.html#review': 'design review limits',
    'hub.html#fabricate': 'fabrication board order price quote build',
  }
  const empty = get('ftEmpty')
  const stageBar = workflow.querySelector('.ftStages')
  let stage = ''
  function chooseStage(name = '') {
    stage = name
    for (const button of stageBar.children)
      button.setAttribute('aria-pressed', String(button.dataset.name === stage))
    filterCommands()
  }
  empty.querySelector('button').onclick = () => {
    query.value = ''
    chooseStage()
    query.focus()
  }
  function filterCommands() {
    const text = query.value.toLowerCase().trim()
    const terms = text.split(/\s+/)
    let n = 0
    for (const section of list.children) {
      let show = false
      for (const action of section.querySelector('.ftActions').children) {
        action.hidden =
          (stage !== '' && stage !== section.dataset.stage) ||
          !terms.every((term) => action.dataset.search.includes(term))
        if (!action.hidden) {
          show = true
          n++
        }
      }
      section.hidden = !show
    }
    empty.hidden = n !== 0
    list.hidden = !n
    list.scrollTop = 0
    get('ftCount').textContent = !text
      ? ''
      : !n
        ? 'No matches'
        : n === 1
          ? '1 match'
          : n + ' matches'
  }
  // A new search always reaches tools in other disciplines.
  query.oninput = () => chooseStage()
  const results = () => Array.from(list.querySelectorAll('.ftActions > :not([hidden])'))
  query.onkeydown = (e) => {
    if (e.isComposing || !['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
    e.preventDefault()
    const visible = results()
    if (e.key === 'Enter') {
      if (!query.value.trim()) return
      const exact = visible.find(
        (a) => a.textContent.toLowerCase() === query.value.trim().toLowerCase()
      )
      ;(exact || visible[0])?.click()
    } else (e.key === 'ArrowDown' ? visible[0] : visible.at(-1))?.focus()
  }
  list.addEventListener('keydown', (e) => {
    if (
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      !['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)
    )
      return
    e.preventDefault()
    const visible = results()
    const next = visible.indexOf(e.target) + (['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : -1)
    ;(visible[next] || query).focus()
  })
  function showWorkflow(rail) {
    const command = (id) => rail.querySelector('[data-doc="' + id + '"]') || get(id)
    const board = globalThis.LayoutDesk?.save()
    const report = globalThis.LayoutDesk?.diagnostics()
    const pending = report ? Math.max(0, report.unassigned - report.intentional) : 0
    const parts = Designer.save()?.parts || []
    const lines = get('firmware')
      .value.split('\n')
      .filter((s) => s.trim()).length
    const active = rail.querySelector('[aria-pressed="true"]')
    const currentId = active?.dataset.doc || active?.id
    const suggestion = nextCheck(report, get('mlDesk').open, currentId)
    const currentLabel = labels[currentId] || active?.textContent.trim()
    get('ftContext').textContent = currentLabel ? 'Studio / ' + currentLabel : 'Studio tools'
    get('ftNext').textContent = suggestion[0]
    get('ftContinue').textContent = suggestion[1]
    get('ftContinue').onclick = () => {
      workflow.close()
      command(suggestion[2]).click()
      if (suggestion[3]) {
        const panel = get(suggestion[3])
        if (panel.getAttribute('aria-expanded') !== 'true') panel.click()
      }
    }
    const stages = [
      [
        'Project',
        (parts.length ? parts.length + ' assembly parts · ' : '') +
          lines +
          ' monitor lines · ' +
          rows.length.toLocaleString() +
          ' samples',
        [
          ['Explorer', 'treeTab'],
          ['Revisions', 'hub.html#projects'],
          ['Explore projects', 'hub.html#explore'],
          ['Libraries', 'partsIndex'],
        ],
      ],
      [
        'Design',
        board
          ? board.parts.length +
            ' PCB parts · ' +
            board.layers +
            ' layers · ' +
            pending +
            ' pins to review'
          : 'Edit the assembly, its electrical connections and controller.',
        [
          ['CAD assembly', 'modelTab'],
          ['Drawing', 'drawingTab'],
          ['Vehicle library', 'fleetOpen'],
          ['Schematic', 'circuitTab'],
          ['PCB layout', 'layoutTab'],
          ['Prototype PCB', 'pcOpen'],
          ['Board link', 'mainBoard'],
          ['Power system', 'powerTab'],
          ['Firmware', 'monitorTab'],
          ['Worksheet', 'codeTab'],
        ],
      ],
      [
        'Simulate',
        'Test a circuit, calculate heating duty or replay a flight.',
        [
          ['Circuit bench', 'labTab'],
          ['Process lab', 'hub.html#process'],
          ['Flight', 'flyTab'],
          ['World', 'worldOpen'],
          ['Flight computer', 'fcOpen'],
          ['Flight deck', 'deck.html'],
        ],
      ],
      [
        'Verify',
        report
          ? report.warnings +
            ' board warnings · ' +
            report.air +
            ' unrouted connections. Review before release.'
          : 'Check limits and compare predictions with measurements.',
        [
          ['Telemetry review', 'telemetry.html#current'],
          ['Fault isolation', 'diagnosis.html'],
          ['Engineering checks', 'hub.html#review'],
          ['Measurements', 'validate.html'],
          ['Log analysis', 'analyzer.html'],
          ['Move coach', 'moveAssistant'],
          ['Assistant', 'assistant'],
        ],
      ],
      [
        'Manufacture',
        'Check the saved revision and prepare a PCB quote request.',
        [['Before ordering', 'hub.html#fabricate']],
      ],
    ]
    checkpoint()
    get('ftProjectTitle').textContent = get('projectName').value.trim() || 'Untitled project'
    list.replaceChildren()
    stageBar.replaceChildren()
    for (const [title] of [[''], ...stages]) {
      const tab = document.createElement('button')
      tab.type = 'button'
      tab.textContent = title === 'Manufacture' ? 'Build' : title || 'All'
      tab.dataset.name = title
      tab.setAttribute('aria-controls', 'ftResults')
      tab.onclick = () => {
        query.value = ''
        chooseStage(title)
      }
      stageBar.append(tab)
    }
    for (const [i, [title, detail, actions]] of stages.entries()) {
      const row = document.createElement('section')
      row.innerHTML = '<small></small><div><h3></h3><p></p></div><div class="ftActions"></div>'
      row.dataset.stage = title
      row.querySelector('small').textContent = String(i + 1).padStart(2, '0')
      row.querySelector('h3').textContent = title
      row.querySelector('p').textContent = detail
      for (const [label, id] of actions) {
        const link = id.includes('.html')
        const action = document.createElement(link ? 'a' : 'button')
        action.textContent = label
        action.dataset.search = [title, label, tasks[id]].join(' ').toLowerCase()
        const icon = get(id)?.querySelector('.frameIcon')
        if (icon) action.prepend(icon.cloneNode(true))
        if (link) action.href = id
        else {
          action.type = 'button'
          if (id === currentId) {
            action.setAttribute('aria-current', 'step')
            row.className = 'ftCurrent'
          }
          action.onclick = () => {
            workflow.close()
            command(id).click()
          }
        }
        row.lastChild.append(action)
      }
      list.append(row)
    }
    query.value = ''
    chooseStage()
    workflow.showModal()
    if (matchMedia('(pointer:fine)').matches) query.focus()
    list.scrollTop = 0
    workflow.scrollTop = 0
  }

  // The project menu and the workflow drawer follow the same save policy.
  function leave(destination) {
    if (checkpoint()) location.assign(destination)
    else {
      showWorkflow(primary)
      get('ftPersistence').textContent = 'Export a copy before leaving this tab.'
      get('ftBackup').focus()
    }
  }
  for (const a of document.querySelectorAll('header .logo, #toolPanel a')) {
    a.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      leave(a.href)
    })
  }
  get('telemetryRun').onclick = () => {
    setRunning(false)
    leave('telemetry.html#current')
  }
  document.body.classList.add('ftStudio')
  // The board dialogs own focus, so each needs its own navigation switch.
  // Save only a display preference, never project or account information.
  const rails = [primary, ...document.querySelectorAll('nav.docRail')]
  const railPreference = 'swort.studio.showLabels.v1'
  const switches = []
  function setLabels(show) {
    document.body.classList.toggle('ftLabels', show)
    for (const toggle of switches) {
      toggle.setAttribute('aria-expanded', String(show))
      toggle.title = show ? 'Hide workspace labels' : 'Show workspace labels'
      toggle.setAttribute('aria-label', toggle.title)
    }
  }
  for (const rail of rails) {
    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = 'ftToggle'
    toggle.innerHTML =
      '<svg class="frameIcon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="4" width="19" height="16" rx="2"/><path d="M9 4v16"/><path class="ftChevron" d="m14 9 3 3-3 3"/></svg><span>Workspaces</span>'
    toggle.onclick = () => {
      const show = !document.body.classList.contains('ftLabels')
      setLabels(show)
      try {
        localStorage.setItem(railPreference, show ? '1' : '0')
      } catch {
        // Navigation still works when browser storage is unavailable.
      }
    }
    switches.push(toggle)
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'ftSteps'
    if (rail === primary) button.id = 'ftSteps'
    button.title = 'Find tools and view project workflow (/)'
    button.setAttribute('aria-keyshortcuts', '/')
    button.setAttribute('aria-label', button.title)
    button.innerHTML =
      '<svg class="frameIcon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.75"/><path d="m15 15 6 6"/></svg><span>Tools</span>'
    button.setAttribute('aria-haspopup', 'dialog')
    button.setAttribute('aria-controls', 'ftWorkflow')
    button.onclick = () => showWorkflow(rail)
    rail.prepend(toggle, button)
    if (rail === primary) {
      const more = get('toolMenu')
      const label = document.createElement('span')
      label.textContent = 'More'
      more.replaceChildren(more.querySelector('svg'), label)
      more.setAttribute('aria-label', 'More')
    }
    const tail = rail === primary ? get('toolMenu') : null
    for (const [name, ...ids] of groups) {
      const heading = document.createElement('span')
      heading.className = 'ftGroup'
      heading.textContent = name
      rail.insertBefore(heading, tail)
      for (const id of ids) {
        const item = rail === primary ? get(id) : rail.querySelector('[data-doc="' + id + '"]')
        if (!item) continue
        if (labels[id]) {
          item.title = labels[id]
          item.dataset.label = labels[id]
          // Keep compact labels in sync with the full desktop names.
          const short = {
            layoutTab: 'PCB layout',
            powerTab: 'Power',
            codeTab: 'Worksheet',
            mainBoard: 'Board link',
          }[id]
          if (short && item.lastChild.nodeType === Node.TEXT_NODE)
            item.lastChild.textContent = short
          for (const child of [...item.childNodes]) {
            if (child.nodeType !== Node.TEXT_NODE || !child.textContent.trim()) continue
            const compact = document.createElement('span')
            compact.className = 'railShort'
            child.replaceWith(compact)
            compact.append(child)
          }
          item.setAttribute('aria-label', labels[id])
        }
        rail.insertBefore(item, tail)
      }
    }
    // Scroll just the rail, never the surrounding CAD canvas. Keep complete
    // tabs in view after a rotation, including the sticky tool finder.
    const compact = matchMedia('(max-width: 1000px)')
    function reveal(current = rail.querySelector(':scope > [aria-pressed="true"]')) {
      if (!current || !rail.clientWidth) return
      const r = rail.getBoundingClientRect()
      const c = current.getBoundingClientRect()
      if (compact.matches) {
        const start = r.left + button.offsetWidth
        if (current !== button && (c.left < start - 1 || c.right > r.right + 1)) {
          const before = Math.floor((rail.clientWidth - button.offsetWidth) / (2 * c.width))
          rail.scrollLeft += c.left - start - before * c.width
        }
      } else if (c.top < r.top || c.bottom > r.bottom) {
        rail.scrollTop += c.top - r.top - (r.height - c.height) / 2
      }
    }
    workflow.addEventListener('close', () => {
      if (document.activeElement === button) reveal()
    })
    rail.addEventListener('focusin', (e) => {
      if (e.target.parentElement === rail) reveal(e.target)
    })
    rail.addEventListener('keydown', (e) => {
      if (e.target.parentElement !== rail || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)
        return
      const items = [...rail.querySelectorAll(':scope > button:enabled')].filter(
        (item) => item.offsetWidth
      )
      const at = items.indexOf(e.target)
      const move = {
        Home: items[0],
        End: items.at(-1),
        ArrowLeft: items[at - 1],
        ArrowRight: items[at + 1],
        ArrowUp: items[at - 1],
        ArrowDown: items[at + 1],
      }
      if (!Object.hasOwn(move, e.key)) return
      e.preventDefault()
      e.stopPropagation()
      move[e.key]?.focus({ preventScroll: true })
    })
    const observer = new MutationObserver(() => reveal())
    observer.observe(rail, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] })
    new ResizeObserver(() => {
      if (!rail.clientWidth) return
      if (compact.matches) {
        const count = Math.max(1, Math.floor((rail.clientWidth - button.offsetWidth) / 76))
        rail.style.setProperty('--ft-count', count)
      }
      reveal()
    }).observe(rail)
  }
  let showLabels = false
  try {
    showLabels = localStorage.getItem(railPreference) === '1'
  } catch {}
  setLabels(showLabels)
})()

// Move the original controls, including live values and event handlers, rather
// than maintaining a second set of commands for small screens.
;(() => {
  if (typeof document === 'undefined') return
  const narrow = matchMedia('(max-width: 950px)')
  const byId = (name) => document.getElementById(name)
  function compactTools(id, title, anchor, groups, extra) {
    const menu = document.createElement('div')
    menu.id = id + 'Tools'
    menu.className = 'ftOverflow'
    menu.popover = 'auto'
    menu.setAttribute('role', 'group')
    menu.setAttribute('aria-label', title)
    const button = document.createElement('button')
    button.id = id + 'More'
    button.type = 'button'
    button.textContent = 'More ▾'
    button.setAttribute('aria-label', 'More ' + title)
    button.setAttribute('popovertarget', menu.id)
    button.setAttribute('aria-controls', menu.id)
    button.setAttribute('aria-expanded', 'false')
    menu.addEventListener('beforetoggle', (event) => {
      const open = event.newState === 'open'
      button.setAttribute('aria-expanded', String(open))
      if (!open) return
      const top = Math.max(4, button.getBoundingClientRect().bottom + 4)
      menu.style.top = top + 'px'
      menu.style.maxHeight = 'calc(100dvh - ' + (top + 8) + 'px)'
    })
    menu.addEventListener('click', (e) => {
      if (e.target.closest('button') && menu.matches(':popover-open')) menu.hidePopover()
    })
    const slots = new Map()
    function move(target, node) {
      const marker = document.createComment('desktop')
      node.before(marker)
      slots.set(node, marker)
      target.append(node)
    }
    function resize() {
      if (!narrow.matches) {
        if (menu.matches(':popover-open')) menu.hidePopover()
        for (const [node, marker] of slots) marker.replaceWith(node)
        slots.clear()
        menu.replaceChildren()
        menu.remove()
        button.remove()
        return
      }
      anchor.append(button, menu)
      for (const [heading, ...commands] of groups) {
        const section = document.createElement('section')
        const label = document.createElement('strong')
        label.textContent = heading
        section.append(label)
        for (const command of commands)
          move(section, typeof command === 'string' ? byId(command) : command)
        menu.append(section)
      }
      extra?.(move)
    }
    narrow.addEventListener('change', resize)
    resize()
  }
  compactTools(
    'cad',
    'CAD tools',
    byId('ribbon'),
    [
      ['View', 'camera'],
      [
        'Edit',
        'undoCAD',
        'redoCAD',
        'moveCAD',
        'orbitCAD',
        'axis',
        'snap',
        'planeToggle',
        'featuresOpen',
      ],
      [
        'Assembly',
        'blank',
        'stepIn',
        'fleetOpen',
        'factory',
        'fromFlight',
        'studiesOpen',
        'liveConnect',
      ],
      ['Export', 'sheet', 'wingDxf', 'stlOut', 'surface'],
    ],
    (move) => {
      move(byId('designer'), byId('cadMessage'))
      byId('ribbon').after(byId('cadMessage'))
    }
  )
  const desk = byId('mlDesk')
  const commands = desk.querySelector('.mlCommands')
  for (const [id, short] of [
    ['mlPlanner', 'Plan'],
    ['mlExport', 'ZIP'],
  ]) {
    const button = byId(id)
    const full = button.textContent
    button.title = full
    button.setAttribute('aria-label', full)
    const label = () => {
      button.textContent = narrow.matches ? short : full
    }
    narrow.addEventListener('change', label)
    label()
  }
  compactTools('ml', 'electronics tools', desk.querySelector('.mlTools'), [
    [
      'Documents',
      'solidBoard',
      'solidBOM',
      'mlNetlist',
      'mlDelta',
      'mlAnalog',
      'mlUnlink',
      'moveBoard',
      'mlBuy',
    ],
    [
      'Edit',
      'mlArrange',
      ...commands.querySelectorAll('[data-mode]:not([data-mode="select"],[data-mode="route"])'),
      'mlRotate',
      'mlRemove',
    ],
    ['Routing', ...commands.querySelectorAll('label')],
  ])
  compactTools('world', 'World tools', document.querySelector('#worldLab .worldTop'), [
    ['Flight', 'worldReset', 'wCinema', 'worldLogs'],
    ['Export', 'worldCsv', 'worldShot'],
  ])
})()
