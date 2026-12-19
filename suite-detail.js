'use strict'
;(() => {
  const page = document.body.dataset.page
  const menu = document.getElementById('suiteSwitch')
  const tools = document.getElementById('suiteLinks')
  const quick = document.querySelector('.suiteQuick')
  const related = [
    ['Academy', 'learn'],
    ['Log analysis', 'analyzer'],
    ['Measurements', 'validate'],
    ['Research', 'research'],
  ]
  const makeLink = (label, href, parent) => {
    const a = document.createElement('a')
    a.href = href
    a.textContent = label
    a.setAttribute('aria-label', label)
    parent.append(a)
    return a
  }
  const group = (heading, items) => {
    const container = document.createElement('div')
    const title = document.createElement('b')
    container.setAttribute('role', 'group')
    container.setAttribute('aria-label', heading)
    title.textContent = heading
    container.append(title)
    for (const [label, href] of items) {
      const a = makeLink(label, href, container)
      if (href === page + '.html') a.setAttribute('aria-current', 'page')
    }
    tools.append(container)
  }
  group('Workspace', [
    ['Overview', 'hub.html#home'],
    ['Projects', 'hub.html#projects'],
    ['Engineering checks', 'hub.html#review'],
    ['Fault isolation', 'diagnosis.html'],
    ['Telemetry review', 'telemetry.html'],
    ['Explore', 'hub.html#explore'],
    ['Fabrication', 'hub.html#fabricate'],
    ...related.map(([label, name]) => [label, name + '.html']),
  ])
  group('Studio', [
    ['CAD assembly', 'index.html#cad'],
    ['Drawing', 'index.html#drawing'],
    ['Schematic', 'index.html#circuit'],
    ['Power system', 'index.html#electrical'],
    ['PCB layout', 'index.html#layout'],
    ['Firmware', 'index.html#firmware'],
    ['Worksheet', 'index.html#code'],
    ['Circuit bench', 'index.html#bench'],
    ['Flight', 'index.html#flight'],
    ['World', 'index.html#world'],
    ['Flight deck', 'deck.html'],
  ])
  makeLink('Projects', 'hub.html#projects', quick)
  for (const [label, name] of related) if (name !== page) makeLink(label, name + '.html', quick)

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
  const trigger = menu.querySelector('summary')
  menu.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    const key = event.key
    if (key === 'Escape' && menu.open) {
      event.preventDefault()
      event.stopPropagation()
      menu.open = false
      trigger.focus()
      return
    }
    if (event.target === trigger && key !== 'ArrowDown' && key !== 'ArrowUp') return
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return
    event.preventDefault()
    event.stopPropagation()
    menu.open = true
    const column = event.target.closest('[role="group"]') || tools.firstElementChild
    const links = Array.from(column.querySelectorAll('a'))
    const row = links.indexOf(event.target)
    const peer = key === 'ArrowRight' ? column.nextElementSibling : column.previousElementSibling
    const adjacent = peer ? [...peer.querySelectorAll('a')] : []
    const target = {
      Home: links[0],
      End: links.at(-1),
      ArrowDown: links[row + 1] || links[0],
      ArrowUp: links[row - 1] || links.at(-1),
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
  const projectKey = globalThis.DeviceProfile?.scope('swort.flighttrace.autosave.1')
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
    project.textContent = name
    resume.title = name ? 'Resume ' + name + ' in Studio' : 'Open Studio'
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
