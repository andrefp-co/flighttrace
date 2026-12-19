'use strict'
;(() => {
  const page = document.body.dataset.page
  const menu = document.getElementById('suiteSwitch')
  const tools = document.getElementById('suiteLinks')
  const quick = document.querySelector('.suiteQuick')
  const trigger = menu.querySelector('summary')
  const catalog = [
    [
      [
        'Project',
        [
          ['Project overview', 'hub.html#home', 'workspace summary'],
          ['Projects & revisions', 'hub.html#projects', 'save open restore history backups'],
          ['Explore designs', 'hub.html#explore', 'examples community'],
          ['Academy', 'learn.html', 'lessons courses learn tutorials'],
          ['Fabrication', 'hub.html#fabricate', 'quote order manufacture gerber'],
        ],
      ],
      [
        'Verify',
        [
          ['Engineering checks', 'hub.html#review', 'review alternatives limits'],
          ['Telemetry review', 'telemetry.html', 'team notes chat signals traces csv'],
          ['Log analysis', 'analyzer.html', 'recording replay px4 ulog ardupilot'],
          ['Fault isolation', 'diagnosis.html', 'csia diagnosis sensor nasa'],
          ['Measurements', 'validate.html', 'validation compare tests'],
          ['Research', 'research.html', 'studies benchmarks'],
        ],
      ],
    ],
    [
      [
        'Design',
        [
          ['CAD assembly', 'index.html#cad', 'sketch model mechanical solid'],
          ['Drawing', 'index.html#drawing', 'dimensions'],
          ['Schematic', 'index.html#circuit', 'wiring pins circuit electronics'],
          ['PCB layout', 'index.html#layout', 'board kicad copper routing'],
          ['Power system', 'index.html#electrical', 'battery electrical bus'],
          ['Firmware', 'index.html#firmware', 'monitor program'],
          ['Worksheet', 'index.html#code', 'code math equations'],
        ],
      ],
      [
        'Simulate',
        [
          ['Circuit bench', 'index.html#bench', 'spice electrical simulation'],
          ['Process lab', 'hub.html#process', 'mixing thermal'],
          ['Flight simulation', 'index.html#flight', 'fly test'],
          ['Flight deck', 'deck.html', 'jsbsim cockpit'],
          ['World', 'index.html#world', 'map geographic replay'],
        ],
      ],
    ],
  ]
  const makeLink = (label, href, parent) => {
    const a = document.createElement('a')
    a.href = href
    a.textContent = label
    a.setAttribute('aria-label', label)
    parent.append(a)
    return a
  }
  // Keep imported, tab-local data when selecting the page already in use.
  const current = page + '.html'
  const links = new Map()
  const groups = []
  const filterBar = document.createElement('div')
  filterBar.className = 'suiteFilter'
  const search = document.createElement('input')
  search.type = 'search'
  search.autocomplete = 'off'
  search.spellcheck = false
  search.placeholder = 'Find a tool or workspace'
  search.setAttribute('aria-label', search.placeholder)
  search.enterKeyHint = 'go'
  const count = document.createElement('span')
  count.setAttribute('role', 'status')
  const shortcut = document.createElement('kbd')
  shortcut.textContent = '/'
  shortcut.setAttribute('aria-hidden', 'true')
  if (page !== 'analyzer') trigger.setAttribute('aria-keyshortcuts', '/')
  filterBar.append(search, count, shortcut)
  tools.append(filterBar)
  const columns = catalog.map((sections) => {
    const column = document.createElement('div')
    column.className = 'suiteColumn'
    tools.append(column)
    for (const [heading, items] of sections) {
      const group = document.createElement('div')
      group.setAttribute('role', 'group')
      group.setAttribute('aria-label', heading)
      const title = document.createElement('b')
      title.textContent = heading
      group.append(title)
      groups.push(group)
      for (const [name, href, hints] of items) {
        const a = makeLink(name, href, group)
        if (href === current) {
          a.setAttribute('aria-current', 'page')
          a.addEventListener('click', (e) => {
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
            e.preventDefault()
            trigger.focus()
          })
        }
        links.set(href, { a, name, terms: (name + ' ' + heading + ' ' + hints).toLowerCase() })
      }
      column.append(group)
    }
    return column
  })
  const empty = document.createElement('p')
  empty.hidden = true
  empty.textContent = 'No matching tools. Try a shorter search.'
  tools.append(empty)
  function filter() {
    const query = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
    let matches = 0
    for (const { a, terms } of links.values()) {
      a.hidden = !query.every((t) => terms.includes(t))
      if (!a.hidden) matches++
    }
    for (const group of groups) group.hidden = !group.querySelector('a:not([hidden])')
    for (const col of columns) col.hidden = !col.querySelector('a:not([hidden])')
    tools.classList.toggle(
      'suiteSingle',
      columns.some((col) => col.hidden)
    )
    empty.hidden = matches > 0
    shortcut.hidden = !!query.length
    count.textContent = query.length ? matches + (matches === 1 ? ' result' : ' results') : ''
    tools.scrollTop = 0
  }
  search.addEventListener('input', filter)
  menu.addEventListener('toggle', () => {
    if (!menu.open) {
      search.value = ''
      filter()
    }
  })
  // Direct routes follow the current task. Keep the whole catalog in the switcher.
  const choices = {
    learn: ['hub.html#projects', 'hub.html#explore', 'diagnosis.html', 'research.html'],
    telemetry: ['hub.html#projects', 'analyzer.html', 'diagnosis.html', 'validate.html'],
    analyzer: ['hub.html#projects', 'telemetry.html', 'diagnosis.html', 'validate.html'],
    diagnosis: ['hub.html#projects', 'telemetry.html', 'validate.html', 'learn.html'],
    validate: ['hub.html#projects', 'telemetry.html', 'analyzer.html', 'diagnosis.html'],
    research: ['hub.html#projects', 'learn.html', 'diagnosis.html', 'analyzer.html'],
  }
  for (const href of choices[page] || [])
    makeLink(href === 'hub.html#projects' ? 'Projects' : links.get(href).name, href, quick)

  // A hash can identify a Studio recording or PX4 dataset on reload.
  // Jump inside the page without replacing that selection.
  document.querySelectorAll('.pageSections a').forEach((link) => {
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
      const target = document.getElementById(link.hash.slice(1))
      if (!target) return
      e.preventDefault()
      if (!target.hasAttribute('tabindex')) target.tabIndex = -1
      target.focus({ preventScroll: true })
      target.scrollIntoView({ block: 'start' })
    })
  })

  // Preserve ordinary link and Tab behaviour. The columns can also be
  // navigated with the arrow keys, without triggering analyzer shortcuts.
  // Within the analyzer, / belongs to signal search unless focus is in the switcher.
  const searchScope = page === 'analyzer' ? menu : document
  searchScope.addEventListener('keydown', (event) => {
    if (
      event.key !== '/' ||
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.isComposing ||
      event.target.isContentEditable ||
      event.target.closest('input,textarea,select,dialog') ||
      document.querySelector('dialog[open]')
    )
      return
    event.preventDefault()
    event.stopPropagation()
    menu.open = true
    search.focus()
    search.select()
  })
  menu.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.isComposing)
      return
    const key = event.key
    if (key === 'Escape' && menu.open) {
      event.preventDefault()
      event.stopPropagation()
      menu.open = false
      trigger.focus()
      return
    }
    const typing = event.target === search
    if (typing && key === 'Enter') {
      event.preventDefault()
      const results = tools.querySelectorAll('a:not([hidden])')
      if (results.length === 1) results[0].click()
      else results[0]?.focus()
      return
    }
    if ((typing || event.target === trigger) && key !== 'ArrowDown' && key !== 'ArrowUp') return
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
    event.preventDefault()
    event.stopPropagation()
    menu.open = true
    const column = event.target.closest('.suiteColumn') || columns.find((c) => !c.hidden)
    if (!column) return
    const items = [...column.querySelectorAll('a:not([hidden])')]
    const row = items.indexOf(event.target)
    const peer = columns[columns.indexOf(column) + (key === 'ArrowRight' ? 1 : -1)]
    const adjacent = peer ? [...peer.querySelectorAll('a:not([hidden])')] : []
    const target = {
      Home: items[0],
      End: items.at(-1),
      ArrowDown: items[row + 1] || items[0],
      ArrowUp: items[row - 1] || (row === 0 ? search : items.at(-1)),
      ArrowRight: adjacent[row] || adjacent.at(-1),
      ArrowLeft: adjacent[row] || adjacent.at(-1),
    }
    target[key]?.focus()
  })

  document.addEventListener('click', (e) => {
    if (menu.open && (!menu.contains(e.target) || e.target.closest('a'))) menu.open = false
  })
  document.addEventListener('focusin', (e) => {
    if (!menu.contains(e.target)) menu.open = false
  })
  const resume = document.getElementById('suiteResume')
  const project = resume.querySelector('.suiteProject')
  const studioKey = globalThis.DeviceProfile?.scope('swort.studio.last-view.v1')
  const projectKey = globalThis.DeviceProfile?.scope('swort.flighttrace.autosave.1')
  const lastTool = document.createElement('span')
  lastTool.className = 'suiteLast'
  resume.append(lastTool)
  const extraViews = new Map([
    ['index.html#pcb', 'Prototype'],
    ['index.html#wiring', 'Analog sheet'],
  ])
  // Narrow headers only show "Studio". Reading a potentially large saved
  // assembly just for the hidden project name would block the phone UI.
  const showName = matchMedia('(min-width: 976px)')
  function showProject() {
    let name = ''
    try {
      const value =
        showName.matches && projectKey && JSON.parse(DeviceProfile.storage().getItem(projectKey))
      if (value?.version === 'SWORT-1' && typeof value.workspace?.name === 'string')
        name = value.workspace.name.trim().slice(0, 60)
    } catch {}
    // The fragment is a view hint only. Resolve an exact, known Studio destination.
    let dest = ''
    try {
      if (studioKey && !DeviceProfile.locked)
        dest = 'index.html' + sessionStorage.getItem(studioKey)
    } catch {}
    const view = links.get(dest)?.name || extraViews.get(dest)
    resume.href = view ? dest : 'index.html'
    project.textContent = name
    lastTool.textContent = view || ''
    resume.title =
      (name ? 'Resume ' + name + ' in Studio' : 'Open Studio') + (view ? ' · ' + view : '')
    resume.setAttribute('aria-label', resume.title)
  }
  globalThis.DeviceProfile?.ready.then(showProject)
  showName.addEventListener('change', showProject)
  addEventListener('pageshow', (e) => {
    if (e.persisted) showProject()
  })
  addEventListener('storage', (e) => {
    if (e.key === projectKey || e.key === null) showProject()
  })
})()
