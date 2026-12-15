'use strict'
const AssemblyReview = (() => {
  const C = BoardChecks,
    dialog = $('arDesk'),
    map = $('arMap')
  let session, board, config, report, rule, ref
  const mm = (n) => n.toFixed(3)
  function svg(tag, attrs, label) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
    if (label !== undefined) node.textContent = label
    map.append(node)
    return node
  }
  function select(d) {
    rule = null
    ref = d.ref
    $('arNet').value = ''
    paint()
    const row = [...$('arRows').querySelectorAll('tr')].find((t) => t.dataset.ref === ref)
    if (row) row.scrollIntoView({ block: 'nearest' })
  }
  function paint() {
    const layer = $('arLayer').value,
      net = $('arNet').value
    const selected = board.devices.find((d) => d.ref === ref)
    const mark = report.measures[rule]
    map.replaceChildren()
    const Y = (y) => C.height - y
    svg('rect', {
      width: C.width,
      height: C.height,
      fill: '#203934',
      stroke: '#17201f',
      'stroke-width': 0.18,
      rx: 0.18,
    })
    for (const v of board.tracks) {
      if (layer && v.layer !== layer) continue
      const coords = v.path
        .map(([x, y]) => [x * Hardware.grid, Y(y * Hardware.grid)].join(','))
        .join(' ')
      const active = net === v.net || selected?.pins.includes(v.net)
      const line = svg('polyline', {
        points: coords,
        fill: 'none',
        stroke: active ? '#fff292' : v.layer === 'F.Cu' ? '#e7ad74' : '#77c4ae',
        opacity: (net || selected) && !active ? 0.3 : 1,
        'stroke-width': 0.32,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      })
      line.onclick = () => {
        $('arNet').value = v.net
        filterNet()
      }
    }
    for (const [i, d] of board.devices.entries()) {
      const x = (d.x + d.dx / 2) * Hardware.grid,
        y = Y((d.y + d.dy / 2) * Hardware.grid)
      const hot = d.ref === ref || (net && d.pins.includes(net))
      const fitted = config.parts[i].fitted
      const length = d.pitch * Hardware.grid + 2.5
      const body = svg('rect', {
        x: x - length / 2,
        y: y - 1.52,
        width: length,
        height: 3.04,
        transform: 'rotate(' + -90 * d.r + ' ' + x + ' ' + y + ')',
        fill: hot ? '#ffce78' : fitted ? '#9fc9af' : '#23332f',
        'fill-opacity': hot ? 0.38 : 0.5,
        stroke: hot ? '#ffdc7b' : fitted ? '#83dfa6' : '#d3e0d9',
        'stroke-width': hot ? 0.25 : 0.1,
        tabindex: 0,
        role: 'button',
        'aria-label': 'Select ' + d.ref,
      })
      body.onclick = () => select(d)
      body.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          select(d)
        }
      }
      const tag = svg(
        'text',
        {
          x: x + (d.dy ? 2.1 : 0),
          y: y + (d.dy ? 0.4 : -2.05),
          'text-anchor': d.dy ? 'start' : 'middle',
          fill: hot ? '#ffd581' : 'white',
          'font-size': 1.28,
        },
        d.ref
      )
      tag.onclick = body.onclick
      for (const [j, p] of d.pads.entries()) {
        const cx = p[0] * Hardware.grid,
          cy = Y(p[1] * Hardware.grid)
        svg('circle', { cx, cy, r: 0.9, fill: net === p[2] ? '#fff282' : '#dbbf8d' }).onclick =
          body.onclick
        svg('circle', { cx, cy, r: 0.5, fill: '#101816' }).onclick = body.onclick
        if (d.pin[j] === 1)
          svg('circle', {
            cx,
            cy,
            r: 1.1,
            fill: 'none',
            stroke: '#fff',
            'stroke-width': 0.09,
            'pointer-events': 'none',
          })
      }
    }
    if (mark) {
      const [a, b] = mark.points
      svg('line', {
        x1: a[0],
        x2: b[0],
        y1: Y(a[1]),
        y2: Y(b[1]),
        stroke: '#ffe378',
        'stroke-width': 0.22,
      })
      for (const p of [a, b])
        svg('circle', {
          cx: p[0],
          cy: Y(p[1]),
          r: 1.42,
          stroke: '#ffe378',
          'stroke-width': 0.18,
          fill: 'none',
          'pointer-events': 'none',
        })
    }
    svg(
      'text',
      { x: C.width / 2, y: 40.7, 'text-anchor': 'middle', 'font-size': 1.15, fill: '#37403e' },
      '50.80 × 38.10 mm     /     F.Cu  copper     B.Cu  green     Ring  pin 1'
    )
    $('arRead').textContent = mark
      ? C.limits[rule][0] + '   /   ' + mark.value.toFixed(5) + ' mm   /   ' + mark.pair
      : selected
        ? ref +
          '   /   ' +
          selected.label +
          '   /   Pin 1   ' +
          selected.pins[0] +
          '      Pin 2   ' +
          selected.pins[1] +
          '   /   ' +
          mm(selected.pitch * Hardware.grid) +
          ' mm pitch'
        : net
          ? 'Net ' +
            net +
            '   /   ' +
            board.devices
              .filter((d) => d.pins.includes(net))
              .map((d) => d.ref)
              .join(', ')
          : 'Select a footprint, net or clearance. Component outlines are approximate.'
    for (const row of dialog.querySelectorAll('tr[data-ref]'))
      row.classList.toggle(
        'marked',
        row.dataset.ref === ref ||
          (!!net && board.devices.find((d) => d.ref === row.dataset.ref).pins.includes(net))
      )
    for (const row of dialog.querySelectorAll('tr[data-key]'))
      row.classList.toggle('marked', row.dataset.key === rule)
  }
  function filterNet() {
    rule = ref = null
    paint()
  }
  function table(id, headers) {
    $(id).replaceChildren()
    const t = add($(id), 'table')
    const row = add(t, 'tr')
    for (const head of headers) add(row, 'th', head)
    return t
  }
  function progress() {
    const items = config.parts
    const left = items.filter((d) => !d.maker || !d.mpn).length
    $('arProgress').textContent =
      items.filter((d) => d.fitted).length +
      ' / ' +
      items.length +
      ' fitted   ·   ' +
      left +
      ' missing source'
    $('arPack').disabled = !!report.errors.length || !!dialog.querySelector('input:invalid')
    $('arStatus').textContent = $('arPack').disabled
      ? 'Review ZIP blocked. Check the limits and findings.'
      : report.nets +
        ' connected nets   /   ' +
        C.groups(C.rows(board, config)).length +
        ' BOM groups   /   Review only. Confirm ratings, part numbers and footprints independently.'
  }
  function save() {
    try {
      session.save()
      progress()
    } catch (e) {
      $('arStatus').textContent = e.message
      $('arPack').disabled = true
    }
  }
  function rules() {
    report = C.inspect(board, config.limits)
    const t = table('arRules', ['Rule', 'Minimum', 'Measured', 'Result'])
    for (const [key, [label]] of Object.entries(C.limits)) {
      const m = report.measures[key]
      const tr = add(t, 'tr')
      tr.dataset.key = key
      const btn = add(add(tr, 'td'), 'button', label)
      btn.disabled = !m
      btn.onclick = () => {
        rule = key
        ref = null
        $('arNet').value = $('arLayer').value = ''
        paint()
      }
      const input = add(add(tr, 'td'), 'input')
      Object.assign(input, {
        type: 'number',
        min: 0,
        max: 10,
        step: 'any',
        required: true,
        value: config.limits[key],
        id: 'ar_' + key,
      })
      input.setAttribute('aria-label', label + ' minimum in mm')
      input.oninput = () => {
        if (!input.validity.valid) {
          findings()
          progress()
          return
        }
        config.limits[key] = input.valueAsNumber
        rule = key
        ref = null
        $('arNet').value = $('arLayer').value = ''
        report = C.inspect(board, config.limits)
        findings()
        save()
        paint()
      }
      add(tr, 'td', m ? m.value.toFixed(5) : 'N/A')
      add(tr, 'td')
    }
    findings()
    progress()
    paint()
  }
  function findings() {
    for (const row of $('arRules').querySelectorAll('tr[data-key]')) {
      const m = report.measures[row.dataset.key]
      const fail = row.querySelector('input').validity.valid ? m?.fail : true
      row.lastChild.textContent = fail ? 'Check' : m ? 'Pass' : 'N/A'
      row.lastChild.className = fail ? 'issue' : ''
    }
    const box = $('arFindings')
    box.replaceChildren()
    if (!report.errors.length) add(box, 'div', 'No violations of the active geometry limits.')
    for (const text of report.errors) add(box, 'div', text).className = 'issue'
    for (const text of board.warnings) add(box, 'div', text)
  }
  function parts() {
    const t = table('arRows', [
      'Fitted',
      'Ref',
      'Value',
      'Pin 1 / 2',
      'Pitch mm',
      'X / Y mm',
      'Angle',
      'Manufacturer',
      'MPN',
    ])
    const query = $('arSearch').value.trim().toLowerCase()
    for (const [i, d] of C.rows(board, config).entries()) {
      if ($('arRemaining').checked && d.fitted) continue
      if (![d.ref, d.value, d.maker, d.mpn, ...d.pins].join(' ').toLowerCase().includes(query))
        continue
      const item = config.parts[i],
        tr = add(t, 'tr')
      tr.dataset.ref = d.ref
      const done = add(add(tr, 'td'), 'input')
      done.type = 'checkbox'
      done.checked = d.fitted
      done.setAttribute('aria-label', 'Fitted ' + d.ref)
      done.onchange = () => {
        item.fitted = done.checked
        save()
        if ($('arRemaining').checked) parts()
        paint()
      }
      add(add(tr, 'td'), 'button', d.ref).onclick = () => select(d)
      for (const v of [
        d.value,
        d.pins.join(' / '),
        mm(d.pitch),
        mm(d.x) + ' / ' + mm(d.y),
        d.angle + '°',
      ])
        add(tr, 'td', v).onclick = () => select(d)
      for (const key of ['maker', 'mpn']) {
        const input = add(add(tr, 'td'), 'input')
        input.type = 'text'
        input.maxLength = 72
        input.value = item[key]
        input.placeholder = 'Unassigned'
        input.setAttribute('aria-label', d.ref + (key === 'maker' ? ' manufacturer' : ' MPN'))
        input.oninput = () => {
          item[key] = input.value.trim()
          item.fitted = done.checked = false
          save()
          paint()
        }
      }
    }
    paint()
  }
  function open(state) {
    session = state
    board = state.board
    config = state.config
    $('arTitle').textContent = state.title
    $('arNet').replaceChildren(new Option('All nets', ''))
    for (const net of new Set(board.pads.map((p) => p[2])))
      $('arNet').add(new Option(net === '0' ? 'GND' : net, net))
    $('arRemaining').checked = false
    $('arLayer').value = $('arSearch').value = ''
    ref = null
    rule = 'copper'
    rules()
    parts()
    dialog.showModal()
  }
  $('arLayer').onchange = () => {
    rule = null
    paint()
  }
  $('arNet').onchange = filterNet
  $('arReset').onclick = () => {
    $('arNet').value = $('arLayer').value = ''
    filterNet()
  }
  $('arDefaults').onclick = () => {
    config.limits = { ...C.defaults }
    rules()
    save()
  }
  $('arSearch').oninput = $('arRemaining').onchange = parts
  $('arClose').onclick = () => dialog.close()
  $('arPack').onclick = () => {
    try {
      session.pack()
    } catch (e) {
      $('arStatus').textContent = e.message
    }
  }
  return { open }
})()
