'use strict'
globalThis.LayoutDesk = (() => {
  const L = Layout,
    $ = (s) => document.getElementById('ml' + s),
    desk = $('Desk'),
    c = $('Canvas'),
    ctx = c.getContext('2d'),
    copy = structuredClone
  const el = (par, type, text = '') => {
    let a = document.createElement(type)
    a.textContent = text
    par.append(a)
    return a
  }
  const btn = (par, s, f, active = false) => {
    let a = el(par, 'button', s)
    a.onclick = f
    a.setAttribute('aria-pressed', active)
    return a
  }
  const xy = (p) => [p.x, p.y],
    coords = ([x, y]) => ({ x, y })
  let saved,
    b,
    undo = [],
    redo = [],
    sel,
    mode,
    layer,
    tab = null,
    scale = 12,
    ox = 0,
    oy = 0,
    drag,
    cursor,
    path = [],
    pp,
    planes,
    check,
    placing,
    catalog,
    options
  const color = (l) =>
    l === 'F.Cu'
      ? '#ea796d'
      : l === 'B.Cu'
        ? '#66cbbd'
        : ['#d8bf68', '#bc9de7', '#85c680', '#ed9cb3', '#a1cadd', '#efac7b'][+l[2] - 1]
  const icons = {
    select: 'M4 3l14 9-7 1-4 6Z',
    route: 'M6 16h3l6-11h2 M2 14h4v4H2z M17 3h4v4h-4z',
    via: 'M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M14 11a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    edge: 'M3 4h11l5 5v9H3z M12 4v7h7',
    hole: 'M18 11a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M1 11h6m8 0h6M11 1v6m0 8v6',
    pan: 'M2 11h18M11 2v18M5 8l-3 3 3 3m12-6 3 3-3 3M8 5l3-3 3 3M8 17l3 3 3-3',
    mlRotate: 'M4 10a7 7 0 1 1 3 7M4 4v6h6',
    mlRemove: 'M4 6h14M8 6V3h6v3M6 6l1 13h8l1-13M10 9v7m2-7v7',
    mlUndo: 'M8 4L3 9l5 5M4 9h9a6 6 0 0 1 6 6v3',
    mlRedo: 'M14 4l5 5-5 5M18 9H9a6 6 0 0 0-6 6v3',
    mlFit: 'M3 9V3h6m4 0h6v6m0 4v6h-6M9 19H3v-6',
  }
  for (const a of desk.querySelectorAll('.mlTools button')) {
    const d = icons[a.dataset.mode || a.id]
    if (!d) continue
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 22 22')
    svg.setAttribute('aria-hidden', 'true')
    const path = document.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('d', d)
    svg.append(path)
    a.title = a.textContent
    a.setAttribute('aria-label', a.title)
    a.replaceChildren(svg)
    el(a, 'span', a.title)
  }
  function panel(name) {
    desk.dataset.panel = name
    for (const button of desk.querySelectorAll('[data-panel]'))
      button.setAttribute('aria-pressed', button.dataset.panel === name)
  }
  for (const button of desk.querySelectorAll('[data-panel]'))
    button.onclick = () => panel(button.dataset.panel)
  function filter() {
    const q = $('Filter').value.trim().toLowerCase()
    for (const a of $('Parts').children) a.hidden = !a.textContent.toLowerCase().includes(q)
  }
  $('Filter').oninput = filter
  const compact = matchMedia('(max-width: 950px)')
  const readingZoom = () => (compact.matches ? 1 : 1.2)
  let view = 'pcb',
    probe = '',
    wireStart = null,
    paperZoom = readingZoom(),
    checkpoint = null,
    checkpointName = '',
    cadIndex = 0
  const paper = $('Paper')
  const chip = () => (sel?.key === 'parts' ? sel.i : cadIndex)
  function pickChip(i) {
    cadIndex = i
    sel = { key: 'parts', i }
    if (b) props()
  }
  function probeNet(net) {
    probe = net
    if (net) {
      $('Net').value = net
      path = []
    }
    endpoints()
    draw()
  }
  function endpoints() {
    const names = BoardData.names(b)
    if (!names.includes(probe)) probe = ''
    $('Probe').replaceChildren(new Option('Find a net…', ''), ...names.map((n) => new Option(n, n)))
    $('Probe').value = probe
    $('Rename').disabled = !probe
    const box = $('Ends')
    box.replaceChildren()
    if (probe)
      for (const [i, p] of b.parts.entries())
        for (const [n, net] of Object.entries(p.nets)) {
          if (net !== probe) continue
          btn(box, p.ref + '.' + n + '  ' + (L.library(b, p).pins[n] || ''), () => jump(i, n))
        }
  }
  function jump(i, n) {
    if (view !== 'sheet') switchView('pcb')
    select('parts', i, true)
    if (view === 'pcb') {
      const p = pp.find((p) => p.ref === b.parts[i].ref && p.n === n)
      if (p) {
        focus(xy(p))
        draw()
      }
    }
  }
  $('Probe').onchange = () => probeNet($('Probe').value)
  $('Rename').onclick = () => {
    const next = prompt('Rename this net on all pins, tracks, vias and pours.', probe)?.trim()
    if (!next || next === probe) return
    const old = b
    edit((d) => BoardData.rename(d, probe, next))
    if (b !== old) probeNet(next)
  }
  function switchView(v) {
    discard()
    view = v
    desk.dataset.view = v
    for (const [id, name] of [
      ['Schematic', 'sheet'],
      ['BoardView', 'pcb'],
      ['Netlist', 'netlist'],
      ['Delta', 'delta'],
    ])
      $(id).setAttribute('aria-pressed', name === v)
    for (const a of desk.querySelectorAll('[data-doc="circuitTab"],[data-doc="layoutTab"]'))
      a.setAttribute('aria-pressed', a.dataset.doc === (v === 'sheet' ? 'circuitTab' : 'layoutTab'))
    $('Place').textContent = v === 'sheet' ? 'Place symbol' : 'Place on board'
    c.hidden = v !== 'pcb'
    paper.hidden = v === 'pcb'
    const fitLabel = v === 'sheet' ? 'Toggle full sheet width and readable symbol size' : 'Fit'
    $('Fit').title = fitLabel
    $('Fit').setAttribute('aria-label', fitLabel)
    if (v !== 'pcb' && sel?.key !== 'parts') sel = null
    tool('select', false)
    if (!b) return
    props()
    if (v === 'pcb') {
      if (!scale || !lastSize) fit(false)
      if (sel?.key === 'parts') focus(xy(b.parts[sel.i]))
    }
    draw()
    if (view === 'sheet' && !sel && b.parts.length) showSymbol(b.parts[0])
    else reveal()
  }
  function showSymbol(part) {
    const handle = paper.querySelector('[data-ref="' + CSS.escape(part.ref) + '"] .handle')
    if (!handle) return
    const box = handle.getBoundingClientRect()
    const viewport = paper.getBoundingClientRect()
    paper.scrollBy(
      box.left + box.width / 2 - viewport.left - viewport.width / 2,
      box.top - viewport.top - 18
    )
  }
  function reveal() {
    if (view === 'sheet' && sel?.key === 'parts') {
      const p = b.parts[sel.i]
      if (p)
        paper
          .querySelector('[data-ref="' + CSS.escape(p.ref) + '"]')
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }
  $('Schematic').onclick = () => document.getElementById('circuitTab').click()
  $('BoardView').onclick = () => document.getElementById('layoutTab').click()
  $('Netlist').onclick = () => switchView('netlist')
  $('Delta').onclick = () => switchView('delta')
  $('Wire').onclick = () => tool(mode === 'wire' ? 'select' : 'wire')
  $('Arrange').onclick = () => edit((n) => NetSheet.arrange(n, true))
  $('Analog').onclick = () => {
    desk.close()
    document.getElementById('sheetOpen').click()
  }
  function onPin(i, n) {
    const net = b.parts[i].nets[n]
    if (mode === 'wire') {
      if (!wireStart) {
        wireStart = [i, n]
        draw()
        return
      }
      const previous = b
      let joined
      edit((d) => (joined = BoardData.wire(d, wireStart, [i, n])))
      wireStart = null
      if (previous !== b) probeNet(joined)
      else draw()
    } else {
      select('parts', i)
      probeNet(net || '')
      const field = $('Props').querySelector('[data-port="' + n + '"]')
      if (field) {
        field.scrollIntoView({ block: 'nearest' })
        field.classList.add('pinFocus')
      }
    }
  }
  function paperView() {
    $('Touch').hidden = true
    if (view === 'sheet') {
      $('Wire').setAttribute('aria-pressed', mode === 'wire')
      $('Hint').textContent =
        mode === 'place'
          ? 'Click empty paper to place ' + placing.name
          : mode === 'wire'
            ? wireStart
              ? 'Choose the second pin. Esc cancels.'
              : 'Click two pins to connect them.'
            : 'Drag a title to move a symbol. Select a pin to trace its net.'
      NetSheet.render(paper, b, {
        zoom: paperZoom,
        selected: sel?.key === 'parts' ? sel.i : -1,
        net: probe,
        start: wireStart,
        pin: onPin,
        select: (i) => select('parts', i),
        move: (i, point) =>
          edit((d) => {
            d.parts[i].symbol = point
            sel = { key: 'parts', i }
          }),
        blank: (x, y) => {
          if (mode !== 'place') {
            wireStart = null
            select(null, -1)
            return
          }
          const { name, k, id } = placing
          edit((d) => {
            if (id && !d.custom.some((a) => a.id === id)) d.custom.push(copy(k))
            const xs = d.outline.map((p) => p[0]),
              ys = d.outline.map((p) => p[1])
            const pos = d.parts.length
            const part = L.place(
              d,
              id || name,
              L.round(Math.min(...xs) + 5 + (pos % 4) * 9),
              L.round(Math.min(...ys) + 5 + Math.floor(pos / 4) * 9),
              {},
              name
            )
            part.symbol = [Math.max(0, Math.round(x) - 190), Math.max(0, Math.round(y) - 20)]
            sel = { key: 'parts', i: pos }
          })
          tool('select')
          message('Check the suggested footprint position and routing in PCB.')
        },
      })
      return
    }
    const prev = paper.scrollTop
    paper.replaceChildren()
    const bar = el(paper, 'div')
    bar.className = 'dataTools'
    const table = el(paper, 'table')
    function row(cells, head = false) {
      const tr = el(table, 'tr')
      for (const value of cells) el(tr, head ? 'th' : 'td', value)
      return tr
    }
    if (view === 'netlist') {
      const data = BoardData.netlist(b, L.library)
      $('Hint').textContent = 'Select a row to locate the pin on the schematic.'
      el(bar, 'b', data.nets.length + ' nets · ' + data.components.length + ' components')
      btn(bar, 'Export JSON', () => downloadText('netlist.json', JSON.stringify(data, null, 2)))
      row(['Net', 'Ref', 'Pin', 'Signal', 'Footprint'], true)
      const items = data.components.flatMap((d, i) =>
        d.pins.map((p) => ({ ...p, i, ref: d.ref, fp: d.footprint }))
      )
      for (const p of items.sort((a, b) => (a.net || '~').localeCompare(b.net || '~'))) {
        if (probe && p.net !== probe) continue
        const tr = row([p.net || p.intent || 'Unassigned', p.ref, p.pin, p.signal, p.fp])
        tr.onclick = () => {
          switchView('sheet')
          onPin(p.i, p.pin)
          reveal()
        }
      }
      if (probe) btn(bar, 'Show all', () => probeNet(''))
    } else {
      $('Hint').textContent =
        'Compare against a named project snapshot. Physical routing stays fixed after pin changes.'
      const changes = checkpoint ? BoardData.compare(checkpoint, b) : []
      el(
        bar,
        'b',
        checkpoint ? checkpointName + ' · ' + changes.length + ' changes' : 'No baseline yet'
      )
      btn(bar, 'Set baseline', () => {
        const name = prompt(
          'Name this baseline. It replaces the previous baseline.',
          'Rev A'
        )?.trim()
        if (!name || name.length > 64) return
        action(() => {
          if (!saved) commit(b, false)
          checkpoint = copy(b)
          checkpointName = name
          draw()
          window.flushWorkspace?.()
        })
      })
      if (checkpoint) {
        btn(bar, 'Export diff', () =>
          downloadText(
            'changes.json',
            JSON.stringify({ baseline: checkpointName, changes }, null, 2)
          )
        )
        btn(bar, 'Restore', () => replace(copy(checkpoint)))
        row(['Reference', 'Field', 'Before', 'Current'], true)
        const show = (x) =>
          x == null ? '∅' : typeof x === 'object' ? JSON.stringify(x) : String(x)
        for (const d of changes) {
          const tr = row([d.ref, d.field, show(d.before), show(d.after)])
          const i = b.parts.findIndex((p) => p.uid === d.uid)
          if (i >= 0)
            tr.onclick = () => {
              switchView('pcb')
              select('parts', i, true)
            }
        }
      }
    }
    paper.scrollTop = prev
  }
  function inspector(parent, refresh) {
    const board = saved
    if (!board) return
    if (!b) {
      b = saved
      check = L.inspect(b)
      layer = 'F.Cu'
      mode = 'select'
      $('Net').value = 'GND'
      render()
      search()
    }
    const box = el(parent, 'div')
    box.id = 'cadBoardParts'
    el(box, 'strong', 'Board coordinates · mm')
    const list = el(box, 'select')
    list.setAttribute('aria-label', 'PCB component')
    for (const [i, d] of board.parts.entries()) list.add(new Option(d.ref + ' · ' + d.value, i))
    const i = board.parts[chip()] ? chip() : 0
    list.value = i
    list.onchange = () => {
      pickChip(+list.value)
      refresh()
    }
    function number(title, value, fn) {
      const input = el(el(box, 'label', title), 'input')
      input.type = 'number'
      input.step = 'any'
      input.value = value
      input.onchange = () => {
        const v = input.valueAsNumber
        input.value = value
        edit((d) => fn(d, v))
        if (board === saved) el(box, 'p', $('Message').textContent)
      }
    }
    number('PCB thickness', board.thickness, (d, v) => (d.thickness = v))
    const part = board.parts[i]
    if (part) {
      for (const field of part.model3d ? ['x', 'y'] : ['x', 'y', 'height'])
        number(
          field.toUpperCase(),
          part[field] ??
            ((board.catalog !== false && L.model(part)?.z) || L.library(board, part).z),
          (d, v) => (d.parts[i][field] = v)
        )
      if (!part.model3d)
        el(
          box,
          'p',
          part.height == null && board.catalog !== false && L.model(part)
            ? 'KiCad reference · verify fit'
            : 'Package envelope · verify fit'
        )
      const file = el(box, 'input')
      file.type = 'file'
      file.accept = '.stp,.step'
      file.hidden = true
      const attach = btn(box, 'Attach STEP', () => file.click())
      file.onchange = async () => {
        const f = file.files[0]
        if (!f) return
        attach.disabled = true
        const info = el(box, 'p', 'Loading local STEP model…')
        try {
          const sha = Array.from(
            new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer())),
            (x) => x.toString(16).padStart(2, '0')
          ).join('')
          const meshes = await Designer.readPackage(f)
          if (board !== saved || !box.isConnected) throw Error('Selection changed. Retry.')
          const model3d = { ...BoardData.packageMesh(meshes, f.name), sha256: sha }
          edit((next) => (next.parts[i].model3d = model3d))
          if (saved === board) info.textContent = $('Message').textContent
        } catch (e) {
          info.textContent = e.message
        } finally {
          attach.disabled = false
        }
      }
      if (part.model3d) {
        el(box, 'p', 'Local STEP · ' + part.model3d.name + ' · centered XY, seated at Z=0')
        if (part.model3d.sha256) {
          const hash = el(box, 'p', 'Source SHA-256 ' + part.model3d.sha256)
          hash.style.cssText = 'grid-column:1/-1;overflow-wrap:anywhere'
          btn(box, 'Compare hash', () => {
            const given = prompt('Paste the SHA-256 supplied by the manufacturer')
            if (given)
              hash.textContent =
                (given.trim().toLowerCase() === part.model3d.sha256 ? 'Match · ' : 'Mismatch · ') +
                part.model3d.sha256
          })
        }
        btn(box, 'Remove STEP', () => edit((next) => delete next.parts[i].model3d))
      }
      btn(box, 'Rotate 90°', () => edit((d) => (d.parts[i].r = (d.parts[i].r + 1) % 4)))
      for (const [id, title] of [
        ['circuitTab', 'Schematic'],
        ['layoutTab', 'PCB'],
      ])
        btn(box, title, () => {
          pickChip(i)
          document.getElementById(id).click()
        })
      const nets = [...new Set(Object.values(part.nets))]
      if (nets.length) {
        const choose = el(box, 'select')
        choose.setAttribute('aria-label', 'Trace component net')
        choose.add(new Option('Trace a net…', ''))
        for (const name of nets) choose.add(new Option(name, name))
        choose.value = nets.includes(probe) ? probe : ''
        choose.onchange = () => {
          probeNet(choose.value)
          refresh()
        }
      }
      el(box, 'p', check.errors.length + ' warnings · ' + check.air.length + ' airwires')
    }
    btn(box, 'Undo board edit', () => travel(undo, redo)).disabled = !undo.length
  }

  // Keep the legacy simulator as an optional, explicitly bound subcircuit.
  // Only the original project can establish a binding, never an imported layout.
  let analog = null,
    bridging = false
  const asRef = (r) => (r[0] === 'V' ? 'J' + r.slice(1) : r)
  function fromAnalog(id, sheet, initial = false) {
    if (bridging || (!initial && analog?.id !== id)) return false
    const next = initial ? L.blank() : copy(saved)
    const refs = new Set(sheet.parts.map((p) => p.ref))
    const ids = initial ? [] : analog.ids
    next.parts = next.parts.filter(
      (p) => !ids.some(([ref, key]) => p.uid === key && !refs.has(ref))
    )
    const mapped = []
    for (const [i, d] of sheet.parts.entries()) {
      const kind = { R: 'R 0603', C: 'C 0603', V: 'JST SH 2', L: 'L 0805', D: 'D SOD123' }[d.ref[0]]
      const key = ids.find(([ref]) => ref === d.ref)?.[1]
      let p = key && next.parts.find((p) => p.uid === key)
      if (!p) {
        p = L.place(next, kind, 5 + (i % 5) * 7, 5 + Math.floor(i / 5) * 7)
        p.ref = asRef(d.ref)
      }
      p.value = d.model || d.value
      p.nets = d.ref[0] === 'D' ? { 1: d.b, 2: d.a } : { 1: d.a, 2: d.b }
      BoardData.identify(next)
      mapped.push([d.ref, p.uid])
    }
    bridging = true
    try {
      if (!b) {
        b = next
        layer = 'F.Cu'
        mode = 'select'
        $('Net').value = 'GND'
      }
      const link = { id, ids: mapped }
      const previous = analog
      analog = link
      try {
        commit(next, !initial)
      } catch (e) {
        analog = previous
        throw e
      }
      if (initial) {
        undo = []
        redo = []
        checkpoint = null
        checkpointName = ''
        sel = null
        lastSize = null
        layer = 'F.Cu'
        tab = null
        probe = ''
        render()
      }
      return true
    } finally {
      bridging = false
    }
  }
  function writeAnalog(next) {
    if (bridging || !analog) return
    const state = ProjectBoards.sheetState()
    if (state.id !== analog.id || state.draft)
      throw Error('Return to the linked analog board and finish its draft, or unlink it first.')
    const sheet = state.sheet
    for (const [ref, key] of analog.ids) {
      const p = next.parts.find((d) => d.uid === key),
        d = sheet.parts.find((a) => a.ref === ref)
      if (!p || !d || p.ref !== asRef(ref))
        throw Error('Delete or rename a linked device in the analog sheet, or unlink first.')
      if (d.model && d.model !== p.value)
        throw Error('Change this diode model on the analog sheet.')
      if (!d.model) d.value = p.value
      d.a = p.nets[ref[0] === 'D' ? 2 : 1] || ''
      d.b = p.nets[ref[0] === 'D' ? 1 : 2] || ''
    }
    const net = SheetDesign.netlist(sheet)
    if (net === state.net) return
    ProjectBoards.checkSheet(sheet)
    return () => {
      bridging = true
      try {
        ProjectBoards.updateSheet(state.id, sheet, true)
      } finally {
        bridging = false
      }
    }
  }
  function bindAnalog() {
    const state = ProjectBoards.sheetState()
    if (state.draft || state.pending) throw Error('Finish the active analog sheet first.')
    if (
      saved &&
      !confirm(
        'Replace the linked layout with this analog board? Export your current layout first. This resets board history and baseline.'
      )
    )
      return
    SheetDesign.netlist(state.sheet)
    fromAnalog(state.id, state.sheet, true)
    document.getElementById('sheetDesk').close()
    document.getElementById('circuitTab').click()
    search()
  }
  $('Unlink').onclick = () => {
    if (!confirm('Stop reflecting analog edits? Both designs will be retained.')) return
    analog = null
    render()
    message('Analog link removed.')
  }

  function message(s, bad = false) {
    $('Message').textContent = s
    $('Message').classList.toggle('bad', bad)
  }
  function action(fn) {
    try {
      fn()
    } catch (e) {
      message(e.message, true)
    }
  }
  function commit(next, history = true, note = '') {
    BoardData.identify(next)
    NetSheet.arrange(next)
    L.validate(next)
    const test = L.inspect(next)
    const update = writeAnalog(next)
    const previous = [b, saved, check]
    b = saved = next
    check = test
    try {
      Designer.syncLayout(next)
      update?.()
    } catch (e) {
      ;[b, saved, check] = previous
      throw e
    }
    wireStart = null
    if (history) {
      undo.push(previous[0])
      if (undo.length > 40) undo.shift()
      redo = []
    }
    b = next
    saved = b
    check = test
    window.MoveCoach?.board(b, check, openCount(b))
    queueOutput()
    message(Designer.layoutPreview() || 'Layout updated · CAD linked' + note)
    render()
  }
  function edit(fn) {
    action(() => {
      const next = copy(b)
      const old = sel
      try {
        fn(next)
        for (const d of next.parts) if (d.openPins) for (const n in d.nets) delete d.openPins[n]
        commit(next, true, L.follow(b, next))
      } catch (e) {
        sel = old
        throw e
      }
    })
  }
  function travel(stack, other) {
    if (!stack.length) return
    action(() => {
      let prev = b
      sel = null
      tool('select')
      commit(stack.at(-1), false)
      stack.pop()
      other.push(prev)
      buttons()
    })
  }
  function replace(next) {
    if (
      saved &&
      !confirm('Replace the current multilayer layout? Undo is available during this session.')
    )
      return
    action(() => {
      sel = null
      tool('select')
      commit(next)
      panel('Board')
      fit()
    })
  }
  function open(v = 'pcb') {
    if (typeof v !== 'string') v = 'pcb'
    if (desk.open) {
      switchView(v)
      return
    }
    if (b) {
      drag = null
      panel('Board')
      desk.showModal()
      switchView(v)
      return
    }
    b = saved || L.example()
    BoardData.identify(b)
    NetSheet.arrange(b)
    sel = null
    layer = 'F.Cu'
    mode = 'select'
    drag = null
    path = []
    undo = []
    redo = []
    check = L.inspect(b)
    window.MoveCoach?.board(b, check, openCount(b))
    $('Net').value = 'GND'
    tab = null
    $('Filter').value = ''
    panel('Board')
    desk.showModal()
    view = 'pcb'
    c.hidden = false
    paper.hidden = true
    render(false)
    switchView(v)
    search()
    message(
      saved
        ? 'Move a part to adjust eligible track ends. Check airwires after edits.'
        : 'Example only · Edit or view in CAD to attach to this project'
    )
  }
  function buttons() {
    $('Undo').disabled = !undo.length
    $('Redo').disabled = !redo.length
    for (const a of desk.querySelectorAll('[data-mode]'))
      a.setAttribute('aria-pressed', mode === a.dataset.mode)
    $('Remove').disabled = !sel
    $('Rotate').disabled = sel?.key !== 'parts'
    c.style.cursor = mode === 'pan' ? 'grab' : mode === 'select' ? 'default' : 'crosshair'
    $('Hint').textContent = {
      select:
        'Drag parts to move · R rotate · Wheel zoom · Right drag pan · Delete removes selection',
      route:
        'Start on a pad or via · Click bends · V drops via and switches side · Double-click ends · Esc cancels',
      pan: 'Drag to move the view. Fit restores the whole board.',
      via: 'Click to place a 0.6 mm through via with 0.3 mm drill on the active net',
      edge: 'Drag vertices · Click an edge to add a vertex · Delete selected vertex',
      hole: 'Click to place a mounting hole · Select to change its diameter',
      place: 'Click to place ' + placing?.name + ' · Esc cancels',
    }[mode]
    if (compact.matches) {
      const hint = {
        select: 'Tap a part to select it. Use Inspector to edit pins.',
        route: 'Tap a pad or via to start. Tap again to bend.',
        edge: 'Drag a vertex or tap an edge to insert one.',
        via: 'Tap to place a via on the active net.',
        hole: 'Tap to add a hole. Set its diameter in Inspector.',
        place: 'Tap to place ' + placing?.name,
      }[mode]
      if (hint) $('Hint').textContent = hint
    }
  }
  function tool(t, paint = true) {
    panel('Board')
    mode = t
    wireStart = null
    path = []
    drag = null
    buttons()
    if (paint) draw()
  }
  function stack() {
    const ls = L.layers(b)
    if (!ls.includes(layer)) layer = 'F.Cu'
    $('Stack').replaceChildren()
    $('Layer').replaceChildren()
    for (const l of ls) {
      $('Layer').add(new Option(l, l))
      let a = btn(
        $('Stack'),
        '',
        () => {
          if (layer !== l) path = []
          layer = l
          stack()
          draw()
        },
        l === layer
      )
      el(a, 'i').style.background = color(l)
      el(a, 'b', l)
      el(a, 'span', b.zones.find((z) => z.layer === l)?.net || '')
    }
    $('Active').style.setProperty('--copper', color(layer))
    $('Layer').value = layer
    $('Clear').disabled = !b.zones.some((z) => z.layer === layer)
  }
  let plan = null
  const setting = () => ({
    width: $('TraceW').valueAsNumber,
    gap: $('TraceS').valueAsNumber,
    h: $('Depth').valueAsNumber,
    t: $('Copper').valueAsNumber / 1000,
    er: $('Er').valueAsNumber,
  })
  let worker
  function stopField() {
    worker?.terminate()
    worker = null
    $('Field').hidden = true
    $('FieldStatus').textContent = ''
    $('FieldRun').disabled = false
    $('FieldFit').disabled = false
  }
  const buried = () => $('RouteLayer').value.startsWith('In')
  $('FieldRun').onclick = () => runField(false)
  $('FieldFit').onclick = () => runField(true)
  function runField(fit) {
    stopField()
    if (!estimate()) return
    const pair = !!$('Negative').value
    const options = { ...setting(), pair, inner: buried(), fit, target: $('TargetZ').valueAsNumber }
    const job = (worker = new Worker('field.js?v=66'))
    job.postMessage(options)
    $('FieldRun').disabled = true
    $('FieldFit').disabled = true
    $('FieldStatus').textContent = 'Solving two meshes…'
    job.onerror = () => {
      stopField()
      $('FieldStatus').textContent = 'Field worker unavailable'
    }
    job.onmessage = ({ data: m }) => {
      if (worker !== job) return
      stopField()
      if (m.error) {
        $('FieldStatus').textContent = m.error
        return
      }
      if (m.width) {
        discard()
        options.width = m.width
        $('TraceW').value = m.width
        estimate()
        draw()
      }
      $('FieldStatus').textContent =
        m.ohms.toFixed(2) +
        ' Ω ' +
        (pair ? 'differential' : 'single') +
        ' · εeff ' +
        m.effective.toFixed(3) +
        ' · mesh change ' +
        m.change.toFixed(2) +
        '%' +
        (m.change > 2 ? ' · check convergence' : '')
      const c = $('Field'),
        ctx = c.getContext('2d')
      c.hidden = false
      const scale = Math.min(
        c.width / 2 / ((pair ? options.gap / 2 : 0) + options.width + 2 * options.h),
        c.height / (options.h * (options.inner ? 2 : 3) + options.t)
      )
      ctx.fillStyle = '#151918'
      ctx.fillRect(0, 0, c.width, c.height)
      for (const sign of [-1, 1])
        for (let j = 0; j < m.ny - 1; j++)
          for (let i = 0; i < m.nx - 1; i++) {
            const voltage = m.v[j * m.nx + i]
            ctx.fillStyle =
              'hsl(' + (pair && sign < 0 ? 34 : 160) + ' 48% ' + (9 + voltage * 66) + '%)'
            ctx.fillRect(
              c.width / 2 + sign * m.xs[i] * scale,
              c.height - m.ys[j] * scale,
              sign * ((m.xs[i + 1] - m.xs[i]) * scale + 1),
              -(m.ys[j + 1] - m.ys[j]) * scale - 1
            )
          }
    }
  }

  function estimate() {
    $('Solve').disabled = buried()
    $('PlaneNote').textContent = buried()
      ? 'Symmetric stripline. Enter equal plane depths above and below.'
      : 'Microstrip. Enter actual distance to the continuous reference plane.'

    try {
      const options = setting()
      if (options.h >= b.thickness) throw Error('Plane depth must be less than board thickness.')
      if (buried()) {
        if (2 * options.h + options.t >= b.thickness) throw Error('Planes exceed board thickness.')
        $('Ohms').textContent = 'Inner layer · use field solver'
        return true
      }
      const z = TraceRouter.impedance(options)
      $('Ohms').textContent =
        z.single.toFixed(1) + ' Ω single · ' + z.pair.toFixed(1) + ' Ω differential'
      return true
    } catch (e) {
      $('Ohms').textContent = e.message
      return false
    }
  }
  function discard() {
    plan = null
    $('Candidate').hidden = true
  }
  function signals() {
    discard()
    stopField()
    const chosen = $('RouteLayer').value || b.traceStudy?.layer
    $('RouteLayer').replaceChildren(...L.layers(b).map((k) => new Option(k, k)))
    if (L.layers(b).includes(chosen)) $('RouteLayer').value = chosen
    $('Catalog').checked = b.catalog !== false
    const counts = new Map()
    for (const p of pp) if (p.net) counts.set(p.net, (counts.get(p.net) || 0) + 1)
    const names = [...counts.keys()]
      .filter((n) => counts.get(n) === 2 && !b.zones.some((z) => z.net === n))
      .sort()
    const old = $('Positive').value,
      mate = $('Negative').value
    for (const k of ['Positive', 'Negative'])
      $(k).replaceChildren(...names.map((n) => new Option(n, n)))
    $('Negative').prepend(new Option('Single trace', ''))
    $('Positive').value = names.includes(old)
      ? old
      : names.find((n) => /_D?P$/.test(n)) || names[0] || ''
    const auto = $('Positive').value.replace(/_DP$/, '_DM').replace(/_P$/, '_N')
    $('Negative').value = names.includes(old)
      ? mate
      : auto !== $('Positive').value && names.includes(auto)
        ? auto
        : ''
    $('Reason').textContent = names.length
      ? 'Only two-pad signals without a plane are listed.'
      : 'Assign one net to two pads, or load the example.'
    estimate()
  }
  $('Planner').onclick = () => {
    tool('select')
    panel('Inspector')
    $('Plan').open = true
    $('Plan').scrollIntoView({ block: 'nearest' })
  }
  $('Solve').onclick = () => {
    stopField()
    discard()
    try {
      const value = TraceRouter.solve(setting(), $('TargetZ').valueAsNumber, !!$('Negative').value)
      $('TraceW').value = value.toFixed(4)
      $('Reason').textContent = 'Calculated trace width. Confirm stackup and minimum feature size.'
      estimate()
    } catch (e) {
      $('Reason').textContent = e.message
    }
    draw()
  }
  $('Plan').oninput = () => {
    stopField()
    discard()
    estimate()
    draw()
  }
  $('Catalog').onchange = () => edit((n) => (n.catalog = $('Catalog').checked))
  $('Reject').onclick = () => {
    discard()
    draw()
  }
  $('Accept').onclick = () =>
    action(() => {
      if (!plan || plan.source !== b) throw Error('Preview the current board first.')
      sel = null
      commit(plan.board)
      message('Route applied · Undo available')
    })
  $('Coupon').onclick = () => {
    const prev = b
    replace(TraceRouter.coupon())
    if (b === prev) return
    $('Replace').checked = false
    $('TraceW').value = 0.15
    $('TraceS').value = 0.2
    estimate()
    $('Planner').click()
  }
  $('Preview').onclick = () => {
    discard()
    try {
      if (!estimate()) throw Error('Check the stackup values.')
      const names = [$('Positive').value, $('Negative').value].filter(Boolean)
      const result = TraceRouter.plan(b, {
        ...setting(),
        nets: names,
        layer: $('RouteLayer').value,
        replace: $('Replace').checked,
        step: +$('Pitch').value,
      })
      result.board.traceStudy = { ...setting(), nets: names, layer: $('RouteLayer').value }
      tool('select', false)
      layer = $('RouteLayer').value
      stack()
      plan = { ...result, source: b }
      const [p, q] = result.lengths
      $('Lengths').textContent =
        names.map((n, i) => n + ' ' + result.lengths[i].toFixed(3) + ' mm').join(' · ') +
        (q ? ' · Δ ' + Math.abs(p - q).toFixed(3) + ' mm' : '') +
        (result.vias.length ? ' · ' + result.vias.length + ' vias · planar only' : '') +
        (result.removed ? ' · replaces ' + result.removed + ' items' : '')
      $('Candidate').hidden = false
      $('Reason').textContent =
        'Dashed preview. Inspect fanout and length difference before applying.'
      fit()
    } catch (e) {
      $('Reason').textContent = e.message
      draw()
    }
  }
  function walk(p) {
    if (!$('Assist').checked || !path.length || L.dist(path.at(-1), p) < 0.0001) return extend(p)
    const width = +$('Width').value
    if (!Number.isFinite(width) || width < 0.15 || width > 3)
      throw Error('Use a width of 0.15 to 3 mm.')
    if (!L.inside(path.at(-1), b.outline) || !L.inside(p, b.outline))
      throw Error('Route inside the outline.')
    const clear = TraceRouter.obstacles(b, [$('Net').value], width, layer)
    const next = extend(p)
    if (next.slice(path.length).every((q, i) => clear(next[path.length - 1 + i], q))) return next
    return path.concat(TraceRouter.search(path.at(-1), p, clear, +$('Pitch').value).slice(1))
  }
  // Publish a dedicated copy. Never silently rewrite the source KiCad board.
  let output,
    writeTimer,
    writing = false,
    epoch = 0
  function disconnect() {
    epoch++
    clearTimeout(writeTimer)
    output = null
    $('Mirror').checked = false
    $('Mirror').disabled = true
  }
  $('Mirror').parentElement.hidden = !window.showSaveFilePicker
  $('Mirror').onchange = () => {
    if ($('Mirror').checked) queueOutput()
    else clearTimeout(writeTimer)
  }
  function queueOutput() {
    if (!$('Mirror').checked || !output) return
    clearTimeout(writeTimer)
    writeTimer = setTimeout(() => savePCB(true), 750)
  }
  $('SavePCB').onclick = () => savePCB(false)
  async function savePCB(auto) {
    if (writing) {
      if (auto) queueOutput()
      return
    }
    const id = epoch,
      source = b
    writing = true
    try {
      const text = L.file(b)
      if (!window.showSaveFilePicker) {
        downloadText('flighttrace.kicad_pcb', text)
        panel('Board')
        return
      }
      const handle =
        output?.handle ||
        (await window.showSaveFilePicker({ suggestedName: 'flighttrace.kicad_pcb' }))
      if (watch && (await handle.isSameEntry(watch.handle)))
        throw Error('Select a separate output file from the watched source.')
      const file = await handle.getFile()
      if (file.size > 12000000 || (await file.text()) !== (output?.text ?? ''))
        throw Error('Output changed. Sync stopped. Choose an empty file.')
      if (id !== epoch || (auto && !$('Mirror').checked)) return
      if (source !== b) {
        if (auto) return queueOutput()
        throw Error('Board changed. Save again.')
      }
      if (auto && output?.text === text) return
      const stream = await handle.createWritable()
      try {
        await stream.write(text)
        const latest = await handle.getFile()
        if (
          id !== epoch ||
          latest.lastModified !== file.lastModified ||
          latest.size !== file.size ||
          (auto && !$('Mirror').checked)
        )
          throw Error('Output changed during save. Stopped.')
        await stream.close()
      } catch (e) {
        await stream.abort().catch(() => {})
        throw e
      }
      if (id !== epoch) return
      output = { handle, text }
      $('Mirror').disabled = false
      if (!auto) panel('Board')
      message('Saved ' + file.name + ' · generated board only')
    } catch (e) {
      if (id === epoch && e.name !== 'AbortError') {
        disconnect()
        if (!auto) panel('Board')
        message(e.message, true)
      }
    } finally {
      writing = false
    }
  }
  function render(paint = true) {
    pp = L.pads(b)
    signals()
    planes = null
    $('Unlink').hidden = !analog
    $('Sync').textContent = analog
      ? 'Analog B' + analog.id + ' · CAD linked'
      : saved
        ? 'Project · CAD linked'
        : 'Example preview'
    const reduced = saved && Designer.layoutPreview?.()
    if (reduced) $('Sync').textContent = 'Reduced CAD preview'
    $('Sync').title = reduced || ''
    $('Layers').value = b.layers
    $('Thick').value = b.thickness
    $('Gap').value = b.clearance
    $('Count').textContent = ' · ' + b.parts.length
    $('Nets').replaceChildren(
      ...[...new Set([...pp, ...b.routes, ...b.vias, ...b.zones].map((p) => p.net).filter(Boolean))]
        .sort()
        .map((n) => new Option(n, n))
    )
    $('Parts').replaceChildren()
    b.parts.forEach((p, i) => {
      const a = btn($('Parts'), '', () => select('parts', i, true))
      el(a, 'b', p.ref)
      el(a, 'span', p.value)
    })
    filter()
    endpoints()
    const extent = (i) => {
      const values = b.outline.map((p) => p[i])
      return L.round(Math.max(...values) - Math.min(...values))
    }
    $('Size').textContent = extent(0) + ' × ' + extent(1) + ' mm · ' + b.layers + ' layers'
    stack()
    props()
    results()
    if (paint) draw()
  }
  function select(key, i, center = false) {
    sel = i >= 0 ? { key, i } : null
    if (sel && center) {
      tool('select')
      const d = b[key][i]
      focus(d.path?.[0] || xy(d))
    }
    props()
    if (sel?.key === 'parts') cadIndex = sel.i
    if (sel) $('Props').parentNode.scrollTop = 0
    draw()
    if (center) reveal()
  }
  function props() {
    const box = $('Props'),
      scroll = box.parentNode.scrollTop
    box.replaceChildren()
    const d = sel && b[sel.key][sel.i]
    if (!d) sel = null
    buttons()
    Array.from($('Parts').children).forEach((a, i) =>
      a.setAttribute('aria-pressed', sel?.key === 'parts' && sel.i === i)
    )
    $('Heading').textContent = d
      ? d.ref || { outline: 'Vertex', routes: 'Track', holes: 'Hole', vias: 'Via' }[sel.key]
      : 'Selection'
    if (!d) {
      el(box, 'p', 'Select a part to edit pin assignments. Coordinates and dimensions are in mm.')
      return
    }
    const { key, i } = sel
    if (key === 'routes') el(box, 'p', d.layer + ' · ' + lengthMm(d.path) + ' mm')

    function field(name, v, fn, net = false) {
      const input = el(el(box, 'label', name), 'input')
      if (net && key === 'parts') {
        input.dataset.port = name.split(' ')[0]
        input.placeholder = d.openPins?.[input.dataset.port] || ''
      }
      input.value = v
      if (typeof v === 'number') {
        input.type = 'number'
        input.step = 'any'
      }
      if (net) input.setAttribute('list', 'mlNets')
      input.onchange = () => {
        const value = input.type === 'number' ? input.valueAsNumber : input.value.trim()
        input.value = v
        edit((n) => fn(n[key][i], value))
      }
    }
    if (key === 'outline') {
      field('X', d[0], (a, v) => (a[0] = v))
      field('Y', d[1], (a, v) => (a[1] = v))
    } else
      for (const k of ['x', 'y', 'diameter', 'width', 'net', 'ref', 'value'])
        if (Object.hasOwn(d, k)) field(k, d[k], (a, v) => (a[k] = v), k === 'net')
    if (key === 'parts') {
      const k = L.library(b, d)
      el(box, 'p', k.fp + ' · ' + 90 * d.r + '°')
      const model = L.model(d)
      if (model) {
        const links = el(box, 'div')
        links.className = 'mlLinks'
        const anchor = (title, url) => {
          const a = el(links, 'a', title)
          a.href = url
          a.target = '_blank'
          a.rel = 'noopener noreferrer'
        }
        anchor(
          'KiCad STEP ↗',
          'https://gitlab.com/kicad/libraries/kicad-packages3D/-/raw/master/' + model.src
        )
        if (model.vendor) anchor('Manufacturer ↗', model.vendor)
        if (d.height != null)
          btn(box, 'Reset package height', () => edit((n) => delete n.parts[i].height))
      }
      if (!d.model3d)
        field(
          'Height',
          d.height ?? ((b.catalog !== false && model?.z) || k.z),
          (a, v) => (a.height = v)
        )
      if (k.pads.length > 4) {
        const details = el(box, 'details')
        el(details, 'summary', 'Assign multiple pins')
        el(
          details,
          'p',
          'One pin and net per line, e.g. 12 GND. Use - to clear a pin. Other pins stay unchanged.'
        )
        const area = el(details, 'textarea')
        area.rows = 5
        area.setAttribute('aria-label', 'Pin assignments')
        btn(details, 'Apply pin map', () =>
          edit((n) => {
            const next = n.parts[i],
              seen = new Set()
            for (const line of area.value.trim().split(/\r?\n/)) {
              const [num, net, extra] = line.trim().split(/[\s,]+/)
              if (
                extra ||
                seen.has(num) ||
                !k.pads.some((p) => p[0] === num) ||
                !(net === '-' || L.netOK(net))
              )
                throw Error('Check pin assignment ' + line)
              seen.add(num)
              if (net === '-') delete next.nets[num]
              else next.nets[num] = net
            }
          })
        )
      }
      const free = [...new Set(k.pads.map((p) => p[0]))].filter(
        (n) => /^\d+$/.test(n) && !d.nets[n]
      )
      if (free.length) {
        const details = el(box, 'details')
        el(details, 'summary', 'Open pin intent (' + free.length + ')')
        for (const n of free) {
          const choose = el(el(details, 'label', n + ' ' + (k.pins[n] || '')), 'select')
          choose.add(new Option('Review', ''))
          for (const v of ['NC', 'Unused I/O', 'Reserved']) choose.add(new Option(v, v))
          choose.value = d.openPins?.[n] || ''
          choose.onchange = () =>
            edit((next) => {
              const p = next.parts[i]
              if (choose.value) (p.openPins ??= {})[n] = choose.value
              else if (p.openPins) delete p.openPins[n]
            })
        }
      }
      el(box, 'h3', 'Pin / signal   ·   Net')
      for (const n of new Set(k.pads.map((p) => p[0])))
        field(
          n + ' ' + (k.pins[n] || ''),
          d.nets[n] || '',
          (a, v) => {
            if (v) a.nets[n] = v
            else delete a.nets[n]
          },
          true
        )
    }
    box.parentNode.scrollTop = scroll
  }
  function lengthMm(pts) {
    return pts.reduce((sum, p, i) => (i ? sum + L.dist(pts[i - 1], p) : sum), 0).toFixed(2)
  }
  const openCount = (board) =>
    board.parts.reduce(
      (count, d) => count + Object.keys(d.openPins || {}).filter((n) => !d.nets[n]).length,
      0
    )
  function results() {
    const intentional = openCount(b)
    const box = $('Results')
    box.replaceChildren()
    for (const [name, num] of [
      ['Check', check.errors.length],
      ['Net', check.air.length],
      ['Route', b.routes.length],
      ['Pins', check.unassigned - intentional],
    ]) {
      const a = $(name + 'Tab')
      a.setAttribute('aria-expanded', tab === name)
      a.setAttribute('aria-controls', 'mlResults')
      a.classList.toggle('warning', !!num && name !== 'Route')
      a.setAttribute('aria-pressed', tab === name)
      a.textContent =
        { Check: 'Warnings', Net: 'Airwires', Route: 'Tracks', Pins: 'Review' }[name] +
        ' ' +
        num +
        (name === 'Pins' && intentional ? ' · ' + intentional + ' open' : '')
    }
    $('Summary').textContent = pp.length + ' pads · ' + b.vias.length + ' vias'
    box.hidden = !tab
    if (!tab) return
    if (tab === 'Check') {
      for (const s of check.errors) el(box, 'p', s)
      if (!check.errors.length)
        el(
          box,
          'p',
          'No local clearance or single-pad warnings. Verify in KiCad before fabrication.'
        )
    } else if (tab === 'Pins') {
      if (intentional)
        el(
          box,
          'p',
          intentional + ' intentionally open. Review reserved pins against the datasheet.'
        )
      if (!check.unassigned) el(box, 'p', 'Every numbered pad has a net.')
      const seen = new Set()
      for (const p of pp)
        if (!p.net && p.n !== 'MP' && !seen.has(p.ref)) {
          seen.add(p.ref)
          btn(
            box,
            p.ref +
              '   ·   ' +
              pp
                .filter((q) => q.ref === p.ref && !q.net && q.n !== 'MP')
                .map(
                  (q) =>
                    q.n +
                    ' ' +
                    q.name +
                    ' (' +
                    (b.parts.find((d) => d.ref === q.ref).openPins?.[q.n] || 'Review') +
                    ')'
                )
                .join(', '),
            () =>
              select(
                'parts',
                b.parts.findIndex((d) => d.ref === p.ref),
                true
              )
          )
        }
    } else if (tab === 'Net') {
      for (const a of check.air)
        btn(
          box,
          a.net + '   ' + a.from.ref + '.' + a.from.n + ' → ' + a.to.ref + '.' + a.to.n,
          () => {
            layer = 'F.Cu'
            stack()
            $('Net').value = a.net
            focus(xy(a.from))
            tool('route')
          }
        )
      if (!check.air.length) el(box, 'p', 'No open airwires on assigned nets.')
    } else
      b.routes.forEach((t, i) =>
        btn(
          box,
          t.net +
            '   ·   ' +
            t.layer +
            '   ·   ' +
            t.width +
            ' mm wide   ·   ' +
            lengthMm(t.path) +
            ' mm long',
          () => {
            layer = t.layer
            stack()
            select('routes', i, true)
          }
        )
      )
  }
  function focus([x, y]) {
    ox = c.clientWidth / 2 - x * scale
    oy = c.clientHeight / 2 - y * scale
  }
  function fit(paint = true) {
    if (view !== 'pcb') {
      lastSize = null
      paper.scrollTo(0, 0)
      draw()
      return
    }
    const xs = b.outline.map((p) => p[0]),
      ys = b.outline.map((p) => p[1])
    scale =
      0.91 *
      Math.min(
        c.clientWidth / (Math.max(...xs) - Math.min(...xs)),
        c.clientHeight / (Math.max(...ys) - Math.min(...ys))
      )
    focus([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2])
    if (paint) draw()
  }
  function zoom(f, x = c.clientWidth / 2, y = c.clientHeight / 2) {
    const next = Math.max(0.1, Math.min(600, scale * f))
    ox = x - ((x - ox) * next) / scale
    oy = y - ((y - oy) * next) / scale
    scale = next
    draw()
  }
  function draw() {
    if (!desk.open || !scale) return
    if (view !== 'pcb') return paperView()
    $('Touch').hidden = !path.length
    if (!path.length && mode === 'route') buttons()
    const w = c.clientWidth,
      h = c.clientHeight,
      dpr = Math.min(2, devicePixelRatio)
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = w * dpr
      c.height = h * dpr
    }
    const g = ctx
    g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy)
    g.clearRect(-ox / scale, -oy / scale, w / scale, h / scale)
    const px = 1 / scale
    g.lineCap = g.lineJoin = 'round'
    function poly(p, close = false) {
      p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
      if (close) g.closePath()
    }
    function line(p, col, size = px) {
      g.beginPath()
      poly(p)
      g.strokeStyle = col
      g.lineWidth = size
      g.stroke()
    }
    function dot(x, y, r, col) {
      g.beginPath()
      g.arc(x, y, r, 0, 2 * Math.PI)
      g.fillStyle = col
      g.fill()
    }
    function label(x, y, s, size, col) {
      g.font = size + 'px monospace'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = col
      g.fillText(s, x, y)
    }
    planes ??= b.zones.map((z) => ({ ...z, polys: L.pour(b, z) }))
    const edge = b.outline.map((p, i) => (drag?.key === 'outline' && drag.i === i ? cursor : p))
    g.beginPath()
    poly(edge, true)
    g.fillStyle = '#2b3436'
    g.fill()
    g.strokeStyle = '#e3ded0'
    g.lineWidth = 1.4 * px
    g.stroke()
    let step = +$('Grid').value
    while (step * scale < 11) step *= 2
    g.fillStyle = '#ffffff39'
    for (let x = Math.ceil(-ox / scale / step) * step; x < (w - ox) / scale; x += step)
      for (let y = Math.ceil(-oy / scale / step) * step; y < (h - oy) / scale; y += step)
        g.fillRect(x, y, px, px)
    for (const l of [...L.layers(b).filter((a) => a !== layer), layer]) {
      if (l !== layer && $('Solo').checked) continue
      for (const z of planes)
        if (z.layer === l) {
          g.beginPath()
          z.polys.forEach((p) => poly(p, true))
          g.fillStyle = color(l)
          g.globalAlpha = l === layer ? 0.46 : 0.055
          g.fill('evenodd')
        }
      g.globalAlpha = l === layer ? 1 : 0.35
      b.routes.forEach((t, i) => {
        if (t.layer === l)
          line(
            t.path,
            t.net === probe ? '#ffe060' : sel?.key === 'routes' && sel.i === i ? 'white' : color(l),
            Math.max(px, t.width)
          )
      })
    }
    g.globalAlpha = 1
    const delta = (key, i) =>
      drag?.key === key && drag.i === i
        ? [cursor[0] - drag.start[0], cursor[1] - drag.start[1]]
        : [0, 0]
    const front = !$('Solo').checked || layer === 'F.Cu'
    if (front)
      b.parts.forEach((d, i) => {
        const k = L.library(b, d),
          [a, t] = delta('parts', i)
        g.save()
        g.translate(d.x + a, d.y + t)
        g.rotate((d.r * Math.PI) / 2)
        g.strokeStyle = sel?.key === 'parts' && sel.i === i ? '#fff' : '#a1abaa'
        g.lineWidth = px
        g.fillStyle = '#121618df'
        g.fillRect(-k.w / 2, -k.h / 2, k.w, k.h)
        g.strokeRect(-k.w / 2, -k.h / 2, k.w, k.h)
        const first = k.pads.find((p) => p[0] === '1')
        if (k.pads.length > 4 && first)
          dot(Math.sign(first[1]) * k.w * 0.35, Math.sign(first[2]) * k.h * 0.35, 0.15, 'white')
        g.restore()
      })
    if (front)
      for (const p of pp) {
        const [a, t] =
          drag?.key === 'parts' && b.parts[drag.i].ref === p.ref ? delta('parts', drag.i) : [0, 0]
        g.fillStyle =
          p.net && probe === p.net
            ? '#ffe060'
            : p.net && p.net === $('Net').value
              ? '#fff7d3'
              : '#dbb981'
        g.fillRect(p.x + a - p.w / 2, p.y + t - p.h / 2, p.w, p.h)
        if (Math.min(p.w, p.h) * scale > 14)
          label(p.x + a, p.y + t, p.n, Math.min(11 * px, p.w * 0.39), '#24282a')
      }
    if (front)
      b.parts.forEach((d, i) => {
        const k = L.library(b, d),
          [a, t] = delta('parts', i)
        if (k.w * scale > 18 || (sel?.key === 'parts' && sel.i === i))
          label(d.x + a, d.y + t, d.ref, Math.min(13 * px, k.w * 0.4), '#fff')
      })
    for (const key of ['vias', 'holes'])
      b[key].forEach((p, i) => {
        const [a, t] = delta(key, i)
        dot(
          p.x + a,
          p.y + t,
          p.diameter ? p.diameter / 2 + px : 0.3,
          sel?.key === key && sel.i === i ? 'white' : '#cdb081'
        )
        dot(p.x + a, p.y + t, p.diameter ? p.diameter / 2 : 0.15, '#0e1213')
      })
    if ($('Air').checked) for (const a of check.air) line([xy(a.from), xy(a.to)], '#e6ffb5b3')
    if (mode === 'edge')
      edge.forEach(([x, y], i) => dot(x, y, 5 * px, sel?.i === i ? '#ef8851' : 'white'))
    if (plan) {
      g.setLineDash([7 * px, 3 * px])
      for (const t of plan.escapes) line(t.path, '#ffffff', Math.max(2 * px, t.width))
      for (const v of plan.vias) dot(v.x, v.y, 0.3, '#ffcc70')
      plan.routes.forEach((r, i) =>
        line(r.path, i ? '#fff28c' : '#64ffe0', Math.max(2 * px, r.width))
      )
      g.setLineDash([])
    }
    if (path.length && cursor) {
      const preview = extend(cursor)
      line(preview, color(layer), +$('Width').value || 0.15)
      $('Hint').textContent =
        $('Net').value +
        ' · ' +
        lengthMm(preview) +
        ' mm · ' +
        layer +
        (compact.matches ? '' : ' · V for via · Esc cancels')
    }
    if (mode === 'place' && cursor) {
      const k = placing.k
      g.strokeStyle = 'white'
      g.lineWidth = px
      g.strokeRect(cursor[0] - k.w / 2, cursor[1] - k.h / 2, k.w, k.h)
    }
  }
  function point(e) {
    const r = c.getBoundingClientRect()
    return [(e.clientX - r.left - ox) / scale, (e.clientY - r.top - oy) / scale]
  }
  function snap(p) {
    const s = +$('Grid').value
    return p.map((v) => L.round(Math.round(v / s) * s))
  }
  function target([x, y]) {
    return (
      b.vias.find((d) => L.dist(xy(d), [x, y]) < 0.31) ||
      (layer === 'F.Cu' &&
        pp.find((p) => Math.abs(p.x - x) <= p.w / 2 && Math.abs(p.y - y) <= p.h / 2))
    )
  }
  function extend(p) {
    const pts = path.slice()
    if (pts.length) {
      const [x, y] = pts.at(-1),
        dx = p[0] - x,
        dy = p[1] - y,
        diagonal = Math.min(Math.abs(dx), Math.abs(dy))
      if ($('Angle').checked && diagonal > 0.0001 && Math.abs(Math.abs(dx) - Math.abs(dy)) > 0.0001)
        pts.push([L.round(x + Math.sign(dx) * diagonal), L.round(y + Math.sign(dy) * diagonal)])
    }
    if (!pts.length || L.dist(pts.at(-1), p) > 0.0001) pts.push(p)
    return pts
  }
  function finish(p, via = false) {
    const net = $('Net').value,
      width = +$('Width').value
    if (!L.netOK(net)) return message('Choose the active net first', true)
    let pts
    try {
      pts = walk(p)
    } catch (e) {
      message(e.message, true)
      return
    }
    if (pts.length > 1 || via) {
      const before = b
      edit((n) => {
        if (pts.length > 1) n.routes.push({ net, width, layer, path: pts })
        if (via) n.vias.push({ ...coords(p), net })
      })
      if (before === b) return
    }
    path = via ? [p] : []
    buttons()
    if (via) {
      layer = layer === 'F.Cu' ? 'B.Cu' : 'F.Cu'
      stack()
    }
    draw()
  }
  let frame = 0,
    pinch
  function schedulePaint() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        draw()
      })
  }
  const touches = new Map()
  const gesture = () => {
    const [a, z] = [...touches.values()],
      rect = c.getBoundingClientRect()
    return {
      x: (a[0] + z[0]) / 2 - rect.left,
      y: (a[1] + z[1]) / 2 - rect.top,
      d: Math.max(1, L.dist(a, z)),
    }
  }
  let pendingTap
  c.onpointerdown = (e) => {
    e.preventDefault()
    c.setPointerCapture(e.pointerId)
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, [e.clientX, e.clientY])
      if (touches.size >= 2) {
        drag = null
        pendingTap = null
        pinch = gesture()
        return
      }
      if (!['select', 'pan'].includes(mode)) {
        pendingTap = e.pointerId
        return
      }
    }
    begin(e)
  }
  function begin(e) {
    const p = point(e)
    cursor = snap(p)
    c.focus({ preventScroll: true })
    if (e.button || mode === 'pan') {
      drag = { pan: true, x: e.clientX, y: e.clientY, ox, oy }
      return
    }
    if (mode === 'place') {
      const { name, k, id } = placing
      edit((n) => {
        if (id && !n.custom.some((a) => a.id === id)) n.custom.push(copy(k))
        L.place(n, id || name, ...cursor, {}, name)
        sel = { key: 'parts', i: n.parts.length - 1 }
      })
      tool('select')
      return
    }
    if (mode === 'route') {
      const hit = target(p)
      if (hit && !hit.net) return message('Assign a net in Select before routing this pad', true)
      if (hit && path.length && hit.net !== $('Net').value)
        return message('Different net · ' + hit.net, true)
      if (hit) {
        $('Net').value = hit.net
        cursor = xy(hit)
      }
      if (!L.netOK($('Net').value)) return message('Choose an active net', true)
      if (path.length && hit) finish(cursor)
      else action(() => (path = walk(cursor)))
      draw()
      return
    }
    if (mode === 'hole' || mode === 'via') {
      const key = mode === 'via' ? 'vias' : 'holes'
      edit((n) => {
        n[key].push({
          ...coords(cursor),
          ...(mode === 'via' ? { net: $('Net').value } : { diameter: 3.2 }),
        })
        sel = { key, i: n[key].length - 1 }
      })
      return
    }
    function start(key, i) {
      select(key, i)
      drag = { key, i, start: cursor }
    }
    if (mode === 'edge') {
      let i = b.outline.findIndex((a) => L.dist(a, p) < 9 / scale)
      if (i >= 0) return start('outline', i)
      i = b.outline.findIndex(
        (a, j) => L.pointDist(p, a, b.outline[(j + 1) % b.outline.length]) < 8 / scale
      )
      if (i >= 0)
        edit((n) => {
          n.outline.splice(i + 1, 0, cursor)
          sel = { key: 'outline', i: i + 1 }
        })
      return
    }
    for (const key of ['holes', 'vias']) {
      const i = b[key].findIndex((d) => L.dist(xy(d), p) < (d.diameter / 2 || 0.3))
      if (i >= 0) return start(key, i)
    }
    const padHit = target(p)
    if (padHit?.net) probeNet(padHit.net)
    const i = b.parts.findLastIndex((d) => {
      const k = L.library(b, d)
      return (
        (Math.abs(p[0] - d.x) < (d.r % 2 ? k.h : k.w) / 2 &&
          Math.abs(p[1] - d.y) < (d.r % 2 ? k.w : k.h) / 2) ||
        padHit?.ref === d.ref
      )
    })
    if (i >= 0 && (!$('Solo').checked || layer === 'F.Cu')) return start('parts', i)
    select(
      'routes',
      b.routes.findIndex(
        (t) =>
          t.layer === layer &&
          t.path.some((a, j) => j && L.pointDist(p, a, t.path[j - 1]) < t.width / 2 + 4 / scale)
      )
    )
  }
  c.onpointermove = (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY])
    if (pinch) {
      const a = gesture(),
        s = Math.max(0.1, Math.min(600, (scale * a.d) / pinch.d))
      ox = a.x + ((ox - pinch.x) * s) / scale
      oy = a.y + ((oy - pinch.y) * s) / scale
      scale = s
      pinch = a
      schedulePaint()
      return
    }
    const p = point(e)
    cursor = snap(p)
    if (drag?.pan) {
      ox = drag.ox + e.clientX - drag.x
      oy = drag.oy + e.clientY - drag.y
    }
    const hit = target(p)
    if (mode === 'route' && hit) cursor = xy(hit)
    $('XY').textContent =
      (hit ? [hit.ref, hit.n, hit.name, hit.net].filter(Boolean).join(' ') + ' · ' : '') +
      cursor.join(', ') +
      ' mm'
    if (drag || mode === 'place' || path.length) schedulePaint()
  }
  c.onpointerup = (e) => {
    touches.delete(e.pointerId)
    if (pinch) {
      pinch = touches.size >= 2 ? gesture() : null
      return
    }
    if (pendingTap === e.pointerId) {
      pendingTap = null
      begin(e)
    }
    if (!drag) return
    const { key, i, start, pan, x, y } = drag
    drag = null
    if (pan) {
      if (mode !== 'pan' && Math.hypot(e.clientX - x, e.clientY - y) < 3) tool('select')
      return
    }
    cursor = snap(point(e))
    if (L.dist(start, cursor))
      edit((n) => {
        if (key === 'outline') n.outline[i] = cursor
        else {
          let d = n[key][i]
          d.x = L.round(d.x + cursor[0] - start[0])
          d.y = L.round(d.y + cursor[1] - start[1])
        }
      })
    draw()
  }
  c.onpointercancel = (e) => {
    touches.delete(e.pointerId)
    pinch = null
    pendingTap = null
    drag = null
    draw()
  }
  c.ondblclick = () => {
    if (mode === 'route' && path.length) finish(cursor)
  }
  c.oncontextmenu = (e) => e.preventDefault()
  c.onwheel = (e) => {
    e.preventDefault()
    zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.offsetX, e.offsetY)
  }
  for (const a of desk.querySelectorAll('[data-mode]')) a.onclick = () => tool(a.dataset.mode)
  $('Rotate').onclick = () =>
    edit((n) => {
      let d = n.parts[sel.i]
      d.r = (d.r + 1) % 4
    })
  $('Remove').onclick = () =>
    edit((n) => {
      n[sel.key].splice(sel.i, 1)
      sel = null
    })
  $('End').onclick = () => {
    if (path.length) finish(path.at(-1))
  }
  $('Drop').onclick = () => {
    if (path.length) finish(path.at(-1), true)
  }
  $('Cancel').onclick = () => tool('select')
  compact.onchange = () => {
    if (paperZoom === (compact.matches ? 1.2 : 1)) paperZoom = readingZoom()
    if (desk.open) {
      panel('Board')
      buttons()
      draw()
    }
  }
  $('Undo').onclick = () => travel(undo, redo)
  $('Redo').onclick = () => travel(redo, undo)
  function scalePaper(factor) {
    const x = paper.clientWidth / 2,
      y = paper.clientHeight / 2
    const next = Math.min(2, Math.max(0.2, paperZoom * factor))
    const ratio = next / paperZoom
    const left = (paper.scrollLeft + x) * ratio - x,
      top = (paper.scrollTop + y) * ratio - y
    paperZoom = next
    draw()
    paper.scrollTo(left, top)
  }
  $('In').onclick = () => (view === 'sheet' ? scalePaper(1.2) : zoom(1.35))
  $('Out').onclick = () => (view === 'sheet' ? scalePaper(1 / 1.2) : zoom(1 / 1.35))
  $('Fit').onclick = () => {
    if (view === 'sheet') {
      const width = paper.querySelector('svg')?.viewBox.baseVal.width || 1270
      const overview = Math.min(1, paper.clientWidth / width)
      const read = paperZoom === overview && b.parts.length
      paperZoom = read ? readingZoom() : overview
      draw()
      if (read) showSymbol(b.parts[sel?.key === 'parts' ? sel.i : 0])
      else paper.scrollTo(0, 0)
    } else fit()
  }
  $('Layer').onchange = () => {
    layer = $('Layer').value
    path = []
    stack()
    draw()
  }
  for (const id of ['Solo', 'Air', 'Grid', 'Net', 'Angle'])
    $(id).onchange = () => {
      if (id === 'Net') path = []
      draw()
    }
  for (const [id, k] of [
    ['Layers', 'layers'],
    ['Thick', 'thickness'],
    ['Gap', 'clearance'],
  ])
    $(id).onchange = () => {
      const v = +$(id).value
      $(id).value = b[k]
      edit((n) => (n[k] = v))
    }
  for (const id of ['Fill', 'Clear'])
    $(id).onclick = () =>
      edit((n) => {
        n.zones = n.zones.filter((z) => z.layer !== layer)
        if (id === 'Fill') n.zones.push({ layer, net: $('Net').value })
      })
  for (const t of ['Check', 'Net', 'Route', 'Pins'])
    $(t + 'Tab').onclick = () => {
      tab = tab === t ? null : t
      results()
    }
  desk.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'Escape' && plan) {
      e.preventDefault()
      discard()
      draw()
      return
    }
    if (e.key === 'Escape' && mode !== 'select') {
      e.preventDefault()
      tool('select')
      return
    }
    if (e.target.matches('input,select,textarea,[contenteditable]')) return
    if (e.ctrlKey || e.metaKey) {
      if (e.key.toLowerCase() === 'z') {
        e.preventDefault()
        $(e.shiftKey ? 'Redo' : 'Undo').click()
      }
      return
    }
    if (e.altKey) return
    if (e.key === 'Delete') $('Remove').click()
    if (e.key === 'r') $('Rotate').click()
    if (e.key === 'v' && path.length) finish(cursor, true)
  }
  async function data(name) {
    const a = await (await fetch('data/' + name + '.gz?v=66')).arrayBuffer()
    return new Response(
      new Uint8Array(a)[0] === 31
        ? new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))
        : a
    ).json()
  }
  async function load() {
    const [rows, fps] = await Promise.all([data('symbols'), data('footprints')])
    const symbols = new Map(rows.map((r) => [r[0], r])),
      all = new Map(fps)
    const list = []
    for (const [key, fp, pins, alias] of rows) {
      if (
        !/^(Package_(QFP|SO|DFN_QFN|LGA|SON|TO_SOT_SMD)|Resistor_SMD|Capacitor_SMD):[A-Za-z0-9_.+-]+$/.test(
          fp
        )
      )
        continue
      const raw = all.get(fp)?.filter((a) => a[0])
      if (
        !raw?.length ||
        !raw.every(
          ([n, s, x, y, w, h, r]) =>
            /^\w{1,16}$/.test(n) && ['rect', 'roundrect'].includes(s) && r % 90 === 0
        )
      )
        continue
      let pin = pins,
        parent = alias
      for (let j = 0; j < 6 && !pin.length && symbols.has(parent); j++)
        [, , pin, parent] = symbols.get(parent)
      if (!pin.length || !pin.every(([n]) => raw.some((a) => a[0] === n))) continue
      list.push({ key, fp, raw, pin })
    }
    return list
  }
  function convert({ key, fp, raw, pin }) {
    const pads = raw.map(([n, s, x, y, w, h, r]) => [n, x, y, r % 180 ? h : w, r % 180 ? w : h])
    const size = (i) => L.round(Math.max(...pads.map((p) => 2 * Math.abs(p[i]) + p[i + 2])))
    return {
      id: key,
      name: key.split(':')[1],
      k: {
        id: key,
        fp,
        pads,
        prefix: 'U',
        w: size(1),
        h: size(2),
        z: 1.2,
        pins: Object.fromEntries(pin.map(([n, name]) => [n, name])),
      },
    }
  }
  // Inspect exactly the package that Place will insert. Pins come from the
  // symbol and pads from its footprint. Several pads can share a pin number.
  const pinDialog = document.createElement('dialog')
  pinDialog.id = 'packageView'
  pinDialog.setAttribute('aria-labelledby', 'pkgTitle')
  pinDialog.innerHTML = `
    <div class="pkgTop"><div><h2 id="pkgTitle"></h2><p id="pkgName"></p></div><button id="pkgClose" type="button">Close</button></div>
    <div class="pkgView">
      <div class="pkgFigure">
        <div id="pkgBounds"></div>
        <svg id="pkgSketch" role="img" aria-label="Footprint, front copper, viewed from above"></svg>
        <output id="pkgInfo" aria-live="polite"></output>
      </div>
      <div class="pkgPins">
        <input type="search" aria-label="Filter signal or pad number" id="pkgFind" placeholder="Find signal or pad, e.g. VDD">
        <div id="pkgList" aria-label="Package pads"></div>
      </div>
    </div>
    <div class="pkgFoot"><span>Library geometry in mm. Check pin assignments and orientation against the manufacturer drawing.</span><button type="button" id="pkgPlace">Place component</button></div>`
  document.body.append(pinDialog)
  const pkg = (id) => pinDialog.querySelector('#pkg' + id)
  pinDialog.addEventListener('keydown', (e) => e.stopPropagation())
  pkg('Close').onclick = () => pinDialog.close()
  $('InspectPackage').onclick = () => {
    const item = options[$('Library').selectedIndex]
    if (!item) return
    const { pads, pins, fp } = item.k
    const sketch = pkg('Sketch'),
      list = pkg('List'),
      find = pkg('Find')
    const box = (axis) => [
      Math.min(...pads.map((p) => p[axis] - p[axis + 2] / 2)),
      Math.max(...pads.map((p) => p[axis] + p[axis + 2] / 2)),
    ]
    const [xmin, xmax] = box(1),
      [ymin, ymax] = box(2)
    const width = xmax - xmin,
      height = ymax - ymin,
      margin = Math.max(width, height) * 0.095
    pkg('Title').textContent = item.name
    pkg('Name').textContent = fp
    pkg('Bounds').textContent =
      'TOP    /    ' +
      pads.length +
      ' PADS    /    COPPER ' +
      L.round(width) +
      ' × ' +
      L.round(height) +
      ' mm'
    sketch.replaceChildren()
    sketch.setAttribute(
      'viewBox',
      [xmin - margin, ymin - margin, width + margin * 2, height + margin * 2].join(' ')
    )
    const draw = (tag, props) => {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [key, val] of Object.entries(props)) node.setAttribute(key, val)
      sketch.append(node)
      return node
    }
    for (const [x1, y1, x2, y2] of [
      [xmin - margin, 0, xmax + margin, 0],
      [0, ymin - margin, 0, ymax + margin],
    ]) {
      draw('line', { x1, y1, x2, y2, 'vector-effect': 'non-scaling-stroke' })
    }
    list.replaceChildren()
    find.value = ''
    let selected = -1
    const nodes = []
    const select = (i, scroll) => {
      if (selected >= 0) {
        nodes[selected].rect.classList.remove('picked')
        nodes[selected].row.setAttribute('aria-pressed', 'false')
      }
      selected = i
      if (i < 0) {
        pkg('Info').textContent = 'No matching pad'
        return
      }
      const [no, x, y, w, h] = pads[i]
      const { rect, row } = nodes[i]
      rect.classList.add('picked')
      row.setAttribute('aria-pressed', 'true')
      pkg('Info').textContent =
        'Pad ' +
        no +
        '   /   ' +
        (pins[no] || 'No signal label') +
        '   ·   X ' +
        L.round(x) +
        '   Y ' +
        L.round(y) +
        '   ·   ' +
        L.round(w) +
        ' × ' +
        L.round(h) +
        ' mm'
      if (scroll) row.scrollIntoView({ block: 'nearest' })
    }
    pads.forEach(([n, x, y, w, h], i) => {
      const rect = draw('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, 'data-pin': n })
      const title = document.createElementNS(rect.namespaceURI, 'title')
      title.textContent = n + ' ' + (pins[n] || '')
      rect.append(title)
      const row = btn(list, '', () => select(i, false))
      el(row, 'span', n)
      el(row, 'b', pins[n] || 'Unlabeled')
      nodes.push({ rect, row })
      rect.onclick = () => {
        if (row.hidden) {
          find.value = ''
          filter()
        }
        select(i, true)
      }
    })
    function filter() {
      const q = find.value.trim().toUpperCase()
      nodes.forEach(({ row, rect }, i) => {
        const no = pads[i][0]
        row.hidden =
          !!q &&
          q !== String(no).toUpperCase() &&
          !String(pins[no] || '')
            .toUpperCase()
            .includes(q)
        rect.classList.toggle('dim', row.hidden)
      })
      select(
        nodes.findIndex((n) => !n.row.hidden),
        false
      )
      list.scrollTop = 0
    }
    find.oninput = filter
    pkg('Place').onclick = () => {
      pinDialog.close()
      placing = item
      if (!['pcb', 'sheet'].includes(view)) switchView('pcb')
      tool('place')
    }
    pinDialog.showModal()
    filter()
  }
  function describe() {
    const item = options[$('Library').selectedIndex]
    $('InspectPackage').disabled = $('Place').disabled = !item
    $('LibInfo').textContent = item
      ? item.k.fp + ' · ' + item.k.pads.length + ' pads'
      : 'No compatible SMD match'
  }
  async function search() {
    const q = $('Find').value.trim().toLowerCase()
    let list = Object.entries(L.lib)
      .filter(([name, k]) => (name + ' ' + k.fp).toLowerCase().includes(q))
      .map(([name, k]) => ({ name, k }))
    function refresh() {
      options = list
      $('Library').replaceChildren(...list.map((a) => new Option(a.name, a.name)))
      $('Library').selectedIndex = list.length ? 0 : -1
      describe()
    }
    refresh()
    if (q.length < 2) return
    try {
      if (!list.length) $('LibInfo').textContent = 'Searching the KiCad library…'
      catalog ??= load()
      const all = await catalog
      if ($('Find').value.trim().toLowerCase() !== q) return
      list = list.concat(
        all
          .filter(
            (a) =>
              (a.key + ' ' + a.fp).toLowerCase().includes(q) &&
              !Object.hasOwn(L.lib, a.key.split(':')[1])
          )
          .slice(0, 150)
          .map(convert)
      )
      refresh()
    } catch {
      catalog = null
      describe()
      message('Extended library unavailable · Quick parts still available', true)
    }
  }
  $('Find').oninput = search
  $('Library').onchange = describe
  $('Place').onclick = () => {
    placing = options[$('Library').selectedIndex]
    if (!['pcb', 'sheet'].includes(view)) switchView('pcb')
    if (placing) tool('place')
  }
  $('Library').ondblclick = () => $('Place').click()
  $('New').onclick = () => replace(L.blank())
  $('Demo').onclick = () => replace(L.example())
  let watch
  function stopWatch() {
    clearInterval(watch?.timer)
    watch = null
    $('Watch').textContent = window.showOpenFilePicker ? 'Watch KiCad' : 'Import KiCad'
  }
  async function refreshFile(w) {
    if (
      w.busy ||
      !desk.open ||
      drag ||
      path.length ||
      document.hidden ||
      document.activeElement?.matches('input,textarea,select')
    )
      return
    w.busy = true
    try {
      const file = await w.handle.getFile()
      if (file.size > 12 * 1024 * 1024) throw Error('KiCad file exceeds 12 MiB')
      const text = await file.text()
      if (
        w !== watch ||
        text === w.text ||
        !desk.open ||
        drag ||
        path.length ||
        document.activeElement?.matches('input,textarea,select')
      )
        return
      if (w.base !== b) throw Error('Local board changed. Export your work before reconnecting.')
      const next = BoardLink.refresh(b, text, L)
      if (
        w.text === undefined &&
        !confirm(
          'Import matching positions, values, pad nets, straight tracks, through vias and pour net names? This replaces these fields. Board outline and zone geometry stay local.'
        )
      )
        return stopWatch()
      sel = null
      probe = ''
      commit(next)
      w.base = b
      w.text = text
      window.flushWorkspace?.()
      message(w.handle.once ? 'KiCad file imported' : 'KiCad refreshed · ' + file.name)
      if (w.handle.once) stopWatch()
    } catch (e) {
      if (w === watch) {
        stopWatch()
        message('Sync stopped · ' + e.message, true)
      }
    } finally {
      w.busy = false
    }
  }
  function connect(handle) {
    panel('Board')
    stopWatch()
    const w = (watch = { base: b, handle })
    $('Watch').textContent = 'Stop KiCad'
    if (!handle.once) w.timer = setInterval(() => refreshFile(w), 2000)
    refreshFile(w)
  }
  stopWatch()
  $('Watch').onclick = async () => {
    if (watch) {
      stopWatch()
      return message('KiCad watch stopped')
    }
    if (!window.showOpenFilePicker) return $('Incoming').click()
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [
          { description: 'KiCad PCB', accept: { 'application/octet-stream': ['.kicad_pcb'] } },
        ],
      })
      connect(handle)
    } catch (e) {
      if (e.name !== 'AbortError') $('Incoming').click()
    }
  }
  $('Incoming').onchange = () => {
    const file = $('Incoming').files[0]
    $('Incoming').value = ''
    if (file) connect({ once: true, getFile: () => file })
  }
  $('Load').onclick = () => $('File').click()
  $('File').onchange = async () => {
    let file = $('File').files[0]
    $('File').value = ''
    if (!file) return
    if (file.size > 1800000) return message('Maximum 1.8 MB', true)
    const s = await file.text()
    action(() => {
      const raw = JSON.parse(s)
      L.validate(raw)
      replace(raw)
    })
  }
  $('Export').onclick = () =>
    action(() => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(
        new Blob([Hardware.zip(L.files(b))], { type: 'application/zip' })
      )
      a.download = 'FlightTrace-layout.zip'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    })
  $('Cad').onclick = () =>
    action(() => {
      commit(b, false)
      desk.close()
      for (const id of ['sheetDesk', 'pcb']) document.getElementById(id).close()
      document.getElementById('modelTab').click()
      Designer.syncLayout(b, true)
    })
  $('Close').onclick = () => desk.close()
  for (const name of ['Power', 'Pcb', 'Sheet']) $(name).onclick = open
  let paperWidth
  new ResizeObserver(() => {
    if (!desk.open || view !== 'sheet' || !paper.clientWidth) return
    if (paperWidth && paperWidth !== paper.clientWidth) {
      draw()
      if (paperZoom === readingZoom() && b.parts.length)
        showSymbol(b.parts[sel?.key === 'parts' ? sel.i : 0])
    }
    paperWidth = paper.clientWidth
  }).observe(paper)
  let lastSize
  new ResizeObserver(() => {
    const w = c.clientWidth,
      h = c.clientHeight
    if (!desk.open || !w || !h) {
      return
    }
    if (lastSize && lastSize[0] === w) {
      oy += (h - lastSize[1]) / 2
      draw()
    } else fit()
    lastSize = [w, h]
  }).observe(c)
  return {
    open,
    currentBoard: () => copy(b),
    selectPart: (i) => select('parts', i, true),
    traced: () =>
      probe && saved
        ? new Set(saved.parts.flatMap((p, i) => (Object.values(p.nets).includes(probe) ? [i] : [])))
        : null,
    inspector,
    chip,
    pickChip,
    migrate() {
      try {
        const state = ProjectBoards.sheetState()
        if (!state.draft && !state.pending && state.sheet.parts.length) {
          ProjectBoards.checkSheet(state.sheet)
          fromAnalog(state.id, state.sheet, true)
        }
      } catch (e) {
        if (!saved) b = null
        message('Analog project kept separately. ' + e.message, true)
      }
    },
    bindAnalog,
    fromAnalog,
    link: () => analog || undefined,
    revision: () => (checkpoint ? { name: checkpointName, board: checkpoint } : undefined),
    save: () => saved || undefined,
    locate(ref) {
      open()
      const i = b.parts.findIndex((p) => p.ref === ref)
      if (i < 0) return
      $('Filter').value = ''
      filter()
      $('Solo').checked = false
      layer = 'F.Cu'
      stack()
      select('parts', i, true)
      $('Parts').children[i]?.scrollIntoView({ block: 'nearest' })
    },
    studyInput() {
      if (!desk.open || !b || buried())
        throw Error('Open Multilayer and select an outer trace layer first.')
      return {
        settings: setting(),
        target: $('TargetZ').valueAsNumber,
        pair: !!$('Negative').value,
        layer: $('RouteLayer').value,
        nets: [$('Positive').value, $('Negative').value],
        board: JSON.stringify(b),
      }
    },
    setStudyWidth(width) {
      $('TraceW').value = width
      $('Plan').oninput()
    },
    diagnostics() {
      if (!saved) return null
      const report = b === saved ? check : L.inspect(saved)
      return {
        warnings: report.errors.length,
        air: report.air.length,
        unassigned: report.unassigned,
        intentional: openCount(saved),
      }
    },
    restore(raw, revision, link) {
      stopWatch()
      disconnect()
      discard()
      analog = link || null
      checkpoint = revision?.board || null
      checkpointName = revision?.name || ''
      probe = ''
      wireStart = null
      sel = null
      cadIndex = 0
      undo = []
      redo = []
      tab = null
      view = 'pcb'
      paper.hidden = true
      c.hidden = false
      b = null
      lastSize = null
      saved = raw ? copy(raw) : null
      stopField()
      $('RouteLayer').replaceChildren()
      const study = saved?.traceStudy
      $('TraceW').value = study?.width ?? 0.15
      $('TraceS').value = study?.gap ?? 0.2
      $('Depth').value = study?.h ?? 0.12
      $('Copper').value = (study?.t ?? 0.035) * 1000
      $('Er').value = study?.er ?? 4.2
      $('Replace').checked = false
      if (saved) {
        BoardData.identify(saved)
        NetSheet.arrange(saved)
      }
      if (desk.open) {
        desk.close()
        open()
      }
    },
  }
})()
