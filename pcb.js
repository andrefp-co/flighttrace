'use strict'
;(() => {
  const H = Hardware,
    dlg = $('pcb'),
    view = $('pcCanvas'),
    tabs = [...$('pcTabs').children],
    key = 'ft.board.1'
  let p,
    b,
    mode = 0,
    sel = 0,
    playing = true,
    t = 0,
    raf,
    prev,
    drag,
    loc,
    mesh,
    az = 0.4,
    el = 0.87,
    dirty = false
  const demos = [
    H.initial.net,
    'V1 in 0 3.3\nR1 in out 1k\nR2 out 0 2k',
    'V1 in 0 5\nR1 in out 1k\nD1 out 0 ' + Ecad.library.lines['1N4148'],
    'V1 in 0 5\nR1 in a 100\nL1 a out 10m\nC1 out 0 1u',
  ]
  function status(msg, bad = false) {
    $('pcState').textContent = msg
    $('pcState').className = bad ? 'bad' : ''
  }
  function guard(f) {
    return async () => {
      try {
        await f()
      } catch (e) {
        status(e.message, true)
      }
    }
  }
  // Exports always describe the last rebuilt board. A stale draft or a board with errors
  // must not leave through any path, including a handler called while its button is disabled.
  function current(f, routed = true) {
    return guard(() => {
      if (dirty) throw Error('Rebuild before exporting. The draft differs from the last build.')
      if (routed && b.errors.length) throw Error('Fix before exporting: ' + b.errors.join(' · '))
      return f()
    })
  }
  function estimate() {
    try {
      $('pcZ').textContent =
        '0.32 mm trace · ' +
        ScopeStudy.microstrip(+$('pcDielectric').value, +$('pcEr').value).toFixed(2) +
        ' Ω'
    } catch (e) {
      $('pcZ').textContent = e.message
    }
  }
  $('pcDielectric').oninput = $('pcEr').oninput = estimate
  estimate()
  $('pcMeasure').onclick = () => $('scopeFile').click()
  $('scopeFile').onchange = guard(async () => {
    const file = $('scopeFile').files[0],
      revision = b,
      index = sel
    $('scopeFile').value = ''
    if (!file || file.size > 4000000 || dirty)
      throw Error('Use a rebuilt circuit and CSV under 4 MB')
    const d = b.devices[sel],
      csv = await file.text()
    if (revision !== b || index !== sel || dirty) return
    const r = ScopeStudy.compare(b.rows, d, csv)
    $('scopeResult').textContent =
      d.ref +
      ' · ' +
      r.n +
      ' aligned · RMS ' +
      r.rms.toPrecision(4) +
      ' V · peak error ' +
      r.peak.toPrecision(4) +
      ' V'
  })
  function select(i) {
    $('scopeResult').textContent = 'Selected branch · time_s,voltage_v'
    sel = i
    ;[...$('pcParts').children].forEach((v, j) => v.setAttribute('aria-pressed', i === j))
  }
  function stale() {
    dirty = true
    for (const id of ['pcKi', 'pcPack', 'pcCad', 'pcSend', 'pcSave', 'pcBom', 'pcIno'])
      $(id).disabled = true
    status('Draft changed · rebuild to refresh the last simulation', true)
  }
  function load(data) {
    if (
      !data ||
      JSON.stringify(data).length > 32768 ||
      typeof data.net !== 'string' ||
      !data.layout ||
      Array.isArray(data.layout) ||
      typeof data.layout !== 'object'
    )
      throw Error('Invalid board file')
    data = {
      net: data.net,
      returnLayer: data.returnLayer === 'B.Cu' ? 'B.Cu' : 'F.Cu',
      pin: data.pin,
      on: data.on,
      off: data.off,
      layout: Object.fromEntries(
        Object.entries(data.layout).filter(
          ([k, v]) =>
            /^[VRCLD]\w{0,19}$/.test(k) &&
            Array.isArray(v) &&
            v.length === 3 &&
            v.every(Number.isInteger)
        )
      ),
    }
    $('pcUndo').disabled = $('pcApply').disabled = true
    $('pcNote').textContent = 'Set a passive value, or use the on-device model when available.'

    const result = H.compile(data)
    p = structuredClone(data)
    p.layout ??= {}
    $('pcLayer').value = p.returnLayer
    b = result
    mesh = null
    dirty = false
    for (const k of ['Net', 'On', 'Off', 'Pin']) $('pc' + k).value = p[k.toLowerCase()]
    $('pcParts').replaceChildren()
    b.devices.forEach((d, i) => {
      let item = document.createElement('button')
      item.append(d.ref, document.createElement('span'))
      item.onclick = () => select(i)
      $('pcParts').append(item)
    })
    select(Math.min(sel, b.devices.length - 1))
    const pass = !b.errors.length
    for (const id of ['pcKi', 'pcPack', 'pcCad', 'pcSend', 'pcSave', 'pcBom', 'pcIno'])
      $(id).disabled = !pass && ['pcKi', 'pcPack', 'pcCad', 'pcBom'].includes(id)
    status(
      pass
        ? b.devices.length +
            ' parts   /   ' +
            b.tracks.length +
            ' routes   /   Basic checks passed' +
            (b.warnings.length ? '   /   Rating: ' + b.warnings.join(' ') : '')
        : b.errors.join(' · '),
      !pass
    )
    try {
      localStorage.setItem(key, JSON.stringify(p))
      $('pcLocal').textContent = 'Saved on this device · independent of Studio projects'
    } catch {
      $('pcLocal').textContent = 'Storage unavailable · use Save JSON'
    }
    show(mode)
  }
  let wire = null,
    terminals = [],
    lastShape = ''
  function wiring(value) {
    wire = value
    $('pcWire').setAttribute('aria-pressed', value !== null)
    $('pcWire').textContent =
      value === null ? 'Wire pins' : value === '' ? 'Pick source pin' : 'Connect to ' + value
  }
  $('pcWire').onclick = () => wiring(wire === null ? '' : null)
  function show(i) {
    wiring(null)
    lastShape = ''

    loc = null
    drag = null
    mode = i
    tabs.forEach((v, j) => v.setAttribute('aria-pressed', i === j))
    $('pcLabel').textContent = [
      'Named nets  /  Select a branch to edit',
      'Drag to place  /  Gold square marks pin 1',
      'Drag to orbit  /  Component envelopes',
      'Arduino  /  Drive through a buffer',
      'Parts  /  SI units',
    ][i]
    for (const [id, n] of [
      ['pcWire', 0],
      ['pcRotate', 1],
      ['pcView', 1],
      ['pcLayer', 1],
      ['pcCad', 2],
      ['pcIno', 3],
      ['pcBom', 4],
    ])
      $(id).hidden = n !== i
    view.hidden = i > 2
    $('pcText').hidden = i < 3
    $('pcText').textContent =
      i === 3
        ? b.sketch
        : b.devices
            .map((d) =>
              [d.ref, d.v + ' ' + d.unit, (d.pitch * H.grid).toFixed(2) + ' mm', d.a + ' → ' + d.b]
                .map((x) => String(x).padEnd(16))
                .join('')
            )
            .join('\n')
  }
  tabs.forEach((v, i) => (v.onclick = () => show(i)))
  function read() {
    return {
      net: $('pcNet').value,
      on: +$('pcOn').value,
      off: +$('pcOff').value,
      pin: +$('pcPin').value,
      layout: p.layout,
      returnLayer: $('pcLayer').value,
    }
  }
  for (const k of ['Net', 'On', 'Off', 'Pin']) $('pc' + k).oninput = stale
  $('pcRun').onclick = guard(() => load(read()))
  $('pcLoad').onclick = guard(() => load({ ...H.initial, net: demos[$('pcDemo').selectedIndex] }))
  $('pcRead').onclick = guard(() => load({ ...H.initial, net: Lab.save().net }))
  $('pcSend').onclick = current(() => {
    if (!confirm('Replace the Bench circuit and controller with this pulse test?')) return
    Lab.validate(b.cfg)
    dlg.close()
    $('labTab').click()
    Lab.restore(b.cfg)
    $('solve').click()
  }, false)
  $('pcImport').onclick = () => $('pcFile').click()
  $('pcFile').onchange = guard(async () => {
    const f = $('pcFile').files[0]
    $('pcFile').value = ''
    if (!f || f.size > 32768) throw Error('Use a board JSON under 32 KB')
    load(JSON.parse(await f.text()))
  })
  $('pcSave').onclick = current(() => downloadText('board.json', JSON.stringify(p, null, 2)), false)
  $('pcIno').onclick = current(() => downloadText('drive.ino', b.sketch), false)
  $('pcBom').onclick = current(() => downloadText('bom.csv', H.files(p)['bom.csv']))
  $('pcKi').onclick = current(() => downloadText('board.kicad_pcb', H.files(p)['board.kicad_pcb']))
  $('pcLayer').onchange = guard(() => {
    if (dirty) {
      $('pcLayer').value = p.returnLayer
      throw Error('Rebuild the draft before changing layers')
    }
    load({ ...p, returnLayer: $('pcLayer').value })
  })
  $('pcView').onchange = () => (lastShape = '')
  $('pcPack').onclick = current(() => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([H.zip(H.files(p))], { type: 'application/zip' }))
    a.download = 'FlightTrace-board.zip'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 15000)
  })
  $('pcCad').onclick = current(() => {
    const list = Assembly.check(H.models(b))
    if (!confirm('Replace the CAD assembly with the board envelopes? CAD Undo restores it.')) return
    dlg.close()
    $('modelTab').click()
    Designer.reference(list)
  })
  for (const v of $('pcAdd').children)
    v.onclick = () => {
      const k = v.textContent.at(-1)
      let n = 1
      while (new RegExp('\\b' + k + n + '\\b').test($('pcNet').value)) n++
      $('pcNet').value +=
        '\n' +
        k +
        n +
        ' out 0 ' +
        { R: '10k', C: '1u', L: '1m', D: Ecad.library.lines['1N4148'] }[k]
      stale()
      $('pcNet').focus()
    }
  function place(x, y, r) {
    if (dirty) return status('Rebuild before moving components', true)
    const d = b.devices[sel]
    load({ ...p, layout: { ...p.layout, [d.name]: [x, y, r] } })
  }
  $('pcRotate').onclick = guard(() => {
    const d = b.devices[sel]
    place(d.x, d.y, (d.r + 1) % 4)
  })
  function play(v) {
    playing = v
    $('pcPlay').textContent = v ? 'Pause' : 'Play'
  }
  $('pcPlay').onclick = () => play(!playing)
  $('pcTime').oninput = () => {
    play(false)
    t = +$('pcTime').value / 1000
  }
  function line(c, pts, color, width = 1) {
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    for (const pt of pts) c.lineTo(...pt)
    c.stroke()
  }
  function paint(row) {
    const [c, w, h] = canvas('pcCanvas')
    if (!w || !h) return
    c.textBaseline = 'middle'
    c.textAlign = 'center'
    c.font = '12px monospace'
    if (mode === 2) {
      if (!mesh) mesh = H.preview(b)
      Airframe.draw(c, mesh, w / 2, h / 2, Math.min(w, h) * 14, az, el, 0, 0, {
        ortho: true,
        board: b.devices.length,
        center: [0, 0, 0],
      })
      return
    }
    if (mode === 1) {
      const s = Math.min((w - 46) / 80, (h - 80) / 60)
      c.translate(w / 2 - 40 * s, h / 2 - 30 * s)
      c.scale(s, s)
      loc = (x, y) => [40 + (x - w / 2) / s, 30 - (y - h / 2) / s]
      c.fillStyle = '#101929'
      c.fillRect(0, 0, 80, 60)
      c.strokeStyle = '#e8d17b'
      c.lineWidth = 0.14
      c.strokeRect(0, 0, 80, 60)
      c.font = '1.4px monospace'
      c.fillStyle = '#a4b5cb'
      c.fillText('50.80 mm', 40, -0.72)
      c.fillText('F.Cu   /   B.Cu      50.8 × 38.1 mm', 40, 62.1)
      for (let x = 0; x < 80; x += 2)
        for (let y = 0; y < 60; y += 2) {
          c.fillStyle = '#ffffff26'
          c.fillRect(x, 60 - y, 0.15, 0.15)
        }
      for (const tr of b.tracks)
        if (!$('pcView').selectedIndex || $('pcView').value === tr.layer)
          line(
            c,
            tr.path.map(([x, y]) => [x, 60 - y]),
            tr.layer === 'B.Cu' ? '#498dff' : '#ff5757',
            0.32 / H.grid
          )
      b.devices.forEach((d, i) => {
        c.save()
        c.translate(d.x, 60 - d.y)
        c.rotate((-d.r * Math.PI) / 2)
        c.fillStyle = i === sel ? '#a9caff33' : '#23315344'
        c.fillRect(1, -1.65, d.pitch - 2, 3.3)
        c.strokeStyle = '#c8dfdd'
        c.lineWidth = 0.12
        c.strokeRect(-1.9, -2, d.pitch + 3.8, 4)
        for (const x of [0, d.pitch]) {
          c.fillStyle = '#cc914e'
          c.beginPath()
          if (x) c.arc(x, 0, 1.42, 0, 7)
          else c.rect(-1.42, -1.42, 2.84, 2.84)
          c.fill()
          c.fillStyle = '#0c1517'
          c.beginPath()
          c.arc(x, 0, 0.79, 0, 7)
          c.fill()
        }
        c.fillStyle = '#f3f5ec'
        c.font = '1.7px monospace'
        c.save()
        c.translate(d.pitch / 2, -3.75)
        if (d.r === 2) c.rotate(Math.PI)
        const prefix =
          d.v < 1e-9
            ? [1e12, 'p']
            : d.v < 1e-6
              ? [1e9, 'n']
              : d.v < 0.001
                ? [1e6, 'µ']
                : d.v < 1
                  ? [1e3, 'm']
                  : d.v >= 1e3
                    ? [0.001, 'k']
                    : [1, '']
        c.fillText(
          d.ref +
            '  ' +
            Number((d.v * prefix[0]).toPrecision(4)) +
            prefix[1] +
            (d.type === 'R' ? 'Ω' : d.unit),
          0,
          0,
          15
        )
        c.restore()
        c.fillStyle = '#92c6f4'
        c.font = '1.25px monospace'
        c.fillText(d.a, 0, 3.3, 4)
        c.fillText(d.b, d.pitch, 3.3, 4)
        c.restore()
      })
      if (drag) {
        c.strokeStyle = '#fff'
        c.lineWidth = 0.18
        c.strokeRect(drag.xx - 2, 60 - drag.yy - 2, 4, 4)
      }
      return
    }
    const cols = w > 530 ? 2 : 1,
      n = Math.ceil(b.devices.length / cols),
      cell = w / cols,
      dy = Math.min(165, (h - 24) / n),
      top = (h - n * dy) / 2
    loc = (x, y) => Math.floor((y - top) / dy) * cols + Math.floor(x / cell)
    c.fillStyle = '#262a30'
    for (let x = 10; x < w; x += 18) for (let y = 10; y < h; y += 18) c.fillRect(x, y, 1, 1)
    terminals = []
    b.devices.forEach((d, i) => {
      c.save()
      c.translate(((i % cols) + 0.5) * cell, (Math.floor(i / cols) + 0.5) * dy)
      const k = Math.min(1.22, cell / 280, dy / 102)
      for (const side of [-1, 1])
        terminals.push({
          x: ((i % cols) + 0.5) * cell + side * 94 * k,
          y: (Math.floor(i / cols) + 0.5) * dy + top,
          d,
          side,
        })
      c.scale(k, k)
      const color = sel === i ? '#89daca' : '#b5bfce'
      c.strokeStyle = sel === i ? '#47766e' : '#272c33'
      c.fillStyle = '#14171c'
      c.beginPath()
      c.roundRect(-129, -46, 258, 92, 6)
      c.fill()
      c.stroke()
      line(
        c,
        [
          [-78, 0],
          [-22, 0],
        ],
        color,
        2
      )
      line(
        c,
        [
          [22, 0],
          [78, 0],
        ],
        color,
        2
      )
      if (d.type === 'R')
        line(
          c,
          [
            [-22, 0],
            [-17, -9],
            [-9, 9],
            [0, -9],
            [9, 9],
            [17, -9],
            [22, 0],
          ],
          color,
          2
        )
      if (d.type === 'C')
        for (const a of [-1, 1]) {
          line(
            c,
            [
              [22 * a, 0],
              [6 * a, 0],
            ],
            color,
            2
          )
          line(
            c,
            [
              [6 * a, -13],
              [6 * a, 13],
            ],
            color,
            2
          )
        }
      if (d.type === 'D') {
        line(
          c,
          [
            [-22, 0],
            [-11, 0],
            [-11, -12],
            [10, 0],
            [-11, 12],
            [-11, 0],
          ],
          color,
          2
        )
        line(
          c,
          [
            [10, -12],
            [10, 12],
            [10, 0],
            [22, 0],
          ],
          color,
          2
        )
      }
      if (d.type === 'V') {
        c.beginPath()
        c.arc(0, 0, 16, 0, 7)
        c.stroke()
        line(
          c,
          [
            [-22, 0],
            [-16, 0],
          ],
          color,
          2
        )
        line(
          c,
          [
            [16, 0],
            [22, 0],
          ],
          color,
          2
        )
        c.fillStyle = color
        c.fillText('+ −', 0, 0)
      }
      if (d.type === 'L') {
        c.beginPath()
        for (let j = 0; j < 4; j++) c.arc(-16.5 + 11 * j, 0, 5.5, Math.PI, 2 * Math.PI)
        c.stroke()
      }
      c.fillStyle = '#d0d9e4'
      c.fillText(d.ref + '   ' + d.v + ' ' + d.unit, 0, -28)
      c.fillText(d.a, -101, 0, 42)
      c.fillText(d.b, 101, 0, 42)
      if (wire !== null)
        for (const side of [-1, 1]) {
          c.strokeStyle = '#86ead8'
          c.lineWidth = 1.8
          c.strokeRect(side * 99 - 24, -14, 48, 28)
        }
      const current = row['i_' + d.name]
      c.fillStyle = color
      c.fillText((current * 1000).toPrecision(4) + ' mA', 0, 28)
      if (Math.abs(current) > 1e-10)
        for (const side of [-1, 1]) {
          c.beginPath()
          c.arc(side * 50 + (current > 0 ? 1 : -1) * (((t * 5) % 1) - 0.5) * 48, 0, 3.6, 0, 7)
          c.fill()
        }
      c.restore()
    })
  }
  view.onpointerdown = (e) => {
    const x = e.offsetX,
      y = e.offsetY
    if (mode === 0 && loc) {
      if (wire !== null) {
        if (dirty) return status('Rebuild before wiring', true)
        const pin = terminals.find((v) => Math.abs(x - v.x) < 34 && Math.abs(y - v.y) < 20)
        if (!pin) return status('Select a highlighted terminal, or click the wire tool to cancel')
        if (wire === '') return wiring(pin.side < 0 ? pin.d.a : pin.d.b)
        const lines = p.net.split('\n'),
          words = lines[pin.d.line].trim().split(/\s+/)
        words[pin.side < 0 ? 1 : 2] = wire
        if (words[1] === words[2]) return status('Both terminals would be on the same net', true)
        lines[pin.d.line] = words.join(' ')
        $('pcNet').value = lines.join('\n')
        wiring(null)
        stale()
        return
      }
      const i = loc(x, y)
      if (!b.devices[i] || dirty) return
      select(i)
      const f = $('pcNet'),
        l = f.value.split('\n'),
        j = b.devices[i].line,
        start = l.slice(0, j).join('\n').length + (j ? 1 : 0)
      f.focus()
      f.setSelectionRange(start, start + l[j].length)
      return
    }
    if (mode === 1 && loc) {
      const [u, v] = loc(x, y),
        i = b.devices.findIndex(
          (d) =>
            Math.abs(u - d.x - d.dx / 2) <= Math.abs(d.dx) / 2 + 2 &&
            Math.abs(v - d.y - d.dy / 2) <= Math.abs(d.dy) / 2 + 2
        )
      if (i < 0) return
      select(i)
      const d = b.devices[i]
      drag = { u: u - d.x, v: v - d.y, xx: d.x, yy: d.y }
    }
    if (mode === 2) drag = { x, y, az, el }
    if (drag) view.setPointerCapture(e.pointerId)
  }
  view.onpointermove = (e) => {
    if (!drag) return
    if (mode === 2) {
      az = drag.az + (e.offsetX - drag.x) / 100
      el = drag.el - (e.offsetY - drag.y) / 100
    }
    if (mode === 1) {
      const [u, v] = loc(e.offsetX, e.offsetY)
      drag.xx = Math.round(u - drag.u)
      drag.yy = Math.round(v - drag.v)
    }
  }
  view.onpointerup = guard(() => {
    lastShape = ''
    const a = drag
    drag = null
    if (mode === 1 && a) place(a.xx, a.yy, b.devices[sel].r)
  })
  view.onpointercancel = () => (drag = null)
  function frame(now) {
    if (!dlg.open) return
    if (now - prev < 30) {
      raf = requestAnimationFrame(frame)
      return
    }
    if (playing) t = (t + Math.max(0, Math.min(100, now - prev)) / 8000) % 1
    prev = now
    const row = b.rows[Math.round(t * (b.rows.length - 1))],
      d = b.devices[sel]
    $('pcTime').value = 1000 * t
    $('pcReadout').textContent =
      (1000 * row.t).toFixed(3) + ' ms  /  D' + p.pin + ' ' + (row.command ? 'HIGH' : 'LOW')
    b.devices.forEach(
      (v, i) =>
        ($('pcParts').children[i].lastChild.textContent =
          (1000 * row['i_' + v.name]).toPrecision(4) + ' mA')
    )
    const shapeKey = [view.clientWidth, view.clientHeight, az, el, sel, mode].join('/')
    if (mode === 0 || ((mode === 1 || mode === 2) && (drag || lastShape !== shapeKey))) paint(row)
    lastShape = shapeKey
    const [c, w, h] = canvas('pcScope'),
      value = (r) => (r['v_' + d.a] ?? 0) - (r['v_' + d.b] ?? 0)
    let lo = 0,
      hi = 0.001
    for (const r of b.rows) {
      lo = Math.min(lo, value(r))
      hi = Math.max(hi, value(r))
    }
    const y = (v) => h - 14 - ((h - 28) * (v - lo)) / (hi - lo)
    line(
      c,
      [
        [0, y(0)],
        [w, y(0)],
      ],
      '#55616b'
    )
    line(
      c,
      b.rows.map((r, i) => [(i * w) / (b.rows.length - 1), y(value(r))]),
      '#95e1cb',
      1.6
    )
    line(
      c,
      [
        [t * w, 0],
        [t * w, h],
      ],
      '#fff9'
    )
    c.fillStyle = '#aaa'
    c.fillText(hi.toPrecision(3) + ' V', 1, 10)
    c.fillText(lo.toPrecision(3) + ' V', 1, h - 2)
    $('pcInfo').textContent = d.ref + '  ' + value(row).toPrecision(5) + ' V'
    raf = requestAnimationFrame(frame)
  }
  $('pcOpen').onclick = () => {
    if (dlg.open) return
    dlg.showModal()
    try {
      if (!b) load(JSON.parse(localStorage.getItem(key)) || H.initial)
    } catch {
      load(H.initial)
    }
    prev = performance.now()
    raf = requestAnimationFrame(frame)
  }
  let proposal, undo
  function peak(result, key) {
    return result.rows.reduce((m, r) => Math.max(m, Math.abs(r['i_' + key])), 0)
  }
  $('pcPreview').onclick = guard(async () => {
    proposal = null
    $('pcApply').disabled = true
    if (dirty) throw Error('Rebuild the draft before requesting a change')
    const original = p,
      q = $('pcAsk').value.trim()
    let text = q.replace(/^set\s+/i, '').replace(/\s*(?:to|=)\s*/i, ' ')
    const pattern = /^([RCLD]\w{0,19})\s+([0-9.eE+-]+(?:[punmkKMG]|meg)?)$/
    if (!pattern.test(text)) {
      if (!globalThis.LanguageModel || (await LanguageModel.availability()) !== 'available')
        throw Error('Use Set R1 to 2k. This browser has no ready local model.')
      const model = await LanguageModel.create()
      try {
        text = (
          await model.prompt(
            'Return one passive component edit, only its name and new SI value separated by a space, e.g. R1 2k. If ambiguous return UNKNOWN. Circuit:\n' +
              p.net +
              '\nRequest: ' +
              q
          )
        ).trim()
      } finally {
        model.destroy()
      }
    }
    if (p !== original || dirty || q !== $('pcAsk').value.trim()) return
    const [, name, value] = pattern.exec(text) || [],
      d = b.devices.find((v) => v.name === name)
    if (!d) throw Error('No matching branch. Try Set R1 to 2k.')
    const lines = p.net.split('\n')
    lines[d.line] = [name, d.a, d.b, value].join(' ')
    const next = { ...p, net: lines.join('\n') },
      test = H.compile(next)
    if (test.errors.length) throw Error(test.errors[0])
    proposal = { original, next }
    $('pcNote').textContent =
      name +
      '  ' +
      d.v +
      ' → ' +
      Circuit.number(value) +
      ' ' +
      d.unit +
      ' · peak |I| ' +
      (1000 * peak(b, name)).toPrecision(4) +
      ' → ' +
      (1000 * peak(test, name)).toPrecision(4) +
      ' mA'
    $('pcApply').disabled = false
  })
  $('pcAsk').oninput = () => {
    $('pcApply').disabled = true
    proposal = null
  }
  $('pcApply').onclick = guard(() => {
    if (!proposal || p !== proposal.original || dirty)
      throw Error('Preview again for this revision')
    const old = p
    load(proposal.next)
    undo = { old, current: p }
    $('pcUndo').disabled = false
  })
  $('pcUndo').onclick = guard(() => {
    if (!undo || dirty || undo.current !== p) throw Error('Revision changed')
    load(undo.old)
  })
  let peer, channel, received
  function drop() {
    const old = peer
    peer = channel = received = null
    old?.close()
    $('pcSignal').value = ''
    $('pcPeer').textContent = 'Disconnected'
    $('pcShare').disabled = $('pcReceive').disabled = true
  }
  function connect() {
    drop()
    const conn = (peer = new RTCPeerConnection({ iceServers: [] }))
    conn.onconnectionstatechange = () => {
      if (peer === conn && ['failed', 'closed'].includes(conn.connectionState)) drop()
    }
    return conn
  }
  function listen(ch) {
    channel = ch
    ch.onopen = () => {
      if (channel === ch) {
        $('pcPeer').textContent = 'Connected · send only what you want to share'
        $('pcShare').disabled = false
        $('pcSignal').value = ''
      }
    }
    ch.onclose = () => {
      if (ch === channel) drop()
    }
    ch.onmessage = (e) => {
      if (ch !== channel || typeof e.data !== 'string' || e.data.length > 32768) return
      try {
        const candidate = JSON.parse(e.data)
        if (typeof candidate.net !== 'string') return
        received = candidate
        $('pcReceive').disabled = false
        $('pcPeer').textContent = 'Revision received · ' + candidate.net.slice(0, 260)
      } catch {}
    }
  }
  async function gather(conn, desc) {
    await conn.setLocalDescription(desc)
    if (conn.iceGatheringState !== 'complete')
      await new Promise((resolve) => {
        conn.onicegatheringstatechange = () => {
          if (conn.iceGatheringState === 'complete') resolve()
        }
        setTimeout(resolve, 4000)
      })
    if (conn !== peer) return
    $('pcSignal').value = JSON.stringify(conn.localDescription)
    $('pcSignal').select()
    $('pcPeer').textContent = 'Copy this ' + desc.type + ' to the other browser'
  }
  function signal(type) {
    const d = JSON.parse($('pcSignal').value)
    if (d.type !== type || typeof d.sdp !== 'string' || d.sdp.length > 32768)
      throw Error('Paste the ' + type)
    return { type, sdp: d.sdp }
  }
  $('pcOffer').onclick = guard(async () => {
    const c = connect()
    listen(c.createDataChannel('pcb'))
    await gather(c, await c.createOffer())
  })
  $('pcAnswer').onclick = guard(async () => {
    const offer = signal('offer'),
      c = connect()
    c.ondatachannel = (e) => {
      if (c === peer) listen(e.channel)
    }
    await c.setRemoteDescription(offer)
    await gather(c, await c.createAnswer())
  })
  $('pcJoin').onclick = guard(async () => {
    if (!peer) throw Error('Create an offer first')
    const conn = peer
    await peer.setRemoteDescription(signal('answer'))
    setTimeout(() => {
      if (conn === peer && channel?.readyState !== 'open')
        $('pcPeer').textContent =
          'Direct link unavailable. Exchange saved JSON files or use a local room.'
    }, 8000)
  })
  function localRoom(code) {
    if (!/^[a-f0-9]{24}$/.test(code)) throw Error('Paste a local room code')
    drop()
    const bus = (peer = new BroadcastChannel('flighttrace-pcb-' + code))
    bus.send = (msg) => bus.postMessage(msg)
    listen(bus)
    bus.onopen()
    $('pcSignal').value = code
    $('pcSignal').select()
    $('pcPeer').textContent = 'Local room · join with this code in another tab before sending'
  }
  $('pcStartLocal').onclick = guard(() =>
    localRoom(
      Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) =>
        n.toString(16).padStart(2, '0')
      ).join('')
    )
  )
  $('pcJoinLocal').onclick = guard(() => localRoom($('pcSignal').value.trim()))
  $('pcDrop').onclick = drop
  $('pcShare').onclick = guard(() => {
    if (dirty) throw Error('Rebuild before sharing')
    channel.send(JSON.stringify(p))
    $('pcPeer').textContent = 'Board revision sent'
  })
  $('pcReceive').onclick = guard(() => {
    if (received && confirm('Replace this board with the received revision?')) {
      load(received)
      received = null
      $('pcReceive').disabled = true
    }
  })
  dlg.onclose = () => {
    cancelAnimationFrame(raf)
    if (peer) drop()
  }
  $('pcClose').onclick = () => dlg.close()
})()
