'use strict'
;(() => {
  const S = SheetDesign,
    P = ProjectBoards,
    dlg = $('sheetDesk'),
    svg = $('seGraphic')
  const names = { V: 'Rail', R: 'Resistor', C: 'Capacitor', L: 'Inductor', D: 'Diode' }
  const symbols = {
    R: 'M-60 0H-30 M-30 -10H30V10H-30Z M30 0H60',
    C: 'M-60 0H-6 M-6 -20V20 M6 -20V20 M6 0H60',
    D: 'M-60 0H-15 M-15 -16L15 0L-15 16Z M15 -16V16 M15 0H60',
    L: 'M-60 0H-36 a9 9 0 0 1 18 0 a9 9 0 0 1 18 0 a9 9 0 0 1 18 0 a9 9 0 0 1 18 0 H60',
    V: 'M-60 0H-20 M-20 0a20 20 0 1 0 40 0a20 20 0 1 0 -40 0 M20 0H60 M-14 0h10M-9 -5v10M5 0h10',
  }
  let sheet, id, page, selected, tool, start, drag, history, view, board, highlight, zoom, reason
  const find = () => sheet.parts.find((d) => d.ref === selected)
  const label = (d) => d.model || d.value
  const pressed = (button, v) => button.setAttribute('aria-pressed', v)
  function message(text, bad = false) {
    $('seStatus').textContent = text
    $('seStatus').dataset.error = bad
  }
  function remember() {
    history.push(structuredClone(sheet))
    if (history.length > 40) history.shift()
  }
  function setTool(mode) {
    tool = mode
    start = null
    $('seHint').textContent = names[mode]
      ? 'Click the grid to place a ' + names[mode].toLowerCase() + '. Escape cancels.'
      : mode === 'wire'
        ? 'Select two pins to join their nets. Change a pin label in Properties to disconnect it.'
        : 'Drag symbols to move. Click two pins to wire. Use matching names for sheet ports and 0 for ground.'
    pressed($('seWire'), tool === 'wire')
    pressed($('seSelect'), tool === 'select')
    for (const el of dlg.querySelectorAll('[data-create]')) pressed(el, tool === el.dataset.create)
  }
  function sync() {
    board = null
    reason = ''
    try {
      const update = P.updateSheet(id, sheet, true)
      id = update.id
      board = update.result
      let cad
      try {
        cad = LayoutDesk.fromAnalog(id, sheet) ? 'Multilayer PCB and CAD updated' : P.sheetMount(id)
      } catch (e) {
        cad = 'CAD paused · ' + e.message
      }
      message(
        'B' +
          id +
          '   /   PCB routed   /   ' +
          cad +
          '   /   ' +
          board.devices.length +
          ' parts   /   ' +
          board.tracks.length +
          ' routes',
        cad.startsWith('CAD paused')
      )
    } catch (e) {
      reason = e.message
      message('Draft   /   ' + reason + '   /   PCB and CAD remain at the last valid build.', true)
    }
    draw()
  }
  function change(fn) {
    remember()
    fn()
    sync()
  }
  function reset(s, key) {
    sheet = s
    id = key
    selected = sheet.parts[0]?.ref
    page = sheet.parts[0]?.page || 0
    history = []
    highlight = ''
    zoom = 1
    view = 'seOperating'
    drag = null
    setTool('select')
    board = null
    reason = ''
    const state = P.sheetState()
    if (key !== null) {
      try {
        if (
          S.netlist(s) === state.net ||
          JSON.stringify(s) === JSON.stringify(S.fromNet(state.net))
        )
          board = state.result
        else throw Error('Unbuilt sheet. Edit to retry.')
      } catch (e) {
        reason = e.message
      }
    }
    message(
      board
        ? 'B' + id + '   /   ' + state.name + '   /   Changes rebuild the PCB and mount it in CAD.'
        : reason ||
            'New board   /   The first complete circuit creates a PCB and mounts it in CAD.',
      !!reason
    )
    draw()
  }
  function open(fromPCB) {
    const state = P.sheetState()
    const next = (!fromPCB && state.pending) || state.sheet
    if (
      !state.draft &&
      sheet &&
      id === (!fromPCB && state.pending ? null : state.id) &&
      JSON.stringify(sheet) === JSON.stringify(next) &&
      board === state.result
    ) {
      dlg.showModal()
      return
    }
    if (state.draft) {
      if (fromPCB) {
        $('pcState').textContent = 'Rebuild the PCB text draft before opening Schematic.'
        return
      }
      reset(state.pending || S.blank(), null)
    } else if (!fromPCB && state.pending) reset(state.pending, null)
    else reset(state.sheet, state.id)
    dlg.showModal()
  }
  $('sheetOpen').onclick = () => open(false)
  $('sheetPCB').onclick = () => open(true)
  $('seClose').onclick = () => dlg.close()
  dlg.onclose = () => {
    if (!$('powerDesk').hidden) testPower()
  }
  function fresh(example) {
    if (
      P.sheetState().pending?.parts.length &&
      !confirm('Replace the unfinished new sheet? Existing boards stay unchanged.')
    )
      return
    P.discardPending()
    const s = example
      ? S.fromNet(
          '* FT-DC\nV1 V5 0 5\nR1 V5 mid 1k\nR3 mid 0 2k\nV2 V12 0 12\nR2 V12 sense 2.2k\nD1 sense 0 IS=65.4p N=1.36 RS=42.2m // vendor=1N4007G\nC1 mid 0 100n'
        )
      : S.blank()
    if (example) {
      s.pages.push('Filter')
      s.parts.forEach((d, i) => {
        d.x = 180 + (i % 3) * 290
        d.y = i < 3 ? 200 : 460
        if (i === 6) {
          d.page = 1
          d.x = 480
          d.y = 330
        }
      })
    }
    reset(s, null)
    sync()
  }
  $('seBind').onclick = () => {
    try {
      LayoutDesk.bindAnalog()
    } catch (e) {
      message(e.message, true)
    }
  }
  $('seNew').onclick = () => fresh(false)
  $('seExample').onclick = () => fresh(true)
  $('seResume').onclick = () => {
    const state = P.sheetState()
    if (id === null && !state.draft) reset(state.sheet, state.id)
    else if (state.pending) reset(state.pending, null)
  }
  $('sePCB').onclick = () => {
    dlg.close()
    P.sheetLayout()
  }
  $('seCAD').onclick = () => {
    try {
      P.sheetMount(id)
      dlg.close()
      if ($('pcb').open) $('pcb').close()
      $('modelTab').click()
    } catch (e) {
      message(e.message, true)
    }
  }
  $('seSpice').onclick = () => {
    if (board) downloadText('board-' + id + '.cir', board.deck)
  }
  $('seMode').onchange = () => change(() => (sheet.dc = $('seMode').value === 'dc'))
  $('seAddPage').onclick = () => {
    if (sheet.pages.length < 8)
      change(() => {
        page = sheet.pages.length
        sheet.pages.push('Sheet ' + (page + 1))
        selected = null
      })
  }
  $('seUndo').onclick = () => {
    if (!history.length) return
    sheet = history.pop()
    page = Math.min(page, sheet.pages.length - 1)
    if (!find()) selected = null
    setTool('select')
    sync()
  }
  $('seRotate').onclick = () => {
    if (find()) change(() => (find().turn = (find().turn + 1) % 4))
  }
  $('seDelete').onclick = () => {
    if (find())
      change(() => {
        sheet.parts.splice(sheet.parts.indexOf(find()), 1)
        selected = null
        setTool('select')
      })
  }
  $('seWire').onclick = () => {
    setTool('wire')
    paint()
  }
  $('seSelect').onclick = () => {
    setTool('select')
    paint()
  }
  for (const el of dlg.querySelectorAll('[data-create]'))
    el.onclick = () => {
      setTool(el.dataset.create)
      paint()
    }
  for (const [key, factor] of [
    ['seZoomIn', 1.25],
    ['seZoomOut', 0.8],
    ['seFit', 0],
  ])
    $(key).onclick = () => {
      zoom = factor ? Math.max(1, Math.min(4, zoom * factor)) : 1
      paint()
    }
  dlg.addEventListener('cancel', (e) => {
    if (tool !== 'select' || start) {
      e.preventDefault()
      setTool('select')
      paint()
    }
  })
  for (const key of ['seOperating', 'seHeat', 'seSource'])
    $(key).onclick = () => {
      view = key
      results()
      paint()
    }
  function netMap() {
    const map = new Map()
    for (const d of sheet.parts)
      for (const k of ['a', 'b']) {
        const n = d[k]
        if (!n) continue
        if (!map.has(n)) map.set(n, [])
        const offset = k === 'a' ? -60 : 60
        map.get(n).push({
          d,
          k,
          x: d.x + [1, 0, -1, 0][d.turn] * offset,
          y: d.y + [0, 1, 0, -1][d.turn] * offset,
        })
      }
    return map
  }
  function wire(d, k) {
    if (!start) {
      start = { d, k }
      $('seHint').textContent =
        'From ' + d.ref + ' · ' + k.toUpperCase() + '   /   Select the destination pin.'
      paint()
      return
    }
    const first = start.d,
      pin = start.k
    if (first === d) {
      setTool('select')
      paint()
      return
    }
    const a = first[pin],
      b = d[k]
    if (a && b && a !== b && !confirm('Join all pins on ' + a + ' and ' + b + '?')) {
      setTool('select')
      paint()
      return
    }
    const map = netMap()
    let i = 1
    while (map.has('N' + i)) i++
    const net = [a, b].includes('0') ? '0' : a || b || 'N' + i
    change(() => {
      if (a && b)
        for (const item of sheet.parts)
          for (const field of ['a', 'b']) if ([a, b].includes(item[field])) item[field] = net
      first[pin] = d[k] = net
      highlight = net
      setTool('select')
    })
  }
  function locationOf(e) {
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse())
    return [point.x, point.y]
  }
  const snap = (n, max) => Math.min(max - 90, Math.max(90, Math.round(n / 10) * 10))
  svg.onpointerdown = (e) => {
    if (e.button !== 0) return
    const [x, y] = locationOf(e)
    if (x < 0 || y < 0 || x > 960 || y > 660) return
    if (names[tool]) {
      if (sheet.parts.length >= 24)
        return message('Transient solver capacity reached. Use Multilayer for a larger PCB.', true)
      let n = 1
      while (sheet.parts.some((d) => d.ref === tool + n)) n++
      change(() => {
        const d = S.part(tool + n, page, snap(x, 960), snap(y, 660))
        sheet.parts.push(d)
        selected = d.ref
        setTool('select')
      })
      return
    }
    const ref = e.target.closest('[data-ref]')?.dataset.ref
    selected = ref
    highlight = ''
    if (!ref) {
      setTool('select')
      draw()
      return
    }
    if (e.target.dataset.pin) {
      wire(find(), e.target.dataset.pin)
      draw()
      return
    }
    if (start) {
      setTool('select')
    }
    const d = find()
    drag = { x, y, ox: d.x, oy: d.y, moved: false }
    svg.setPointerCapture(e.pointerId)
    draw()
  }
  svg.onpointermove = (e) => {
    if (!drag) return
    const [x, y] = locationOf(e),
      d = find()
    if (!d || (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 5)) return
    if (!drag.moved) remember()
    drag.moved = true
    d.x = snap(drag.ox + x - drag.x, 960)
    d.y = snap(drag.oy + y - drag.y, 660)
    paint()
  }
  svg.onpointerup = svg.onpointercancel = () => {
    if (drag?.moved) {
      P.updateSheet(id, sheet, false)
      draw()
    }
    drag = null
  }
  function paint() {
    svg.style.width = svg.style.height = zoom * 100 + '%'
    const temperatures = view === 'seHeat' && board ? S.thermal(sheet, board).items : []
    let html =
      '<defs><pattern id="seDots" width="10" height="10" patternUnits="userSpaceOnUse"><circle r="1" fill="#c7cecc"/></pattern></defs><rect width="960" height="660" fill="url(#seDots)"/>'
    const nodes = netMap()
    if (!sheet.parts.some((d) => d.page === page)) {
      html +=
        '<text x="480" y="308" font-size="21" text-anchor="middle">Empty sheet</text><text x="480" y="342" text-anchor="middle">Choose a symbol above, then click the grid to place it.</text>'
    }
    for (const [name, all] of nodes) {
      const pins = all.filter((p) => p.d.page === page)
      if (name === '0') continue
      for (let i = 1; i < pins.length; i++) {
        const a = pins[i - 1],
          b = pins[i],
          mid = Math.round((a.x + b.x) / 20) * 10
        const channel = Math.max(15, Math.min(a.y, b.y) - 68 - i * 8)
        const path =
          a.y === b.y && (a.k === 'a' || b.k === 'b' || Math.abs(a.x - b.x) > 250)
            ? 'V' + channel + 'H' + b.x + 'V' + b.y
            : 'H' + mid + 'V' + b.y + 'H' + b.x
        html +=
          '<path class="wire ' +
          (highlight === name ? 'active' : '') +
          '" d="M' +
          a.x +
          ' ' +
          a.y +
          path +
          '"/>'
      }
    }
    for (const d of sheet.parts.filter((x) => x.page === page)) {
      const heat = temperatures.find((q) => q.ref === d.ref)
      const value = heat ? heat.temp.toFixed(2) + ' °C' : label(d)
      const short = (value.length > 20 ? value.slice(0, 18) + '…' : value).replace(/[<>&]/g, '?')
      const vertical = d.turn % 2
      html +=
        '<g data-ref="' +
        d.ref +
        '" transform="translate(' +
        d.x +
        ' ' +
        d.y +
        ')" text-anchor="middle">'
      html +=
        '<rect x="-72" y="' +
        (vertical ? -78 : -51) +
        '" width="144" height="' +
        (vertical ? 156 : 102) +
        '" fill="' +
        (selected === d.ref ? '#e4eeea' : 'white') +
        '" fill-opacity="' +
        (selected === d.ref ? 0.72 : 0.01) +
        '" stroke="' +
        (selected === d.ref ? '#75978a' : 'none') +
        '" stroke-dasharray="5 3"/>'
      html +=
        '<path class="device" transform="rotate(' +
        90 * d.turn +
        ')" d="' +
        symbols[d.ref[0]] +
        '"/>'
      html +=
        '<text x="' +
        (vertical ? 47 : 0) +
        '" y="' +
        (vertical ? -12 : -32) +
        '">' +
        d.ref +
        '</text><text x="' +
        (vertical ? 50 : 0) +
        '" y="' +
        (vertical ? 15 : 43) +
        '">' +
        short +
        '</text>'
      for (const k of ['a', 'b']) {
        const delta = k === 'a' ? -60 : 60,
          x = [1, 0, -1, 0][d.turn] * delta,
          y = [0, 1, 0, -1][d.turn] * delta
        const net = d[k]
        const port = net !== '0' && nodes.get(net)?.find((p) => p.d.page !== page)
        if (port)
          html +=
            '<text x="' +
            (x + (x < 0 ? -50 : 50)) +
            '" y="' +
            (y - 12) +
            '" fill="#6b3327">S' +
            (port.d.page + 1) +
            '</text>'
        if (net === '0')
          html += '<path class="wire" d="M' + x + ' ' + y + 'v18m-10 0h20m-16 5h12m-9 5h6"/>'
        html +=
          '<text fill="' +
          (net ? '#175944' : '#a33e21') +
          '" x="' +
          (x + (vertical ? -30 : 0)) +
          '" y="' +
          (y - 12) +
          '">' +
          (net === '0' ? 'GND' : net || 'NC') +
          '</text>'
        html +=
          '<circle class="' +
          (start?.d === d && start.k === k ? 'start' : '') +
          '" data-pin="' +
          k +
          '" cx="' +
          x +
          '" cy="' +
          y +
          '" r="6"/>'
      }
      html += '</g>'
    }
    svg.innerHTML = html
  }
  function properties() {
    const box = $('seProps'),
      d = find()
    box.replaceChildren()
    function field(root, obj, key, title, numeric = false) {
      const input = add(add(root, 'label', title), 'input')
      input.id = 'se_' + key
      input.value = obj[key]
      if (numeric) {
        input.type = 'number'
        input.step = 'any'
      }
      input.onchange = () => {
        const v = numeric ? input.valueAsNumber : input.value.trim()
        const prev = obj[key]
        obj[key] = v
        try {
          S.validate(sheet)
        } catch (e) {
          obj[key] = prev
          input.value = prev
          message(e.message, true)
          return
        }
        obj[key] = prev
        change(() => {
          obj[key] = v
          setTool('select')
        })
      }
    }
    if (d) {
      add(
        box,
        'p',
        d.ref + '   /   ' + names[d.ref[0]] + (d.ref[0] === 'V' ? '   /   J' + d.ref.slice(1) : '')
      )
      const pageList = add(add(box, 'label', 'Sheet'), 'select')
      sheet.pages.forEach((name, i) => pageList.add(new Option(name, i)))
      pageList.value = d.page
      pageList.onchange = () =>
        change(() => {
          page = d.page = +pageList.value
          setTool('select')
        })
      const diode = d.ref[0] === 'D'
      if (diode) {
        const list = add(add(box, 'label', 'SPICE model'), 'select')
        list.id = 'seModel'
        list.add(new Option('Custom', ''))
        for (const key of Object.keys(Circuit.vendorCards)) list.add(new Option(key, key))
        list.value = d.model
        list.onchange = () => change(() => (d.model = list.value))
        if (d.model) {
          const card = Circuit.vendorCards[d.model],
            a = add(add(box, 'p'), 'a', 'Diodes Inc. · ' + d.model)
          a.href = card.url
          a.target = '_blank'
          a.rel = 'noopener'
          add(
            box,
            'p',
            'IS ' +
              card.is +
              ' A · N ' +
              card.n +
              ' · RS ' +
              card.rs +
              ' Ω. Browser uses these three terms. SPICE export includes the full card. Generic PCB envelope only.'
          )
        }
      }
      if (!d.model)
        field(
          box,
          d,
          'value',
          'Value · ' + { V: 'V', C: 'F', R: 'Ω', L: 'H', D: 'IS N RS' }[d.ref[0]]
        )
      field(box, d, 'a', diode ? 'Anode · pin 2' : 'Pin 1 / +')
      field(box, d, 'b', diode ? 'Cathode · pin 1' : 'Pin 2 / −')
      if ('RD'.includes(d.ref[0])) {
        field(box, d, 'theta', 'To board · K/W', true)
        field(box, d, 'capacity', 'Capacity · J/K', true)
      }
      add(
        box,
        'p',
        'SI suffixes include k, m, u and n. Net names use letters, digits and underscores.'
      )
    } else add(box, 'p', 'Select a component or place a new one.')
    const params = $('seParams')
    params.replaceChildren()
    for (const [k, title] of [
      ['ambient', 'Ambient · °C'],
      ['seconds', 'Elapsed · s'],
      ['boardR', 'To air · K/W'],
      ['boardC', 'Board · J/K'],
    ])
      field(params, sheet, k, title, true)
    const checks = $('seChecks')
    checks.replaceChildren()
    const issues = BoardChecks.erc(sheet)
    for (const [ref, text] of issues) {
      if (!ref) {
        add(checks, 'div', text)
        continue
      }
      const button = add(checks, 'button', ref + ' · ' + text)
      button.onclick = () => {
        selected = ref
        page = find().page
        setTool('select')
        draw()
      }
    }
    if (!issues.length)
      add(
        checks,
        'div',
        reason ||
          (!board ? 'Waiting for a circuit.' : '') ||
          [...board.errors, ...board.warnings].join(' ') ||
          'Basic checks passed. Review physical clearances before export.'
      )
  }
  $('seReview').onclick = () => {
    try {
      AssemblyReview.open(P.inspectBuild())
    } catch (e) {
      message(e.message, true)
    }
  }
  function results() {
    for (const key of ['seOperating', 'seHeat', 'seSource']) pressed($(key), view === key)
    const el = $('seResults')
    el.replaceChildren()
    if (view === 'seSource') {
      try {
        add(el, 'pre', S.netlist(sheet))
      } catch (e) {
        add(el, 'p', e.message)
      }
      return
    }
    if (!board) {
      add(el, 'p', reason || 'Wire at least one source and load.')
      return
    }
    const table = add(el, 'table')
    function row(values, header = false) {
      const tr = add(table, 'tr')
      for (const v of values) add(tr, header ? 'th' : 'td', v)
    }
    if (view === 'seHeat') {
      const r = S.thermal(sheet, board)
      row(['Ref', 'Loss mW', sheet.seconds + ' s · °C', 'Steady °C'], true)
      row(['Board total', (1000 * r.watts).toFixed(3), r.board.toFixed(3), r.steady.toFixed(3)])
      for (const d of r.items)
        row([d.ref, (1000 * d.power).toFixed(3), d.temp.toFixed(3), d.steady.toFixed(3)])
    } else {
      const r = board.rows.at(-1)
      row(['Ref', 'From', 'To', 'Final V', 'Final mA', 'Peak |mA|'], true)
      for (const d of board.devices)
        row([
          d.ref,
          d.a,
          d.b,
          ((r['v_' + d.a] || 0) - (r['v_' + d.b] || 0)).toFixed(4),
          (1000 * r['i_' + d.name]).toPrecision(5),
          (1000 * d.part.stress.peakA).toPrecision(5),
        ])
    }
  }
  function draw() {
    $('seBoard').textContent = id === null ? 'New sheet' : 'B' + id + ' / ' + P.sheetState().name
    $('seResume').hidden =
      (id !== null && !P.sheetState().pending) || (id === null && P.sheetState().draft)
    $('seResume').textContent = id === null ? 'Current board' : 'Resume draft'
    $('seMode').value = sheet.dc ? 'dc' : 'pulse'
    $('seUndo').disabled = !history.length
    $('seDelete').disabled = $('seRotate').disabled = !find()
    $('seBind').disabled = !board || !!board.errors.length
    $('seReview').disabled = !board
    $('sePCB').disabled =
      $('seCAD').disabled =
      $('seSpice').disabled =
        !board || !!board.errors.length
    $('seAddPage').disabled = sheet.pages.length >= 8
    for (const key of ['sePages', 'seList', 'seNets']) $(key).replaceChildren()
    sheet.pages.forEach((name, i) => {
      const button = add($('sePages'), 'button', (i ? '└  ' : '') + 'S' + (i + 1) + '  ' + name)
      pressed(button, i === page)
      button.onclick = () => {
        page = i
        selected = null
        if (!start) setTool('select')
        draw()
      }
      button.ondblclick = () => {
        const text = prompt('Sheet name', name)?.trim()
        if (text && text.length <= 32) change(() => (sheet.pages[i] = text))
      }
    })
    for (const d of sheet.parts) {
      const button = add($('seList'), 'button', d.ref + '   ' + label(d))
      pressed(button, d.ref === selected)
      button.onclick = () => {
        page = d.page
        selected = d.ref
        setTool('select')
        draw()
      }
    }
    for (const [name, pins] of netMap()) {
      const button = add(
        $('seNets'),
        'button',
        (name === '0' ? 'GND' : name) + '   /   ' + pins.length + ' pins'
      )
      button.title = pins.map((p) => sheet.pages[p.d.page] + ' · ' + p.d.ref + ' ' + p.k).join('\n')
      button.onclick = () => {
        highlight = name
        page = pins.find((p) => p.d.page !== page)?.d.page ?? page
        selected = null
        setTool('select')
        draw()
      }
      pressed(button, highlight === name)
    }
    properties()
    results()
    paint()
  }
})()
