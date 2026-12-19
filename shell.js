'use strict'
// Application frame shared by every workspace: menu bar, status bar and a bottom panel
// with Problems and Console. Workspaces report through Shell.report.
window.Shell = (() => {
  const desks = {
    model: 'CAD',
    fly: 'Flight',
    power: 'Electrical',
    lab: 'Bench',
    code: 'Code',
  }
  const sources = { Code: 'code', Electrical: 'power', Bench: 'lab' }
  const reports = new Map(),
    log = []
  const click = (id) => () => $(id).click()
  // Menu actions can open a second dialog. Finish loading the workspace
  // before navigating and sending the follow-up click.
  const openIn = (id, action) => () => {
    const perform = () => {
      $(id).click()
      // The CAD editor builds its first mesh in the animation frame.
      if (action === 'solidOpen') requestAnimationFrame(() => mode === 'model' && $(action).click())
      else $(action).click()
    }
    if (globalThis.StudioModules) StudioModules.command(id, perform)
    else perform()
  }
  const off = (id) => !$(id) || $(id).disabled || $(id).hidden

  // Menu bar. Items are built when a menu opens so their enabled state is current.
  const cad = () => mode === 'model'
  const menus = {
    File: () => [
      { label: 'Open project…', key: 'Ctrl O', run: click('open') },
      { label: 'Save project', key: 'Ctrl S', run: () => Shell.save() },
      null,
      { label: 'Import STEP…', run: openIn('modelTab', 'stepIn') },
      {
        label: 'Import CSV or PX4 ULog…',
        run: () => ($('codeTab').click(), $('importLog').click()),
      },
      {
        label: 'Open worksheet script…',
        run: () => ($('codeTab').click(), $('readScript').click()),
      },
      null,
      { label: 'Export…', key: 'Ctrl E', run: click('export') },
      { label: 'Save view as 4K PNG', run: click('uhd') },
    ],
    Edit: () => [
      { label: 'Undo', key: 'Ctrl Z', disabled: !cad() || off('undoCAD'), run: click('undoCAD') },
      { label: 'Redo', key: 'Ctrl Y', disabled: !cad() || off('redoCAD'), run: click('redoCAD') },
      null,
      {
        label: 'Duplicate part',
        key: 'Ctrl D',
        disabled: !cad() || $('editActions').hidden,
        run: click('duplicate'),
      },
      { label: 'Mirror part', disabled: !cad() || $('editActions').hidden, run: click('mirror') },
      {
        label: 'Delete part',
        key: 'Del',
        disabled: !cad() || $('editActions').hidden,
        run: click('deleteCAD'),
      },
      null,
      { label: 'Restore aircraft defaults', disabled: mode !== 'fly', run: click('restore') },
      { label: 'Restore supply defaults', disabled: mode !== 'power', run: click('resetBus') },
    ],
    View: () => [
      ...(mode === 'fly' || mode === 'model'
        ? Array.from($('views').children, (b) => ({
            label: b.textContent + ' view',
            run: () => b.click(),
          }))
        : []),
      mode === 'fly' && { label: 'Aerial or relief terrain', run: click('relief') },
      mode === 'fly' && { label: 'Flight display overlay', run: click('hud') },
      { label: 'SI or aviation units', run: click('units') },
      null,
      { label: 'Problems and console', key: 'Ctrl J', run: () => toggle() },
      { label: 'Fullscreen', run: click('full') },
    ],
    Simulate: () => [
      { label: 'Fly or pause', key: 'Space', disabled: mode !== 'fly', run: click('play') },
      { label: 'Replay run', disabled: mode !== 'fly' || off('replay'), run: click('replay') },
      { label: 'Advance 60 s', disabled: mode !== 'fly', run: click('batch') },
      { label: 'Pin run as reference', disabled: mode !== 'fly', run: click('pin') },
      { label: 'Record example flight', disabled: mode === 'lab', run: click('demoRun') },
      null,
      { label: 'Test monitor', disabled: mode !== 'power', run: click('build') },
      { label: 'Run transient', disabled: mode !== 'lab', run: click('solve') },
      { label: 'Solve DC', disabled: mode !== 'lab', run: click('dc') },
      { label: 'Run worksheet', disabled: mode !== 'code', run: click('execute') },
      null,
      { label: 'Test assembly in flight', disabled: !cad(), run: click('send') },
    ],
    Tools: () => [
      { label: 'Project assistant', key: 'Ctrl K', run: click('assistant') },
      { label: 'Trade study…', run: () => ($('flyTab').click(), $('study').click()) },
      { label: 'Use assembly mass in Bench', disabled: !cad(), run: click('toLab') },
      { label: 'Send Bench solution to Code', disabled: off('analyze'), run: click('analyze') },
      null,
      {
        label: 'Clear plot cursors',
        run: () => ['plot', 'powerGraph', 'result', 'wave'].forEach(Plot.clear),
      },
      { label: 'Autosave settings…', run: click('saved') },
    ],
    Help: () => [
      { label: 'Guide and shortcuts', key: '?', run: click('help') },
      { label: 'Engineering handbook ↗', run: () => open($('docs').href, '_blank', 'noopener') },
      {
        label: 'Report a problem ↗',
        run: () => open('https://github.com/andrefp-co/flighttrace/issues', '_blank', 'noopener'),
      },
    ],
  }
  const bar = document.createElement('div')
  bar.id = 'menubar'
  bar.setAttribute('role', 'menubar')
  let current = null
  const commands = (entries) =>
    Object.entries(entries).map(([label, id]) => ({ label, run: click(id) }))
  const workspaces = {
    Project: () => [
      { label: 'Project overview', run: () => document.querySelector('header .logo').click() },
      { label: 'Find a tool', key: '/', run: click('ftSteps') },
      { label: 'Workspace and account', run: () => location.assign('hub.html') },
      { label: 'Engineering courses', run: () => location.assign('learn.html') },
      { label: 'Process lab', run: () => location.assign('hub.html#process') },
      ...commands({ 'Project explorer': 'treeTab', 'Projects and revisions': 'versions' }),
      null,
      ...menus.File(),
      null,
      ...menus.Tools(),
      null,
      ...menus.Help(),
    ],
    Design: () => [
      ...commands({ 'Assembly drawing': 'drawingTab', 'CAD editor': 'modelTab' }),
      {
        label: 'Vehicle library',
        run: openIn('modelTab', 'fleetOpen'),
      },
      {
        label: 'Inspect assembly in 3D',
        run: openIn('modelTab', 'solidOpen'),
      },
      null,
      { label: 'Open GLB reference', run: click('refOpen') },
      null,
      ...menus.Edit(),
    ],
    Electronics: () =>
      commands({
        Schematic: 'circuitTab',
        'PCB layout': 'layoutTab',
        'Circuit simulation': 'labTab',
        'Power system': 'powerTab',
        Prototype: 'pcOpen',
        'Board Link': 'mainBoard',
        'Component libraries': 'partsIndex',
      }),
    Software: () => [
      ...commands({ 'Code worksheet': 'codeTab', 'Firmware monitor': 'monitorTab' }),
      { label: 'Problems and console', run: () => toggle() },
    ],
    Simulate: () => [
      { label: 'Flight computer', key: 'Ctrl + `', run: () => ControlRoom.open() },
      ...commands({ Flight: 'flyTab', 'World and replay': 'worldOpen' }),
      null,
      ...menus.Simulate(),
      null,
      ...menus.View(),
    ],
    Verify: () => [
      {
        label: 'Engineering checks',
        run: () => document.querySelector('#toolPanel a[href="hub.html#review"]').click(),
      },
      { label: 'Telemetry review', run: click('telemetryRun') },
      {
        label: 'Fault isolation',
        run: () => document.querySelector('#toolPanel a[href="diagnosis.html"]').click(),
      },
      ...commands({ 'Compare measurements': 'validateRun', 'Bench design review': 'openReview' }),
      { label: 'Open run in Log analysis', disabled: off('reviewRun'), run: click('reviewRun') },
      null,
      {
        label: 'Log analysis',
        run: () => document.querySelector('#toolPanel a[href="analyzer.html"]').click(),
      },
      {
        label: 'Research',
        run: () => document.querySelector('#toolPanel a[href="research.html"]').click(),
      },
    ],
    Manufacture: () => [
      {
        label: 'Request a quote',
        run: () => document.querySelector('#toolPanel a[href="hub.html#fabricate"]').click(),
      },
      null,
      {
        label: 'Assembly drawing PDF',
        run: () => {
          $('drawingTab').click()
          $('drPrint').click()
        },
      },
      {
        label: 'Assembly parts CSV',
        run: () => {
          $('drawingTab').click()
          $('drCsv').click()
        },
      },
      {
        label: 'Board bill of materials',
        run: openIn('layoutTab', 'solidBOM'),
      },
      { label: 'Log reports', run: () => location.assign('analyzer.html') },
    ],
  }
  for (const name of Object.keys(workspaces)) {
    const b = add(bar, 'button', name)
    b.setAttribute('role', 'menuitem')
    b.setAttribute('aria-haspopup', 'true')
    b.setAttribute('aria-expanded', 'false')
    const show = () => {
      const box = b.getBoundingClientRect()
      current = name
      ContextMenu.show(box.left, box.bottom + 2, workspaces[name](), b)
    }
    b.onkeydown = (event) => {
      if (!['ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'ArrowDown') show()
      else
        (event.key === 'ArrowRight'
          ? b.nextElementSibling || bar.firstElementChild
          : b.previousElementSibling || bar.lastElementChild
        ).focus()
    }
    // The press that closes an open menu must not reopen the same one.
    b.onclick = () =>
      current === name && ContextMenu.closedAgo() < 250 ? (current = null) : show()
    b.onpointerenter = () => ContextMenu.open() && current && current !== name && show()
  }
  document.querySelector('.project').prepend(bar)

  // Bottom panel
  const panel = document.createElement('section')
  panel.id = 'panel'
  panel.hidden = true
  panel.innerHTML =
    '<div class="tabs"><button data-tab="problems" aria-pressed="true">Problems</button>' +
    '<button data-tab="console">Console</button><span></span>' +
    '<button data-act="clear" title="Clear the console">Clear</button>' +
    '<button data-act="close" title="Close (Ctrl J)">✕</button></div><div class="body"></div>'
  document.body.append(panel)
  let tab = 'problems'
  function problems() {
    const out = []
    for (const [source, r] of reports)
      if (r.state === 'error')
        for (const item of r.errors || [{ message: r.text }]) out.push({ source, ...item })
    return out
  }
  function draw() {
    const body = panel.querySelector('.body')
    body.replaceChildren()
    for (const b of panel.querySelectorAll('[data-tab]'))
      b.setAttribute('aria-pressed', b.dataset.tab === tab)
    if (tab === 'problems') {
      const list = problems()
      if (!list.length) add(body, 'p', 'No problems reported by Electrical, Bench or Code.')
      for (const item of list) {
        const row = add(body, 'button')
        add(row, 'b', item.source)
        add(row, 'span', item.message)
        row.onclick = () => {
          $(sources[item.source] + 'Tab').click()
          const area = { Code: 'editor', Electrical: 'firmware', Bench: 'controller' }[item.source]
          if (item.line && area === 'firmware') DCStudy.monitor(true)
          if (item.line) CodeEditor.goto($(area), item.line)
        }
      }
    } else {
      if (!log.length) add(body, 'p', 'Runs, saves and messages appear here.')
      for (const entry of log) {
        const row = add(body, 'div')
        row.dataset.state = entry.state
        add(row, 'time', entry.time)
        add(row, 'b', entry.source)
        add(row, 'span', entry.text)
      }
      body.scrollTop = body.scrollHeight
    }
  }
  function toggle(next = panel.hidden, which) {
    if (which) tab = which
    panel.hidden = !next
    document.body.classList.toggle('panelOpen', next)
    if (next) draw()
    dispatchEvent(new Event('resize'))
  }
  panel.onclick = (e) => {
    const t = e.target.closest('button')
    if (!t) return
    if (t.dataset.tab) {
      tab = t.dataset.tab
      draw()
    } else if (t.dataset.act === 'close') toggle(false)
    else if (t.dataset.act === 'clear') {
      log.length = 0
      draw()
    }
  }

  // Status bar
  const status = document.createElement('div')
  status.id = 'statusbar'
  status.setAttribute('role', 'status')
  const cell = (name, title) => {
    const el = add(status, name === 'issues' ? 'button' : 'span')
    el.dataset.cell = name
    if (title) el.title = title
    return el
  }
  const cells = {
    desk: cell('desk'),
    state: cell('state'),
    spacer: cell('spacer'),
    cursor: cell('cursor', 'Shift click a plot to place cursors A and B'),
    samples: cell('samples'),
    units: cell('units'),
    saved: cell('saved'),
    issues: cell('issues', 'Open Problems (Ctrl J)'),
  }
  document.body.append(status)
  cells.issues.onclick = () => toggle(panel.hidden || tab !== 'problems', 'problems')
  // Write only what changed, so an idle page does no layout work.
  const put = (el, text) => {
    if (el.textContent !== text) el.textContent = text
  }
  const tag = (el, state) => {
    if (el.dataset.state !== state) el.dataset.state = state
  }
  function refresh() {
    put(cells.desk, desks[mode] || (mode === 'drawing' ? 'Drawing' : ''))
    const name = Object.keys(sources).find((k) => sources[k] === mode),
      r = reports.get(name)
    put(cells.state, r ? r.text.split('\n')[0] : mode === 'fly' ? 'Space to fly or pause' : '')
    tag(cells.state, r?.state || '')
    put(
      cells.samples,
      mode === 'drawing'
        ? 'Reference geometry'
        : rows.length + (rows.length === 1 ? ' sample' : ' samples')
    )
    put(cells.units, mode === 'drawing' ? 'mm · kg' : $('units').textContent)
    put(cells.saved, $('saved').textContent)
    const count = problems().length
    put(
      cells.issues,
      count
        ? count + (count === 1 ? ' problem' : ' problems')
        : mode === 'drawing'
          ? 'Console'
          : 'No problems'
    )
    tag(cells.issues, count ? 'error' : 'ok')
    const id = { fly: 'plot', power: 'powerGraph', code: 'result', lab: 'wave' }[mode],
      s = id && Plot.state(id)
    put(
      cells.cursor,
      s && s.a != null
        ? 'A ' +
            sig(s.a) +
            ' s' +
            (s.b != null ? '   B ' + sig(s.b) + ' s   Δt ' + eng(s.b - s.a, 's') : '')
        : ''
    )
  }
  setInterval(refresh, 300)

  function report(source, text, state = '', errors) {
    const last = reports.get(source)
    reports.set(source, { text, state, errors })
    if (!last || last.text !== text) {
      log.push({
        time: new Date().toTimeString().slice(0, 8),
        source,
        text: text.replace(/\n/g, '  '),
        state,
      })
      if (log.length > 300) log.shift()
    }
    if (!panel.hidden) draw()
    refresh()
  }
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'j') {
      e.preventDefault()
      toggle()
    }
  })
  function save() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([saveProject()], { type: 'application/json' }))
    a.download = 'swort-project.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    report('Project', 'Saved swort-project.json', 'ok')
  }
  return { report, toggle, save }
})()
