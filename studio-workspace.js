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
      <div><small>Project workflow</small><h2 id="ftProjectTitle"></h2></div>
      <button type="button" id="ftReturn" aria-label="Close workflow" autofocus>×</button>
    </div>
    <div class="ftPrompt"><p id="ftNext"></p><button type="button" id="ftContinue"></button></div>
    <div class="ftSearch"><input id="ftFind" type="search" aria-label="Find a tool" autocomplete="off" placeholder="Find a tool or task" /><output id="ftCount" role="status"></output></div>
    <div class="ftFlowList"></div>
    <div class="ftFlowFoot">
      <output id="ftPersistence" aria-live="polite"></output>
      <button type="button" id="ftBackup" hidden>Export JSON</button>
      <a href="hub.html#home">Project overview</a>
      <a href="learn.html">Courses</a>
    </div>`
  document.body.append(workflow)
  const list = workflow.querySelector('.ftFlowList')
  get('ftReturn').onclick = () => workflow.close()
  workflow.addEventListener('keydown', (e) => e.stopPropagation())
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
  function filterCommands() {
    const text = query.value.toLowerCase().trim()
    let n = 0
    for (const section of list.children) {
      const all = !text || section.querySelector('h3').textContent.toLowerCase().includes(text)
      let show = false
      for (const action of section.querySelector('.ftActions').children) {
        action.hidden = !all && !action.textContent.toLowerCase().includes(text)
        if (!action.hidden) {
          show = true
          n++
        }
      }
      section.hidden = !show
    }
    list.scrollTop = 0
    get('ftCount').textContent = !text
      ? ''
      : !n
        ? 'No matches'
        : n === 1
          ? '1 match'
          : n + ' matches'
  }
  query.oninput = filterCommands
  query.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown') return
    e.preventDefault()
    const first = list.querySelector('.ftActions > :not([hidden])')
    if (e.key === 'Enter') first?.click()
    else first?.focus()
  }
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
    const suggestion = nextCheck(report, get('mlDesk').open, active?.dataset.doc || active?.id)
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
        parts.length +
          ' assembly parts · ' +
          lines +
          ' monitor lines · ' +
          rows.length.toLocaleString() +
          ' samples',
        [
          ['Explorer', 'treeTab'],
          ['Revisions', 'hub.html#projects'],
          ['Explore', 'hub.html#explore'],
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
          ['Schematic', 'circuitTab'],
          ['PCB layout', 'layoutTab'],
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
        [['Request a quote', 'hub.html#fabricate']],
      ],
    ]
    checkpoint()
    get('ftProjectTitle').textContent = get('projectName').value.trim() || 'Untitled project'
    list.replaceChildren()
    for (const [i, [title, detail, actions]] of stages.entries()) {
      const row = document.createElement('section')
      row.innerHTML = '<small></small><div><h3></h3><p></p></div><div class="ftActions"></div>'
      row.querySelector('small').textContent = String(i + 1).padStart(2, '0')
      row.querySelector('h3').textContent = title
      row.querySelector('p').textContent = detail
      for (const [label, id] of actions) {
        const link = id.includes('.html')
        const action = document.createElement(link ? 'a' : 'button')
        action.textContent = label
        if (link) action.href = id
        else {
          action.type = 'button'
          if (command(id)?.getAttribute('aria-pressed') === 'true') {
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
    filterCommands()
    workflow.showModal()
    if (matchMedia('(pointer:fine)').matches) query.focus()
    const current = list.querySelector('.ftCurrent')
    list.scrollTop =
      current && current.offsetTop + current.offsetHeight > list.clientHeight
        ? current.offsetTop - 48
        : 0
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
  document.body.classList.add('ftStudio')
  for (const rail of [primary, ...document.querySelectorAll('nav.docRail')]) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'ftSteps'
    if (rail === primary) button.id = 'ftSteps'
    button.innerHTML =
      '<svg class="frameIcon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h5v5H4zM15 15h5v5h-5zM9 6.5h7a3 3 0 0 1 0 6H8a2.5 2.5 0 0 0 0 5h7"/></svg>Workflow'
    button.setAttribute('aria-haspopup', 'dialog')
    button.setAttribute('aria-controls', 'ftWorkflow')
    button.onclick = () => showWorkflow(rail)
    rail.prepend(button)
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
          item.setAttribute('aria-label', labels[id])
        }
        rail.insertBefore(item, tail)
      }
    }
    // Scroll only the document strip. scrollIntoView also moves the entire
    // studio on phones when switching from a canvas further down the page.
    function reveal() {
      if (!rail.clientWidth || rail.scrollWidth <= rail.clientWidth) return
      const current = rail.querySelector('[aria-pressed="true"]')
      if (!current) return
      const r = rail.getBoundingClientRect(),
        c = current.getBoundingClientRect()
      if (c.left < r.left + button.offsetWidth || c.right > r.right) {
        const previous = current.previousElementSibling
        const leading =
          previous &&
          previous !== button &&
          previous.offsetWidth + c.width + button.offsetWidth < rail.clientWidth
            ? previous.offsetWidth
            : 0
        rail.scrollLeft += c.left - r.left - button.offsetWidth - leading
      }
    }
    const observer = new MutationObserver(reveal)
    rail.addEventListener('focusin', (e) => {
      if (e.target !== button && rail.scrollWidth > rail.clientWidth) {
        const delta = e.target.getBoundingClientRect().left - button.getBoundingClientRect().right
        if (delta < 0) rail.scrollLeft += delta
      }
    })
    observer.observe(rail, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] })
    new ResizeObserver(reveal).observe(rail)
  }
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
