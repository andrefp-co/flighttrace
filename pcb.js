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
    'V1 sensor 0 3.3\nR1 sensor adc 1k\nC1 adc 0 100n',
    'V1 signal 0 5\nR1 signal sense 3300\nR2 sense 0 4700\nC1 sense 0 100n',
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
  $('toBoard').onclick = () => $('pcOpen').click()
  for (const name of Object.keys(Ecad.library.diodes)) $('pcDiode').add(new Option(name, name))
  const zoom = { s: 1, x: 0, y: 0 }
  let previousLayout, pan
  function fit() {
    Object.assign(zoom, { s: 1, x: 0, y: 0 })
    lastShape = ''
  }
  $('pcFit').onclick = fit
  $('pcHighlight').onchange = () => (lastShape = '')
  view.onwheel = (e) => {
    if (mode > 1) return
    e.preventDefault()
    const s = Math.min(5, Math.max(0.55, zoom.s * Math.exp(-e.deltaY * 0.0015)))
    zoom.x = e.offsetX - ((e.offsetX - zoom.x) * s) / zoom.s
    zoom.y = e.offsetY - ((e.offsetY - zoom.y) * s) / zoom.s
    zoom.s = s
    lastShape = ''
  }
  $('pcChange').onclick = guard(() => {
    if (dirty) throw Error('Rebuild the draft first')
    const d = b.devices[sel],
      lines = p.net.split('\n'),
      v = $('pcValue').value.trim()
    if (!v || /[\r\n]/.test(v)) throw Error('Enter a value')
    lines[d.line] = [d.name, d.a, d.b, Ecad.library.lines[v] || v].join(' ')
    load({ ...p, net: lines.join('\n') })
  })
  function select(i) {
    $('scopeResult').textContent = 'Selected branch · time_s,voltage_v'
    sel = i
    Live.select(i)
    const d = b.devices[i]
    $('pcX').value = (d.x * H.grid).toFixed(3)
    $('pcY').value = (d.y * H.grid).toFixed(3)
    $('pcInspect').textContent =
      d.ref +
      '   ' +
      d.label +
      '   ' +
      d.packageName +
      '\n1 ' +
      (d.type === 'D' ? 'K  ' : '') +
      d.pins[0] +
      '     2 ' +
      (d.type === 'D' ? 'A  ' : '') +
      d.pins[1] +
      '\nOrigin  ' +
      (d.x * H.grid).toFixed(3) +
      ' / ' +
      (d.y * H.grid).toFixed(3) +
      ' mm    ' +
      90 * d.r +
      '°' +
      '\n' +
      (d.part.rating || '') +
      '\n' +
      (d.part.issues.join(' ') || '')
    $('pcValue').value = p.net.split('\n')[d.line].trim().split(/\s+/).slice(3).join(' ')
    $('pcChange').disabled = dirty
    ;[...$('pcParts').children].forEach((v, j) => v.setAttribute('aria-pressed', i === j))
  }
  function stale() {
    Live.cancel()
    $('liveBoard').hidden = true
    dirty = true
    $('draftBoard').hidden = false
    dlg.classList.add('unbuilt')
    capture()
    describe()
    $('pcChange').disabled = true
    for (const id of [
      'pcProject',
      'pcKi',
      'pcPack',
      'pcCad',
      'boardReturn',
      'pcSend',
      'pcSave',
      'pcBom',
      'pcIno',
    ])
      $(id).disabled = true
    status('Draft changed · rebuild to refresh the last simulation', true)
  }
  function cleanBoard(data) {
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
    return data
  }
  function load(data, syncing = true) {
    data = cleanBoard(data)
    $('pcUndo').disabled = $('pcApply').disabled = true
    $('pcNote').textContent = 'Set a passive value, or use the on-device model when available.'

    const result = H.compile(data)
    previousLayout = null
    $('pcBack').disabled = true
    p = structuredClone(data)
    p.layout ??= {}
    $('pcLayer').value = p.returnLayer
    b = result
    if (currentBoard().reviewData)
      currentBoard().reviewData = BoardChecks.reconcile(b, currentBoard().reviewData)
    mesh = null
    dirty = false
    $('draftBoard').hidden = true
    dlg.classList.remove('unbuilt')
    for (const k of ['Net', 'On', 'Off', 'Pin']) $('pc' + k).value = p[k.toLowerCase()]
    const pick = $('pcHighlight'),
      before = pick.value
    pick.replaceChildren(new Option('All nets', ''))
    for (const net of new Set(b.pads.map((p) => p[2])))
      pick.add(new Option(net === '0' ? 'GND' : net, net))
    pick.value = [...pick.options].some((o) => o.value === before) ? before : ''
    $('pcParts').replaceChildren()
    b.devices.forEach((d, i) => {
      let item = document.createElement('button')
      item.append(d.ref + '  ' + d.label, document.createElement('span'))
      item.onclick = () => select(i)
      $('pcParts').append(item)
    })
    select(Math.min(sel, b.devices.length - 1))
    const pass = !b.errors.length
    for (const id of [
      'pcProject',
      'pcKi',
      'pcPack',
      'pcCad',
      'boardReturn',
      'pcSend',
      'pcSave',
      'pcBom',
      'pcIno',
    ])
      $(id).disabled =
        !pass && ['pcProject', 'pcKi', 'pcPack', 'pcCad', 'boardReturn', 'pcBom'].includes(id)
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
    $('pcIno').disabled = result.fixed
    for (const key of ['pcPin', 'pcOn', 'pcOff']) $(key).disabled = result.fixed
    if (currentBoard().sheet && currentBoard().sheetNet !== data.net) {
      const old = currentBoard().sheet
      const fresh = SheetDesign.fromNet(data.net)
      for (const d of fresh.parts) {
        const prev = old.parts.find((q) => q.ref === d.ref)
        if (prev) for (const k of ['page', 'turn', 'x', 'y', 'theta', 'capacity']) d[k] = prev[k]
      }
      currentBoard().sheet = { ...old, dc: fresh.dc, parts: fresh.parts }
      currentBoard().sheetNet = data.net
    }
    capture()
    describe()
    show(mode)
    if (syncing) syncMount()
  }
  function syncMount() {
    if (!dirty && !b.errors.length)
      window.dispatchEvent(new CustomEvent('boardbuilt', { detail: currentBoard().id }))
    if (dirty || b.errors.length) return
    const item = currentBoard()
    if (!Designer.save()?.parts.some((a) => a.boardId === item.id)) return
    try {
      if (Designer.mount(item.id, item.name, H.models(b), stamp(b), true))
        $('pcState').textContent += '   /   CAD synced'
    } catch (e) {
      status('CAD sync paused · ' + e.message, true)
    }
  }
  function liveCheck() {
    if (dlg.open && mode === 5 && !dirty)
      Live.check(p, b, {
        select,
        index: () => sel,
        move: (x, y, r) => guard(() => place(x, y, r))(),
      })
    else Live.cancel()
  }
  $('liveRetry').onclick = liveCheck
  window.addEventListener('engineschanged', liveCheck)
  $('boardName').addEventListener('change', syncMount)
  window.addEventListener('sketchclosed', () => {
    for (const item of boards) {
      if (
        item.draft ||
        item.result.errors.length ||
        !Designer.save()?.parts.some((a) => a.boardId === item.id)
      )
        continue
      try {
        Designer.mount(item.id, item.name, H.models(item.result), stamp(item.result), true)
      } catch (e) {
        status('CAD sync paused · ' + e.message, true)
      }
    }
  })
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
    if (mode !== i) fit()
    mode = i
    $('pcPosition').hidden = i !== 1
    $('pcFit').hidden = $('pcHighlight').hidden = i > 1
    tabs.forEach((v, j) => v.setAttribute('aria-pressed', i === j))
    $('pcLabel').textContent = [
      'Sheet 01  ·  Scroll to zoom  /  Shift drag to pan',
      'PCB  ·  0.635 mm grid',
      'Drag to orbit  /  Component envelopes',
      'Arduino  /  Drive through a buffer',
      'Parts  /  SI units',
      'Select a part  /  Drag a footprint  /  Probe a net',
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
    $('liveBoard').hidden = i !== 5 || dirty
    liveCheck()
    $('pcText').hidden = i < 3 || i === 5
    $('pcText').textContent =
      i === 3
        ? (b.sketch ?? 'DC rails use external supplies. No firmware drive.')
        : b.devices
            .map((d) =>
              [
                d.ref,
                d.label,
                (d.pitch * H.grid).toFixed(2) + ' mm',
                '1 ' + d.pins[0] + '   2 ' + d.pins[1],
              ]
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
  $('rebuildNow').onclick = $('pcRun').onclick = guard(() => load(read()))
  $('pcLoad').onclick = guard(() => {
    const select = $('pcDemo')
    load({ ...H.initial, net: demos[select.selectedIndex] })
    const item = currentBoard()
    if (item.name.endsWith(' · example') || /^Board [0-9]+$/.test(item.name)) {
      item.name = select.selectedOptions[0].text + ' · example'
      for (const [k, el] of Object.entries(controls)) el.value = item.feed[k]
      $('boardName').value = item.name
      drawOptions()
    }
  })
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
  function archive(files, name) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([H.zip(files)], { type: 'application/zip' }))
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 15000)
  }
  $('pcPack').onclick = current(() => archive(H.files(p), 'FlightTrace-board.zip'))
  $('pcProject').onclick = current(() => {
    archive(NativeDesign.project(p), 'FlightTrace-KiCad.zip')
    status('Extract the ZIP and open board.kicad_pro in KiCad. Keep both libraries beside it.')
  })
  $('boardReturn').onclick = $('pcCad').onclick = current(() => {
    const item = currentBoard()
    Designer.mount(item.id, item.name, H.models(b), stamp(b))
    dlg.close()
    $('modelTab').click()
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
        { R: '10k', C: '1u', L: '1m', D: Ecad.library.lines[$('pcDiode').value] }[k]
      stale()
      $('pcNet').focus()
    }
  function place(x, y, r) {
    if (dirty) return status('Rebuild before moving components', true)
    const d = b.devices[sel]
    const old = p
    load({ ...p, layout: { ...p.layout, [d.name]: [x, y, r] } })
    previousLayout = old
    $('pcBack').disabled = false
  }
  $('pcBack').onclick = guard(() => {
    if (!dirty && previousLayout) load(previousLayout)
  })
  $('pcMove').onclick = guard(() =>
    place(
      Math.round($('pcX').valueAsNumber / H.grid),
      Math.round($('pcY').valueAsNumber / H.grid),
      b.devices[sel].r
    )
  )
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
    const active = $('pcHighlight').value
    c.translate(zoom.x, zoom.y)
    c.scale(zoom.s, zoom.s)
    if (mode === 1) {
      const s = Math.min((w - 46) / 80, (h - 80) / 60)
      c.translate(w / 2 - 40 * s, h / 2 - 30 * s)
      c.scale(s, s)
      loc = (x, y) => [40 + (x - w / 2) / s, 30 - (y - h / 2) / s]
      c.fillStyle = '#191919'
      c.fillRect(0, 0, 80, 60)
      c.strokeStyle = '#e8d17b'
      c.lineWidth = 0.14
      c.strokeRect(0, 0, 80, 60)
      c.font = '1.4px monospace'
      c.fillStyle = '#b4b4b4'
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
            active
              ? active === tr.net
                ? '#ffdc55'
                : '#474747'
              : tr.layer === 'B.Cu'
                ? '#8d8d8d'
                : '#ff5757',
            0.32 / H.grid
          )
      b.devices.forEach((d, i) => {
        c.save()
        c.translate(d.x, 60 - d.y)
        c.rotate((-d.r * Math.PI) / 2)
        c.fillStyle = i === sel ? '#cacaca33' : '#33333344'
        c.fillRect(1, -1.65, d.pitch - 2, 3.3)
        c.strokeStyle = '#c8dfdd'
        c.lineWidth = 0.12
        c.strokeRect(-1.9, -2, d.pitch + 3.8, 4)
        for (const x of [0, d.pitch]) {
          c.fillStyle = active === d.pads[x ? 1 : 0][2] ? '#ffed70' : '#cc914e'
          c.beginPath()
          if (d.pin[x ? 1 : 0] !== 1) c.arc(x, 0, 1.42, 0, 7)
          else c.rect(x - 1.42, -1.42, 2.84, 2.84)
          c.fill()
          c.fillStyle = '#131313'
          c.beginPath()
          c.arc(x, 0, 0.79, 0, 7)
          c.fill()
        }
        c.fillStyle = '#f3f5ec'
        c.font = '1.7px monospace'
        c.save()
        c.translate(d.pitch / 2, -3.75)
        if (d.r === 2) c.rotate(Math.PI)
        c.fillText(d.ref + '  ' + d.label, 0, 0, 16)
        c.restore()
        c.fillStyle = '#c0c0c0'
        c.font = '1.25px monospace'
        c.fillText(d.a, 0, 3.3, 4)
        c.fillText(d.b, d.pitch, 3.3, 4)
        if (d.type === 'D') c.fillRect(d.pitch - 3.3, -1.58, 0.55, 3.16)
        c.restore()
      })
      if (drag) {
        c.strokeStyle = '#fff'
        c.lineWidth = 0.18
        c.strokeRect(drag.xx - 2, 60 - drag.yy - 2, 4, 4)
      }
      return
    }
    // Draw single-chain networks as a ladder. Preserve named terminals for arbitrary topologies.
    const devices = b.devices,
      source = devices.find((d) => d.type === 'V'),
      series = devices.filter((d) => d.b !== '0'),
      shunts = devices.filter((d) => d !== source && d.b === '0')
    const chain = [source.a]
    const ladder =
      series.every((d) => {
        if (chain.at(-1) !== d.a || chain.includes(d.b)) return false
        chain.push(d.b)
        return true
      }) &&
      shunts.every((d) => d.a === chain.at(-1)) &&
      shunts.length
    const cols = ladder
      ? series.length + shunts.length + (series.length ? 0 : 1)
      : Math.max(2, Math.ceil(Math.sqrt(devices.length)))
    const W = ladder ? (cols - 1) * 225 + 290 : cols * 280,
      sheetHeight = ladder ? 438 : Math.ceil(devices.length / cols) * 154 + 100
    const scale = Math.min((w - 16) / W, (h - 16) / sheetHeight, 1.65),
      ox = (w - W * scale) / 2,
      oy = (h - sheetHeight * scale) / 2
    c.fillStyle = '#f7f8f7'
    c.fillRect(-zoom.x / zoom.s, -zoom.y / zoom.s, w / zoom.s, h / zoom.s)
    c.translate(ox, oy)
    c.scale(scale, scale)
    c.fillStyle = '#cccccc'
    for (let x = 5; x < W; x += 12)
      for (let y = 5; y < sheetHeight; y += 12) c.fillRect(x, y, 1.2, 1.2)
    c.strokeStyle = '#c0c0c0'
    c.strokeRect(3, 3, W - 6, sheetHeight - 6)
    c.fillStyle = '#595959'
    c.textAlign = 'left'
    const badge = $('swPaper'),
      word = $('swPrint')
    if (badge.naturalWidth) c.drawImage(badge, 16, 10, 24, 28)
    if (word.naturalWidth) {
      c.save()
      c.filter = 'brightness(0)'
      c.drawImage(word, 47, 18, 60, 12)
      c.restore()
    }
    c.fillText('/    ' + (ladder ? 'TRANSIENT ANALYSIS' : 'NAMED NETS') + '    /    01', 116, 24)
    c.textAlign = 'right'
    c.fillText(
      (1000 * row.t).toFixed(3) + ' ms     ' + devices.length + ' PARTS',
      W - 18,
      sheetHeight - 20
    )
    c.textAlign = 'center'
    const Y = 105,
      G = 315,
      X = (i) => 110 + i * 225,
      ink = (n) => (!active ? '#167158' : active === n ? '#696969' : '#ababab')
    const link = (n, pts) => line(c, pts, ink(n), active === n ? 3 : 1.8)
    if (ladder) {
      link('0', [
        [X(0), G],
        [X(cols - 1), G],
      ])
      link(chain.at(-1), [
        [X(series.length), Y],
        [X(cols - 1), Y],
      ])
      for (let i = 0; i < cols; i++) {
        const x = X(i),
          n = chain[Math.min(i, chain.length - 1)]
        c.fillStyle = ink(n)
        if (i < chain.length) {
          c.fillText(n, x, Y - 38)
          c.fillText((row['v_' + n] ?? 0).toFixed(3) + ' V', x, Y - 21)
        }
        if (i >= series.length && i && i < cols - 1)
          for (const y of [Y, G]) {
            c.fillStyle = ink(y === Y ? n : '0')
            c.beginPath()
            c.arc(x, y, 3.6, 0, 7)
            c.fill()
          }
      }
      const x = X(0)
      link('0', [
        [x, G],
        [x, G + 18],
        [x - 10, G + 18],
        [x, G + 29],
        [x + 10, G + 18],
        [x, G + 18],
      ])
      c.fillStyle = ink('0')
      c.fillText('GND', x, G + 43)
    }
    terminals = []
    const hits = []
    loc = (x, y) => hits.findIndex((q) => Math.abs(x - q.x) < q.w && Math.abs(y - q.y) < q.h)
    devices.forEach((d, i) => {
      const seriesIndex = series.indexOf(d),
        vertical = ladder && seriesIndex < 0
      const x = ladder
        ? vertical
          ? X(d === source ? 0 : cols - shunts.length + shunts.indexOf(d))
          : X(seriesIndex) + 112.5
        : ((i % cols) + 0.5) * 280
      const y = ladder ? (vertical ? 210 : Y) : 100 + Math.floor(i / cols) * 154
      const half = ladder ? (vertical ? 105 : 112.5) : 90
      hits.push({
        x: ox + scale * x,
        y: oy + scale * y,
        w: scale * (vertical ? 76 : 83),
        h: scale * (vertical ? 78 : 55),
      })
      c.save()
      c.translate(x, y)
      if (vertical) c.rotate(Math.PI / 2)
      const color = sel === i ? '#565656' : '#802221'
      for (const side of [-1, 1]) {
        const n = side < 0 ? d.a : d.b
        link(n, [
          [side * 22, 0],
          [side * half, 0],
        ])
        terminals.push({
          x: ox + scale * (x + (vertical ? 0 : side * 62)),
          y: oy + scale * (y + (vertical ? side * 62 : 0)),
          d,
          side,
        })
        if (wire !== null) {
          c.fillStyle = '#707070'
          c.beginPath()
          c.arc(side * 62, 0, 7, 0, 7)
          c.fill()
        }
      }
      c.strokeStyle = color
      c.lineWidth = 2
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
      const current = row['i_' + d.name]
      c.save()
      if (vertical) c.rotate(-Math.PI / 2)
      c.fillStyle = color
      c.textAlign = vertical ? 'left' : 'center'
      c.font = 'bold 14px monospace'
      c.fillText(d.ref, vertical ? 24 : 0, vertical ? -17 : -39)
      c.font = '13px monospace'
      c.fillText(d.label, vertical ? 24 : 0, vertical ? 1 : -21, 116)
      c.fillStyle = '#535353'
      c.fillText(
        Number((current * 1000).toPrecision(3)) + ' mA',
        vertical ? 24 : 0,
        vertical ? 21 : 26,
        120
      )
      if (!ladder) {
        c.fillText(d.a, -99, -14, 70)
        c.fillText(d.b, 99, -14, 70)
      }
      c.restore()
      c.fillStyle = '#6b6b6b'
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
    if (mode < 2 && (e.shiftKey || e.button === 1)) {
      pan = [e.offsetX - zoom.x, e.offsetY - zoom.y]
      view.setPointerCapture(e.pointerId)
      return
    }
    const x = mode === 2 ? e.offsetX : (e.offsetX - zoom.x) / zoom.s,
      y = mode === 2 ? e.offsetY : (e.offsetY - zoom.y) / zoom.s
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
    if (pan) {
      zoom.x = e.offsetX - pan[0]
      zoom.y = e.offsetY - pan[1]
      lastShape = ''
      return
    }
    if (!drag) return
    if (mode === 2) {
      az = drag.az + (e.offsetX - drag.x) / 100
      el = drag.el - (e.offsetY - drag.y) / 100
    }
    if (mode === 1) {
      const [u, v] = loc((e.offsetX - zoom.x) / zoom.s, (e.offsetY - zoom.y) / zoom.s)
      drag.xx = Math.round(u - drag.u)
      drag.yy = Math.round(v - drag.v)
    }
  }
  view.onpointerup = guard(() => {
    lastShape = ''
    pan = null
    const a = drag
    drag = null
    if (mode === 1 && a) place(a.xx, a.yy, b.devices[sel].r)
  })
  view.onpointercancel = () => (pan = drag = null)
  function frame(now) {
    if (!dlg.open) return
    if (now - prev < 30) {
      raf = requestAnimationFrame(frame)
      return
    }
    if (dirty) {
      $('pcReadout').textContent = 'Simulation pending'
      prev = now
      raf = requestAnimationFrame(frame)
      return
    }
    if (playing) t = (t + Math.max(0, Math.min(100, now - prev)) / 8000) % 1
    prev = now
    const row = b.rows[Math.round(t * (b.rows.length - 1))],
      d = b.devices[sel]
    $('pcTime').value = 1000 * t
    $('pcReadout').textContent =
      (1000 * row.t).toFixed(3) +
      (b.fixed ? ' ms / DC rails' : ' ms  /  D' + p.pin + ' ' + (row.command ? 'HIGH' : 'LOW'))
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
      '#5f5f5f'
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
    liveCheck()
    setRunning(false)
    describe()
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
    if (d.type === 'D') throw Error('Use the selection inspector for diode models')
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
    Live.cancel()
    cancelAnimationFrame(raf)
    if (peer) drop()
    if (!$('powerDesk').hidden) testPower()
  }
  // A board lives in the same revision as the airframe, including unreconstructed text.
  // Keep compiled results out of JSON and derive power from the solver on every restore.
  let boards = [],
    active = 0,
    pendingSheet = null
  const fresh = (id = 1) => ({
    id,
    name: id === 1 ? 'RC pulse · example' : 'Board ' + id,
    policy: 'off',
    watts: '0',
    feed: { ...Distribution.defaults },
    built: { ...structuredClone(H.initial), returnLayer: 'F.Cu' },
    draft: null,
  })
  const currentBoard = () => boards[active]
  const pulse = (result) => {
    const end = result.rows.at(-1)
    return Math.max(0, end.energy_j / end.t)
  }
  function capture() {
    const item = currentBoard()
    if (!item || !p) return
    item.built = p
    item.result = b
    item.draft = dirty
      ? Object.fromEntries(['Net', 'Pin', 'On', 'Off'].map((k) => [k, $('pc' + k).value]))
      : null
  }
  let serial = 1
  function nextId() {
    if (serial < 999999) return ++serial
    // Past the largest id a saved project accepts, reuse the lowest free one.
    let id = 1
    while (boards.some((q) => q.id === id)) id++
    return id
  }
  function saveBoards() {
    capture()
    return {
      active,
      serial,
      ...(pendingSheet ? { pendingSheet } : {}),
      items: boards.map(({ id, name, built, draft, policy, watts, feed, sheet, reviewData }) => ({
        ...(reviewData ? { reviewData } : {}),
        ...(sheet ? { sheet } : {}),
        feed,
        id,
        name,
        built,
        draft,
        policy,
        watts,
      })),
    }
  }
  function validateBoards(raw) {
    if (raw === undefined) return
    if (
      !Number.isInteger(raw?.active) ||
      !Array.isArray(raw.items) ||
      !raw.items.length ||
      raw.items.length > 8 ||
      raw.active < 0 ||
      raw.active >= raw.items.length
    )
      throw Error('Invalid project boards')
    if (raw.pendingSheet) SheetDesign.validate(raw.pendingSheet)
    const seen = new Set()
    for (const item of raw.items) {
      if (item.sheet) SheetDesign.validate(item.sheet)
      if (item.reviewData) BoardChecks.valid(item.reviewData)
      const { id, name, built, draft, policy, watts } = item
      if (
        !Number.isInteger(id) ||
        id < 1 ||
        id > 999999 ||
        seen.has(id) ||
        typeof name !== 'string' ||
        name.length > 48 ||
        !['off', 'pulse', 'manual'].includes(policy) ||
        typeof watts !== 'string' ||
        watts.length > 30 ||
        !Number.isFinite(+watts) ||
        JSON.stringify(item).length > 55000
      )
        throw Error('Invalid board entry')
      if (item.feed !== undefined) Distribution.validate(item.feed)
      seen.add(id)
      if (
        draft !== null &&
        ['Net', 'Pin', 'On', 'Off'].some(
          (k) => typeof draft?.[k] !== 'string' || draft[k].length > (k === 'Net' ? 4096 : 80)
        )
      )
        throw Error('Invalid board draft')
      H.compile(cleanBoard(built))
    }
  }
  function switchBoard(i) {
    active = i
    const item = currentBoard(),
      draft = item.draft
    if (peer) drop()
    proposal = undo = null
    for (const [k, el] of Object.entries(controls)) el.value = item.feed[k]
    $('boardName').value = item.name
    $('boardPolicy').value = item.policy
    $('boardWatts').value = item.watts
    sel = 0
    fit()
    load(item.built, false)
    if (draft) {
      for (const k of ['Net', 'Pin', 'On', 'Off']) $('pc' + k).value = draft[k]
      stale()
    }
    describe()
  }
  function restoreBoards(raw) {
    const src = raw || { active: 0, items: [fresh()] }
    pendingSheet = src.pendingSheet || null
    boards = src.items.map(
      ({
        id,
        name,
        built,
        draft,
        policy,
        watts,
        sheet,
        reviewData,
        feed = Distribution.defaults,
      }) => {
        const data = cleanBoard(built)
        return {
          id,
          name,
          built: data,
          sheet,
          sheetNet: data.net,
          reviewData,
          draft,
          policy,
          watts,
          feed: { ...feed },
          result: H.compile(data),
        }
      }
    )
    serial = Math.max(
      ...boards.map((q) => q.id),
      Number.isInteger(src.serial) && src.serial < 999999 ? src.serial : 1
    )
    switchBoard(src.active)
  }
  function drawOptions() {
    $('boardList').replaceChildren(
      ...boards.map((item, i) => new Option('B' + item.id + '  /  ' + (item.name || 'Untitled'), i))
    )
    $('boardList').selectedIndex = active
    $('newBoard').disabled = boards.length >= 8
    $('removeBoard').disabled = boards.length < 2
  }
  const controls = {}
  function feedView() {
    const item = currentBoard(),
      cfg = item.feed
    const output = $('feedResult')
    try {
      if (dirty) throw Error('Rebuild for a pulse estimate')
      const d = demands()[active]
      const lines = Distribution.thermal(b, cfg).map(
        (r) =>
          r.ref + '  ' + (r.avg * 1000).toPrecision(3) + ' mW  ' + r.temperature.toFixed(2) + ' °C'
      )
      output.textContent = [
        d.problem || d.branch?.label || 'Excluded',
        'Cold-cycle heat estimate',
        ...lines,
      ].join('\n')
    } catch (e) {
      output.textContent = e.message
    }
  }
  for (const [k, title, options] of [
    ['route', 'Feed', ['ideal', 'manual', 'cad']],
    ['rail', 'Rail · V', [3.3, 5, 12, 24, 28]],
    ['gauge', 'Copper AWG', Array.from({ length: 21 }, (_, i) => 10 + i)],
    ['length', 'One way · m'],
    ['contact', 'Contacts · mΩ'],
    ['limit', 'Trip · A'],
    ['ambient', 'Air · °C'],
    ['theta', 'Thermal · K/W'],
  ]) {
    const el = (controls[k] = add(
      add($('feedFields'), 'label', title),
      options ? 'select' : 'input'
    ))
    el.id = 'feed_' + k
    if (options)
      for (const opt of options)
        el.add(
          new Option({ ideal: 'Ideal', manual: 'Fixed length', cad: 'CAD origin' }[opt] || opt, opt)
        )
    else {
      el.type = 'number'
      el.step = 'any'
    }
    el.onchange = () => {
      const item = currentBoard(),
        changed = {
          ...item.feed,
          [k]: k === 'route' ? el.value : el.value === '' ? NaN : +el.value,
        }
      try {
        Distribution.validate(changed)
        item.feed = changed
        feedView()
      } catch (e) {
        el.value = item.feed[k]
        $('feedResult').textContent = e.message
      }
    }
  }
  function describe() {
    feedView()
    drawOptions()
    const item = currentBoard()
    $('boardWatts').parentElement.hidden = item.policy !== 'manual'
    $('boardProject').textContent = $('projectName').value + '  /  B' + item.id
    $('pcLocal').textContent =
      'Included in project JSON and snapshots. ' +
      (dirty
        ? 'Draft pending rebuild.'
        : 'Last build · ' + (pulse(b) * 1000).toPrecision(4) + ' mW interval average.')
    $('boardReturn').textContent = Designer.save()?.parts.some((a) => a.boardId === item.id)
      ? 'Update in CAD'
      : 'Mount in CAD'
  }
  const stamp = (result) =>
    JSON.stringify(result.devices.map((d) => [d.ref, d.type, d.x, d.y, d.dx, d.dy, d.pitch]))
  function demands() {
    capture()
    const parts = Designer.save()?.parts || []
    return boards.map((item) => {
      const { policy, result, draft, watts } = item
      const invalid =
        policy === 'pulse' && (draft || result.errors.length || result.warnings.length)
      const value =
        policy === 'manual' ? (watts === '' ? NaN : +watts) : policy === 'pulse' ? pulse(result) : 0
      let branch
      if (!invalid && policy !== 'off') {
        try {
          if (
            result.devices.filter((d) => d.type === 'V').length > 1 &&
            item.feed.route !== 'ideal'
          )
            throw Error('Use ideal aggregate for multiple rails, or model each rail separately')
          if (
            policy === 'pulse' &&
            item.feed.route !== 'ideal' &&
            result.devices.find((d) => d.type === 'V').v !== item.feed.rail
          )
            throw Error('Rail must match pulse voltage')
          branch = Distribution.solve(
            item.feed,
            value,
            parts.find((p) => p.boardId === item.id)?.pos
          )
        } catch (e) {
          return { id: item.id, name: item.name, policy, draft: !!draft, problem: e.message }
        }
      }
      return {
        branch,
        id: item.id,
        name: item.name,
        policy,
        draft: !!draft,
        watts: value,
        problem: invalid
          ? 'Rebuild and resolve board issues'
          : !Number.isFinite(value) || value < 0 || value > 1000
            ? 'Enter 0 to 1000 W'
            : '',
      }
    })
  }
  function loads() {
    const loads = { boards_w: 0, branch_loss_w: 0, cut_w: 0 }
    for (const item of demands()) {
      if (item.problem) throw Error('B' + item.id + ' · ' + item.problem)
      loads.boards_w += item.watts
      loads.branch_loss_w += item.branch?.loss || 0
      loads.cut_w += item.branch?.cut || 0
    }
    return loads
  }
  function summary() {
    const container = $('boardRows')
    container.replaceChildren()
    const parts = Designer.save()?.parts || []
    for (const [i, item] of demands().entries()) {
      const row = add(container, 'button')
      const mounted = parts.find((a) => a.boardId === item.id)
      add(
        row,
        'span',
        'B' + item.id + '  /  ' + (item.name || 'Untitled') + (item.draft ? ' · draft' : '')
      )
      add(
        row,
        'span',
        mounted
          ? mounted.boardStamp !== stamp(boards[i].result)
            ? 'CAD · update needed'
            : !mounted.mass
              ? 'CAD · mass unset'
              : 'CAD · ' + (mounted.mass * 1000).toFixed(1) + ' g'
          : 'Unmounted'
      )
      add(
        row,
        'strong',
        item.problem ||
          (item.policy === 'off'
            ? 'Excluded'
            : (item.policy === 'manual' ? 'Rated ' : 'Pulse ') + item.watts.toPrecision(4) + ' W') +
            '  ›'
      )
      if (item.branch && item.branch.label !== 'Ideal branch')
        add(row, 'small', item.branch.label).className = item.branch.trip ? 'tripped' : ''
      row.onclick = () => {
        capture()
        switchBoard(i)
        $('pcOpen').click()
      }
    }
  }
  $('boardList').onchange = guard(() => {
    const i = $('boardList').selectedIndex
    capture()
    switchBoard(i)
  })
  $('newBoard').onclick = guard(() => {
    if (boards.length >= 8) return
    capture()
    const item = fresh(nextId())
    item.draft = { Net: 'V1 in 0 5\n', On: '5', Off: '5', Pin: '8' }
    boards.push(item)
    switchBoard(boards.length - 1)
    show(0)
    $('boardName').select()
  })
  $('boardName').oninput = () => {
    currentBoard().name = $('boardName').value
    drawOptions()
  }
  $('boardPolicy').onchange = () => {
    currentBoard().policy = $('boardPolicy').value
    describe()
  }
  $('boardWatts').oninput = () => {
    currentBoard().watts = $('boardWatts').value
    feedView()
  }
  $('boardElectrical').onclick = () => {
    dlg.close()
    $('powerTab').click()
  }
  $('boardAssembly').onclick = () => {
    dlg.close()
    $('modelTab').click()
  }
  $('removeBoard').onclick = guard(() => {
    if (boards.length < 2) return
    if (Designer.save()?.parts.some((part) => part.boardId === currentBoard().id))
      throw Error('Remove the mounted part from CAD first.')
    if (!confirm('Remove this board and its draft from the project?')) return
    boards.splice(active, 1)
    switchBoard(0)
  })
  const legacyBoard = () =>
    !DeviceProfile.cloud && !DeviceProfile.current && localStorage.getItem(key)
  $('oldBoard').onclick = guard(() => {
    const text = legacyBoard()
    if (!text) throw Error('No prior standalone board on this device')
    const built = cleanBoard(JSON.parse(text))
    H.compile(built)
    if (boards.length >= 8) throw Error('Project limit reached')
    capture()
    boards.push({ ...fresh(nextId()), name: 'Imported standalone board', built })
    switchBoard(boards.length - 1)
  })
  try {
    $('oldBoard').hidden = !legacyBoard()
  } catch {
    $('oldBoard').hidden = true
  }
  function inspectBuild() {
    const item = currentBoard()
    if (dirty) throw Error('Rebuild the PCB text draft before reviewing.')
    if (
      item.sheet &&
      SheetDesign.netlist(item.sheet) !== p.net &&
      JSON.stringify(item.sheet) !== JSON.stringify(SheetDesign.fromNet(p.net))
    )
      throw Error('Resolve schematic changes before reviewing.')
    const board = b
    const config = BoardChecks.reconcile(b, item.reviewData)
    const check = () => {
      if (item !== currentBoard() || b !== board || dirty)
        throw Error('Board changed. Reopen the review.')
    }
    return {
      board,
      config,
      title: 'B' + item.id + ' / ' + item.name,
      save() {
        check()
        BoardChecks.valid(config)
        item.reviewData = structuredClone(config)
      },
      pack() {
        check()
        const extra = BoardChecks.outputs(b, config)
        archive({ ...H.files(p), ...extra }, 'FlightTrace-B' + item.id + '-review.zip')
      },
    }
  }
  $('pcCheckBoard').onclick = guard(() => AssemblyReview.open(inspectBuild()))
  globalThis.ProjectBoards = {
    inspectBuild,
    sheetState() {
      capture()
      const item = currentBoard()
      return {
        id: item.id,
        name: item.name,
        draft: dirty,
        net: p.net,
        result: b,
        pending: structuredClone(pendingSheet),
        sheet: structuredClone(item.sheet) || SheetDesign.fromNet(p.net),
      }
    },
    // Store unfinished sheets independently of the last routable board.
    checkSheet(sheet) {
      const trial = H.compile({ ...p, net: SheetDesign.netlist(sheet) })
      if (trial.errors.length) throw Error(trial.errors.join(' · '))
    },
    updateSheet(id, sheet, build) {
      SheetDesign.validate(sheet)
      if (id === null) {
        pendingSheet = structuredClone(sheet)
        if (boards.length >= 8)
          throw Error('Project has eight boards. Start a separate project to add more.')
      } else {
        if (id !== currentBoard().id || dirty)
          throw Error('Finish the PCB draft before editing the sheet.')
        currentBoard().sheet = structuredClone(sheet)
        currentBoard().sheetNet = p.net
      }
      if (!build) return
      const net = SheetDesign.netlist(sheet)
      if (id !== null && net === p.net && !b.errors.length) return { id, result: b }
      const candidate =
        id === null ? { ...H.initial, layout: {}, returnLayer: 'B.Cu', net } : { ...p, net }
      const trial = H.compile(candidate)
      if (trial.errors.length) throw Error(trial.errors.join(' · '))
      if (id === null) {
        capture()
        const item = fresh(nextId())
        item.built = candidate
        boards.push(item)
        pendingSheet = null
        switchBoard(boards.length - 1)
      } else load(candidate)
      const item = currentBoard()
      item.sheet = structuredClone(sheet)
      item.sheetNet = net
      return { id: item.id, result: b }
    },
    discardPending() {
      pendingSheet = null
    },
    sheetMount(id) {
      if (id !== currentBoard().id || dirty || b.errors.length) throw Error('PCB not ready')
      const item = currentBoard()
      const existing = Designer.save()?.parts.find((q) => q.boardId === id)
      if (existing?.linkedPCB) return 'Board Link controls CAD'
      Designer.mount(id, item.name, H.models(b), stamp(b), !!existing)
      return 'CAD mounted'
    },
    sheetLayout() {
      show(1)
      $('pcOpen').click()
    },
    review() {
      if (dirty || b.errors.length)
        throw Error('Finish the PCB build and resolve routing errors first.')
      const data = BoardLink.parse(H.files(p)['board.kicad_pcb'])
      for (const f of data.components) {
        const device = b.devices.find((d) => d.ref === f.ref)
        if (device?.type === 'R' && Number.isFinite(device.part?.stress?.averageW))
          f.loss = device.part.stress.averageW
      }
      data.projectId = currentBoard().id
      data.stamp = stamp(b)
      return data
    },
    save: saveBoards,
    restore: restoreBoards,
    validate: validateBoards,
    loads,
    summary,
    open(id) {
      const i = boards.findIndex((a) => a.id === id)
      if (i < 0) return
      capture()
      switchBoard(i)
      $('pcOpen').click()
    },
  }
  restoreBoards()
  const reflectSave = () => {
    $('boardSaved').textContent = $('saved').textContent
  }
  new MutationObserver(reflectSave).observe($('saved'), { childList: true, subtree: true })
  reflectSave()
  $('pcClose').onclick = () => dlg.close()
})()
