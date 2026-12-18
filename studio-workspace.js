'use strict'

// The document editors own their own focus and close handlers. Reuse their
// command buttons so every path runs the same saving and routing logic.
;(() => {
  // Preview geometry only joins an assembly after an explicit link action.
  function nextCheck(report, editorOpen) {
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
    <div class="ftFlowList"></div>
    <div class="ftFlowFoot">
      <output id="ftPersistence" aria-live="polite"></output>
      <button type="button" id="ftBackup" hidden>Export JSON</button>
      <a href="hub.html#home">Workspace</a>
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

  function showWorkflow(rail) {
    const command = (id) => rail.querySelector('[data-doc="' + id + '"]') || get(id)
    const board = LayoutDesk.save()
    const report = LayoutDesk.diagnostics()
    const pending = report ? Math.max(0, report.unassigned - report.intentional) : 0
    const parts = Designer.save()?.parts || []
    const lines = get('firmware')
      .value.split('\n')
      .filter((s) => s.trim()).length
    const suggestion = nextCheck(report, get('mlDesk').open)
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
        'Components and materials',
        'Choose a device and check its package and process limits.',
        [
          ['Libraries', 'partsIndex'],
          ['Explore', 'hub.html#explore'],
          ['Process lab', 'hub.html#process'],
        ],
      ],
      [
        'Schematic and PCB',
        board
          ? board.parts.length +
            ' parts · ' +
            board.layers +
            ' layers · ' +
            pending +
            ' pins to review'
          : 'Connect components, assign pins and route the board.',
        [
          ['Schematic', 'circuitTab'],
          ['PCB layout', 'layoutTab'],
          ['Power', 'powerTab'],
        ],
      ],
      [
        'Firmware and calculations',
        lines + ' lines in the power monitor. Test its response to bus changes.',
        [
          ['Firmware', 'monitorTab'],
          ['Worksheet', 'codeTab'],
        ],
      ],
      [
        'Mechanical assembly',
        parts.length + ' assembly parts. Check the board fit and dimensions.',
        [
          ['CAD', 'modelTab'],
          ['Board link', 'mainBoard'],
          ['Drawing', 'drawingTab'],
        ],
      ],
      [
        'Simulation',
        rows.length > 1
          ? rows.length.toLocaleString() + ' flight samples. Compare the traces with measurements.'
          : 'Run a circuit transient or record a flight.',
        [
          ['Bench', 'labTab'],
          ['Flight', 'flyTab'],
          ['World', 'worldOpen'],
          ['Flight deck', 'deck.html'],
        ],
      ],
      [
        'Design review',
        report
          ? report.warnings +
            ' board warnings · ' +
            report.air +
            ' unrouted connections. Review before release.'
          : 'Check design changes and compare alternatives before release.',
        [
          ['Checks', 'hub.html#review'],
          ['Move coach', 'moveAssistant'],
          ['Assistant', 'assistant'],
        ],
      ],
      [
        'Manufacturing',
        'Review the project details and prepare a quote request.',
        [['Request quote', 'hub.html#fabricate']],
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
    workflow.showModal()
    const current = list.querySelector('.ftCurrent')
    list.scrollTop =
      current && current.offsetTop + current.offsetHeight > list.clientHeight
        ? current.offsetTop - 48
        : 0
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
