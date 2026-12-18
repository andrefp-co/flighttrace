'use strict'
// The same document commands are reachable inside native modal editors.
// Keep the original command handlers as the single entry points.
globalThis.Documents = (() => {
  const rail = document.querySelector('header nav.suite')
  const panels = ['mlDesk', 'sheetDesk', 'pcb']
  const own = { mlDesk: 'layoutTab', sheetDesk: 'analogTab', pcb: 'pcOpen' }
  const dest = {
    layoutTab: '#layout',
    circuitTab: '#circuit',
    analogTab: '#wiring',
    monitorTab: '#firmware',
    pcOpen: '#pcb',
  }
  const tree = $('docTree')
  const viewHash = () =>
    ({
      drawing: '#drawing',
      model: '#cad',
      power: $('dcFirmware').getAttribute('aria-pressed') === 'true' ? '#firmware' : '#electrical',
      lab: '#bench',
      fly: '#flight',
      code: '#code',
    })[mode]
  function url(hash, replace = false) {
    if (location.hash === hash || location.protocol === 'file:' || window.followingRoute) return
    const link = new URL(location.href)
    if (['layout', 'schematic', 'assembly'].includes(link.searchParams.get('desk')))
      link.searchParams.delete('desk')
    link.hash = hash
    history[replace ? 'replaceState' : 'pushState'](null, '', link)
  }
  function monitor() {
    desk('power')
    if ($('dcFirmware').getAttribute('aria-pressed') !== 'true') $('dcFirmware').click()
    sync()
  }
  function sync() {
    const active = mode === 'power' && $('dcFirmware').getAttribute('aria-pressed') === 'true'
    $('monitorTab').setAttribute('aria-pressed', active)
    if (mode === 'power') $('powerTab').setAttribute('aria-pressed', !active)
  }
  new MutationObserver(sync).observe($('dcFirmware'), {
    attributes: true,
    attributeFilter: ['aria-pressed'],
  })
  for (const name of ['drawing', 'model', 'lab', 'code', 'fly', 'power']) {
    $(name + 'Tab').addEventListener('click', () => {
      if (name === 'power' && $('dcFirmware').getAttribute('aria-pressed') === 'true')
        $('dcFirmware').click()
      sync()
    })
  }
  $('dcFirmware').addEventListener('click', () => {
    if (mode === 'power') url(viewHash())
  })
  for (const id of ['layoutTab', 'circuitTab', 'monitorTab']) {
    $(id).onclick = () => {
      setRunning(false)
      url(dest[id])
      if (id === 'monitorTab') monitor()
      else if (id === 'circuitTab') LayoutDesk.open('sheet')
      else LayoutDesk.open()
    }
  }
  function go(id) {
    if (tree.open) tree.close()
    if (id === 'treeTab') {
      explore()
      return
    }
    if (id === 'analogTab') {
      for (const key of panels) if ($(key).open && key !== 'sheetDesk') $(key).close()
      if (!$('sheetDesk').open) $('sheetOpen').click()
      return
    }
    if ($('mlDesk').open && ['circuitTab', 'layoutTab'].includes(id)) {
      $(id).click()
      return
    }
    for (const key of panels) {
      if ($(key).open && own[key] === id) return
      if ($(key).open) $(key).close()
    }
    $(id).click()
  }
  const docs = [
    'treeTab',
    'drawingTab',
    'modelTab',
    'powerTab',
    'circuitTab',
    'pcOpen',
    'layoutTab',
    'monitorTab',
    'mainBoard',
    'codeTab',
    'labTab',
    'flyTab',
    'partsIndex',
  ]
  for (const key of panels) {
    const host = $(key),
      nav = document.createElement('nav')
    nav.className = 'docRail'
    nav.setAttribute('aria-label', 'Project documents')
    for (const id of docs) {
      const a = $(id).cloneNode(true)
      a.removeAttribute('id')
      a.dataset.doc = id
      a.setAttribute('aria-pressed', id === own[key])
      a.onclick = () => go(id)
      nav.append(a)
    }
    host.append(nav)
  }
  // A dialog's native close event is queued for a later frame. A project
  // restore in between would follow the stale hash and reopen the editor.
  // Track the actual open attribute and also flush just before a restore.
  const overlayRoutes = new Map([
    ['#pcb', 'pcb'],
    ['#world', 'worldLab'],
    ['#layout', 'mlDesk'],
    ['#circuit', 'mlDesk'],
    ['#wiring', 'sheetDesk'],
  ])
  function syncClosed() {
    const id = overlayRoutes.get(location.hash)
    if (!id || $(id).open || window.followingRoute) return
    const top = panels.find((key) => $(key).open)
    url(top ? dest[own[top]] : viewHash(), true)
  }
  const closing = new MutationObserver((records) => {
    const id = overlayRoutes.get(location.hash)
    if (records.some((r) => r.target.id === id && !r.target.open)) syncClosed()
  })
  for (const id of new Set(overlayRoutes.values()))
    closing.observe($(id), { attributes: true, attributeFilter: ['open'] })
  function element(parent, tag, label) {
    const node = document.createElement(tag)
    node.textContent = label
    parent.append(node)
    return node
  }
  function explore() {
    const list = $('docList'),
      find = $('docFind')
    $('docName').textContent = $('projectName').value || 'Untitled project'
    list.replaceChildren()
    find.value = ''
    let section
    function group(name) {
      section = element(list, 'section', '')
      element(section, 'h3', name)
    }
    function item(title, info, id, after, search = '') {
      const a = element(section, 'button', '')
      element(a, 'b', title)
      element(a, 'span', info)
      a.dataset.search = (title + ' ' + info + ' ' + search).toLowerCase()
      a.onclick = () => {
        go(id)
        if (after) after()
      }
    }
    const parts = Designer.save()?.parts || []
    const state = ProjectBoards.sheetState()
    const sheet = state.pending || state.sheet
    const layout = globalThis.LayoutDesk?.save(),
      stats = globalThis.LayoutDesk?.diagnostics()
    group('Project documents')
    item('Drawing', parts.length + ' assembly parts', 'drawingTab')
    item('CAD', 'Assembly and sketches', 'modelTab')
    item('Electrical', 'Power distribution', 'powerTab')
    item(
      'Schematic',
      layout ? layout.parts.length + ' linked components' : 'Controller preview',
      'circuitTab'
    )
    item('Analog sheet', state.pending ? 'Unfinished sheet' : state.name, 'analogTab')
    item(
      'Prototype PCB',
      state.draft ? 'Unbuilt text draft' : state.name + ' · linked to schematic',
      'pcOpen'
    )
    item(
      'Multilayer PCB',
      layout ? layout.layers + ' layers · ' + layout.parts.length + ' parts' : 'Controller preview',
      'layoutTab'
    )
    item('Firmware', 'Power monitor script', 'monitorTab')
    item('Code', 'Telemetry worksheets', 'codeTab')
    item('Bench', 'Circuit and motion simulation', 'labTab')
    item('Flight', rows.length + ' recorded samples', 'flyTab')
    if (
      stats ||
      state.draft ||
      state.pending ||
      ['powerStatus', 'solver', 'console'].some((k) =>
        ['warn', 'error'].includes($(k).dataset.state)
      )
    ) {
      group('Review')
      if (state.draft)
        item('Prototype', 'Rebuild the text draft before checking schematic changes.', 'pcOpen')
      if (state.pending) item('Schematic', 'Continue the unfinished sheet.', 'analogTab')
      if (stats) {
        for (const [title, count, tab] of [
          ['Warnings', stats.warnings, 'Check'],
          ['Airwires', stats.air, 'Net'],
          ['Unassigned pins (' + stats.intentional + ' intentional)', stats.unassigned, 'Pins'],
        ]) {
          if (count)
            item(title, count + ' · Multilayer PCB', 'layoutTab', () => {
              const button = $('ml' + tab + 'Tab')
              if (button.getAttribute('aria-expanded') !== 'true') button.click()
            })
        }
      }
      for (const [k, title, id] of [
        ['powerStatus', 'Electrical', 'powerTab'],
        ['solver', 'Bench', 'labTab'],
        ['console', 'Code', 'codeTab'],
      ]) {
        if (['warn', 'error'].includes($(k).dataset.state))
          item(title, $(k).textContent.split('\n')[0].slice(0, 150), id)
      }
    }
    group('CAD assembly')
    parts.forEach((d, i) =>
      item(
        d.name,
        d.layoutLink
          ? 'Linked multilayer board'
          : d.boardId
            ? 'Prototype B' + d.boardId
            : 'Part ' + (i + 1),
        'modelTab',
        () => requestAnimationFrame(() => Designer.reviewSelection(i))
      )
    )
    if (!state.draft || state.pending) {
      group('Analog sheet · ' + sheet.parts.length)
      sheet.parts.forEach((d, i) =>
        item(d.ref, d.model || d.value, 'analogTab', () => $('seList').children[i]?.click())
      )
    }
    if (layout) {
      group('Multilayer PCB · ' + layout.parts.length)
      for (const d of layout.parts) {
        const nets = [...new Set(Object.values(d.nets))]
        item(
          d.ref,
          d.value + ' · ' + nets.length + ' nets',
          'layoutTab',
          () => LayoutDesk.locate(d.ref),
          [d.kind, ...nets].join(' ')
        )
      }
    }
    $('docFoot').textContent =
      $('saved').textContent +
      (stats
        ? ' · Multilayer · ' +
          stats.warnings +
          ' warnings · ' +
          stats.air +
          ' airwires · ' +
          stats.unassigned +
          ' open pins, ' +
          (stats.unassigned - stats.intentional) +
          ' to review'
        : ' · Multilayer preview is outside the saved project')
    find.oninput = () => {
      const q = find.value.trim().toLowerCase()
      for (const group of list.children) {
        for (const a of group.querySelectorAll('button')) a.hidden = !a.dataset.search.includes(q)
        group.hidden = !group.querySelector('button:not([hidden])')
      }
      $('docEmpty').hidden = !!list.querySelector('button:not([hidden])')
    }
    $('docEmpty').hidden = true
    find.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        list.querySelector('button:not([hidden])')?.click()
      }
    }
    tree.showModal()
    list.scrollTop = 0
  }
  $('treeTab').onclick = explore
  $('docClose').onclick = () => tree.close()
  tree.addEventListener('keydown', (e) => e.stopPropagation())
  sync()
  return { monitor, syncClosed }
})()
