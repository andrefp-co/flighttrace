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
    ['Explore', 'hub.html#explore'],
    ['Fabrication', 'hub.html#fabricate'],
    ...related.map(([label, name]) => [label, name + '.html']),
  ])
  group('Studio', [
    ['CAD assembly', 'index.html#cad'],
    ['Schematic', 'index.html#circuit'],
    ['Power system', 'index.html#electrical'],
    ['PCB layout', 'index.html#layout'],
    ['Code', 'index.html#code'],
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

  document.addEventListener('click', (e) => {
    if (menu.open && (!menu.contains(e.target) || e.target.closest('a'))) menu.open = false
  })
  document.addEventListener('focusin', (e) => {
    if (!menu.contains(e.target)) menu.open = false
  })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.open) {
      menu.open = false
      menu.querySelector('summary').focus()
    }
  })

  const resume = document.getElementById('suiteResume')
  const project = resume.querySelector('.suiteProject')
  const projectKey = globalThis.DeviceProfile?.scope('swort.flighttrace.autosave.1')
  function showProject() {
    let name = ''
    try {
      const value = projectKey && JSON.parse(DeviceProfile.storage().getItem(projectKey))
      if (value?.version === 'SWORT-1' && typeof value.workspace?.name === 'string')
        name = value.workspace.name.trim().slice(0, 60)
    } catch {}
    project.textContent = name
    resume.title = name ? 'Resume ' + name + ' in Studio' : 'Open Studio'
    resume.setAttribute('aria-label', resume.title)
  }
  globalThis.DeviceProfile?.ready.then(showProject)
  addEventListener('pageshow', (e) => {
    if (e.persisted) showProject()
  })
  addEventListener('storage', (e) => {
    if (e.key === projectKey || e.key === null) showProject()
  })
})()
