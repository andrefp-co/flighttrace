'use strict'
// Pointer menus, keyboard shortcuts and button hints shared by every workspace.
const ContextMenu = (() => {
  const el = document.createElement('div')
  el.className = 'menu'
  el.setAttribute('role', 'menu')
  el.hidden = true
  document.body.append(el)
  let closedAt = 0,
    owner = null
  function close() {
    if (!el.hidden) closedAt = performance.now()
    el.hidden = true
    owner?.setAttribute('aria-expanded', 'false')
    owner = null
  }
  // items: { label, key, run, disabled }, or a falsy value for a separator.
  function show(x, y, items, anchor = null) {
    owner?.setAttribute('aria-expanded', 'false')
    owner = anchor
    el.replaceChildren()
    let rule = false
    for (const item of items) {
      if (item === false) continue
      if (!item) {
        rule = el.children.length > 0
        continue
      }
      if (rule) add(el, 'hr')
      rule = false
      const b = add(el, 'button', item.label)
      b.setAttribute('role', 'menuitem')
      b.disabled = !!item.disabled
      if (item.key) add(b, 'kbd', item.key)
      b.onclick = () => {
        close()
        item.run()
      }
    }
    if (!el.children.length) return
    el.hidden = false
    owner?.setAttribute('aria-expanded', 'true')
    el.scrollTop = 0
    el.style.left = Math.max(4, Math.min(x, innerWidth - el.offsetWidth - 6)) + 'px'
    el.style.top = Math.max(4, Math.min(y, innerHeight - el.offsetHeight - 6)) + 'px'
    el.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })
  }
  addEventListener('pointerdown', (e) => el.hidden || el.contains(e.target) || close(), true)
  addEventListener('blur', close)
  addEventListener('resize', close)
  addEventListener(
    'wheel',
    (e) => {
      if (!el.contains(e.target)) close()
    },
    { passive: true }
  )
  el.onkeydown = (e) => {
    const list = [...el.querySelectorAll('button:not(:disabled)')],
      i = list.indexOf(document.activeElement)
    if (e.key === 'Escape') {
      const anchor = owner
      close()
      anchor?.focus()
    } else if (owner && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const next =
        e.key === 'ArrowLeft'
          ? owner.previousElementSibling || owner.parentElement.lastElementChild
          : owner.nextElementSibling || owner.parentElement.firstElementChild
      next.click()
    } else if (e.key === 'Tab') {
      close()
      return
    } else if (e.key === 'ArrowDown') list[(i + 1) % list.length].focus()
    else if (e.key === 'ArrowUp') list[(i - 1 + list.length) % list.length].focus()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  el.oncontextmenu = (e) => e.preventDefault()
  return { show, close, open: () => !el.hidden, closedAgo: () => performance.now() - closedAt }
})()
;(() => {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform),
    mod = mac ? '⌘' : 'Ctrl'
  const desks = [
    ['modelTab', 'CAD'],
    ['flyTab', 'Flight'],
    ['powerTab', 'Electrical'],
    ['labTab', 'Bench'],
    ['codeTab', 'Code'],
  ]
  const saveFile = () => Shell.save()
  const run = () => $({ power: 'build', lab: 'solve', code: 'execute' }[mode])?.click()
  // One table drives the handler, the button hints and the list in the guide.
  const keys = [
    [
      'Everywhere',
      '/',
      'Find a Studio tool',
      (e) => e.plain && e.key === '/',
      () => $('ftSteps').click(),
    ],
    [
      'Everywhere',
      mod + ' S',
      'Save the project file',
      (e) => e.command && e.letter === 's',
      saveFile,
    ],
    [
      'Everywhere',
      mod + ' O',
      'Open a project file',
      (e) => e.command && e.letter === 'o',
      () => $('open').click(),
    ],
    [
      'Everywhere',
      mod + ' E',
      'Export',
      (e) => e.command && e.letter === 'e',
      () => $('export').click(),
    ],
    [
      'Everywhere',
      mod + ' K',
      'Ask the project assistant',
      (e) => e.command && e.letter === 'k',
      () => $('assistant').click(),
    ],
    [
      'Everywhere',
      '1 to 5',
      'Switch to CAD, Flight, Electrical, Bench or Code',
      (e) => e.plain && desks[e.key - 1],
      (e) => $(desks[e.key - 1][0]).click(),
    ],
    [
      'Everywhere',
      '?',
      'Open this guide',
      (e) => e.plain && e.key === '?',
      () => $('help').click(),
    ],
    ['Everywhere', mod + ' J', 'Show or hide Problems and Console'],
    [
      'Electrical, Bench, Code',
      mod + ' Enter',
      'Run the monitor, circuit or worksheet',
      (e) => e.command && e.key === 'Enter' && ['power', 'lab', 'code'].includes(mode),
      run,
    ],
    [
      'Bench',
      'Space',
      'Play or pause the solution',
      (e) => e.plain && e.code === 'Space' && mode === 'lab' && !$('playLab').disabled,
      () => $('playLab').click(),
    ],
    ['Flight', 'Space', 'Fly or pause'],
    ['Flight', '← → ↑ ↓', 'Bank and angle of attack'],
    ['Flight', 'W S', 'Power'],
    ['Flight', 'T', 'Level trim'],
    ['CAD', mod + ' Z', 'Undo'],
    ['CAD', mod + ' Y', 'Redo'],
    ['CAD', mod + ' D', 'Duplicate the selected part'],
    ['CAD', 'Delete', 'Delete the selected part'],
    ['CAD', 'H', 'Hide or show the selected part'],
    ['CAD', 'F', 'Fit the view'],
    ['CAD', 'X Y Z', 'Lock dragging to one axis'],
    ['CAD', 'Esc', 'Clear the selection or cancel a sketch'],
    ['CAD', 'Right click', 'Part and view menu'],
    ['Plots', 'Shift click', 'Place cursor A, then B, to measure between them'],
    ['Plots', 'Right click', 'Cursors, copy the reading, export or save an image'],
    ['Editors', 'Tab or Enter', 'Accept the suggested signal or function'],
  ]
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return
    const typing = e.target.matches?.('input:not([type=range]),select,textarea,[contenteditable]')
    const modal = document.querySelector('dialog[open]')
    const state = {
      key: e.key,
      code: e.code,
      letter: e.key.toLowerCase(),
      command: (e.metaKey || e.ctrlKey) && !e.altKey,
      plain: !typing && !e.metaKey && !e.ctrlKey && !e.altKey,
    }
    if (ContextMenu.open() && e.key === 'Escape') return ContextMenu.close()
    for (const [, , , test, action] of keys) {
      if (!test || !test(state)) continue
      // Inside a dialog only its own Escape and typing apply, except opening files.
      if (modal && !(state.command && 'so'.includes(state.letter))) return
      e.preventDefault()
      action(state)
      return
    }
  })
  // Hints name the action and its shortcut on hover and for assistive technology.
  const hints = {
    modelTab: 'Aircraft assembly (1)',
    flyTab: 'Flight simulator (2)',
    powerTab: 'Accessory bus and monitor (3)',
    labTab: 'Circuit and motion bench (4)',
    codeTab: 'Analysis worksheet (5)',
    help: 'Guide and keyboard shortcuts (?)',
    open: 'Open a project file (' + mod + ' O)',
    export: 'Export files (' + mod + ' E)',
    assistant: 'Ask about this project (' + mod + ' K)',
    uhd: 'Save this view as a 3840 by 2160 PNG',
    relief: 'Switch between aerial imagery and shaded relief',
    demoRun: 'Record a repeatable banked turn on the applied aircraft',
    units: 'Switch between SI and aviation units',
    hud: 'Show or hide the flight display overlay',
    full: 'Fullscreen',
    study: 'Sweep one design variable across eleven cases',
    restore: 'Restore factory settings',
    apply: 'Apply the edited aircraft and restart the flight',
    play: 'Fly or pause (Space)',
    replay: 'Replay the recorded run',
    batch: 'Simulate the next 60 seconds at once',
    pin: 'Keep this run as the dashed reference',
    turn: 'Trim for the selected bank',
    trim: 'Trim for level flight (T)',
    reviewRun: 'Open this run in Log analysis',
    blank: 'Start an empty assembly',
    factory: 'Load the touring aircraft',
    fromFlight: 'Load the aircraft that is applied in Flight',
    stepIn: 'Import a STEP file',
    sketch: 'Draw an outline and choose a solid operation',
    moveCAD: 'Drag parts to move them',
    orbitCAD: 'Drag anywhere to orbit',
    axis: 'Lock dragging to one axis (X, Y, Z)',
    snap: 'Snap increment while dragging',
    wingDxf: 'Download the wing planform as DXF',
    surface: 'Download the surface as OBJ',
    send: 'Apply this assembly and fly it',
    spread: 'Separate the parts for inspection',
    duplicate: 'Duplicate (' + mod + ' D)',
    mirror: 'Mirror across the centre plane',
    deleteCAD: 'Delete (Del)',
    resetBus: 'Restore the default supply values',
    powerCSV: 'Download the bus trace as CSV',
    defaultMonitor: 'Restore the default monitor',
    build: 'Run the monitor on every frame (' + mod + ' Enter)',
    cpp: 'Download the monitor as a C++17 header',
    solve: 'Run the transient solution (' + mod + ' Enter)',
    dc: 'Solve the DC operating point',
    traceCSV: 'Download the solution as CSV',
    analyze: 'Send the solution to the Code worksheet',
    playLab: 'Play or pause (Space)',
    example: 'Load an example script',
    execute: 'Run the worksheet (' + mod + ' Enter)',
    resultCsv: 'Download the results as CSV',
    saveScript: 'Download the script',
    readScript: 'Open a script file',
    importLog: 'Use a CSV or PX4 ULog as worksheet input',
  }
  for (const [id, text] of Object.entries(hints)) {
    const el = $(id)
    if (el && !el.title) el.title = text
  }
  for (const [i, b] of Array.from($('camera').children).slice(0, 5).entries())
    b.title = ['Isometric view', 'Top view', 'Front view', 'Side view', 'Fit the view (F)'][i]
  const table = $('keys')
  let group
  for (const [where, key, label] of keys) {
    if (where !== group) add(table.insertRow(), 'th', (group = where)).colSpan = 2
    const row = table.insertRow()
    add(row.insertCell(), 'kbd', key)
    row.insertCell().textContent = label
  }
  // Plots: copy the reading under the pointer, export the data or save an image.
  const plots = {
    plot: ['reviewRun', 'Open run in Log analysis'],
    powerGraph: ['powerCSV', 'Export CSV'],
    result: ['resultCsv', 'Export CSV'],
    wave: ['traceCSV', 'Export CSV'],
  }
  for (const [id, [target, label]] of Object.entries(plots))
    $(id).oncontextmenu = (e) => {
      e.preventDefault()
      const reading = $('chartTip').hidden ? '' : $('chartTip').textContent
      const cursors = Plot.state(id),
        at = cursors.hover
      ContextMenu.show(e.clientX, e.clientY, [
        { label: 'Set cursor A here', disabled: at == null, run: () => Plot.place(id, at, 'a') },
        { label: 'Set cursor B here', disabled: at == null, run: () => Plot.place(id, at, 'b') },
        {
          label: 'Clear cursors',
          disabled: cursors.a == null && cursors.b == null,
          run: () => Plot.clear(id),
        },
        null,
        {
          label: 'Copy reading',
          disabled: !reading || !navigator.clipboard,
          run: () => navigator.clipboard.writeText(reading.replace(/\n/g, '  ')).catch(() => {}),
        },
        null,
        { label, disabled: $(target).disabled, run: () => $(target).click() },
        { label: 'Save 4K PNG', run: () => $('uhd').click() },
      ])
    }
})()
