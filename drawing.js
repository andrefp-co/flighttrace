'use strict'
// Project drawing sheet. All coordinates come from the transformed CAD mesh.
const Drawing = (() => {
  let model,
    selected = -1,
    checks = [],
    showChecks = false,
    zoom = 1,
    unit = 1000
  const canvas = $('drDrawing'),
    sheet = document.createElement('canvas'),
    page = $('drPaper')
  sheet.width = canvas.width
  sheet.height = canvas.height
  let ctx,
    origin = null,
    end = null,
    meter = false,
    scaleFactor = 1
  const views = [
    ['TOP', 0, Math.PI / 2, 0, 1],
    ['ISOMETRIC', 2.53, 0.56, 0, 1],
    ['FRONT', Math.PI, 0, 0, 2],
    ['LEFT', Math.PI / 2, 0, 1, 2],
  ]
  const number = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  }).format
  const mm = (n) => number(unit * n)
  const parts = () => model.built.components
  const name = () => $('projectName').value || 'Untitled'
  const title = () => (selected < 0 ? 'General arrangement' : parts()[selected].part.name)
  const item = (i) => String(i + 1).padStart(2, '0')
  function text(x, y, s, size = 22, align = 'left', bold = false, width = 2000) {
    ctx.fillStyle = '#23292c'
    ctx.font = (bold ? '600 ' : '') + size + 'px Arial'
    ctx.textAlign = align
    ctx.textBaseline = 'middle'
    ctx.fillText(s, x, y, width)
  }
  function line(x, y, X, Y, width = 2, color = '#565e60') {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(X, Y)
    ctx.stroke()
  }
  function dim(x, y, length, label, vertical) {
    ctx.save()
    ctx.translate(x, y)
    if (vertical) ctx.rotate(-Math.PI / 2)
    if (length > 65) {
      line(0, 0, length, 0)
      for (const d of [0, length]) {
        line(d, -12, d, vertical ? 33 : -33)
        const tip = d === 0 ? 16 : -16
        line(d, 0, d + tip, -4)
        line(d, 0, d + tip, 4)
      }
    } else {
      line(0, -10, 0, 12)
      line(length, -10, length, 12)
      line(-30, 0, length + 30, 0)
    }
    text(length / 2, vertical ? -18 : 20, label, 27, 'center')
    ctx.restore()
  }
  function project(faces, box, index, x, y, w, h) {
    const [label, yaw, tilt, a, b] = views[index],
      iso = index === 1
    const dw = box.size[a],
      dh = box.size[b]
    let scale = Math.min((w - 240) / Math.max(dw, 1e-8), (h - 178) / Math.max(dh, 1e-8))
    let cx = x + w / 2 + 26,
      cy = y + h / 2 - 24
    if (iso) {
      // Fit the projected mesh, including tall parts and asymmetric assemblies.
      const ca = Math.cos(yaw),
        sa = Math.sin(yaw),
        ce = Math.cos(tilt),
        se = Math.sin(tilt)
      const [ox, oy, oz] = box.center
      let left = Infinity,
        right = -Infinity,
        top = -Infinity,
        bottom = Infinity
      for (const face of faces) {
        for (const [px, py, pz] of face.v) {
          const u = (px - ox) * ca - (py - oy) * sa
          const v = ((py - oy) * ca + (px - ox) * sa) * se + (pz - oz) * ce
          left = Math.min(left, u)
          right = Math.max(right, u)
          top = Math.max(top, v)
          bottom = Math.min(bottom, v)
        }
      }
      scale = Math.min(
        (w - 150) / Math.max(right - left, 1e-8),
        (h - 140) / Math.max(top - bottom, 1e-8)
      )
      cx = x + w / 2 - ((left + right) * scale) / 2
      cy += ((top + bottom) * scale) / 2
    } else scaleFactor = scale
    if (!iso) {
      ctx.setLineDash([28, 7, 5, 7])
      line(cx - (dw * scale) / 2 - 17, cy, cx + (dw * scale) / 2 + 17, cy, 1.5, '#a1a9ac')
      line(cx, cy - (dh * scale) / 2 - 17, cx, cy + (dh * scale) / 2 + 17, 1.5, '#a1a9ac')
      ctx.setLineDash([])
    }
    Airframe.draw(ctx, faces, cx, cy, scale, yaw, tilt, 0, 0, {
      cad: true,
      drafting: !iso,
      viewport: { x, y, w, h },
      ortho: true,
      center: box.center,
      selected: -1,
    })
    if (!iso && $('drDims').getAttribute('aria-pressed') === 'true') {
      const l = cx - (dw * scale) / 2,
        low = cy + (dh * scale) / 2
      dim(l, low + 40, dw * scale, mm(dw), false)
      dim(l - 44, low, dh * scale, mm(dh), true)
    }
    text(x + 30, y + h - 27, String(index + 1).padStart(2, '0') + '   ' + label, 21, 'left', true)
  }
  function draw() {
    if (!model) return
    // Only measurement marks need an unmarked backing copy of the sheet.
    ctx = (meter ? sheet : canvas).getContext('2d')
    const faces = selected < 0 ? model.built.faces : parts()[selected].mesh
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 2400, 1700)
    ctx.strokeStyle = '#32383a'
    ctx.lineWidth = 3
    ctx.strokeRect(43, 42, 2314, 1616)
    for (let i = 0; i < 6; i++) {
      const x = 43 + (i * 2314) / 6
      text(x + 193, 22, 6 - i, 19, 'center')
      text(x + 193, 1679, 6 - i, 19, 'center')
      line(x, 34, x, 51)
      line(x, 1649, x, 1667)
    }
    for (let i = 0; i < 4; i++) {
      const y = 42 + i * 404
      for (const x of [22, 2378]) text(x, y + 202, 'DCBA'[i], 19, 'center')
      line(34, y, 52, y)
      line(2348, y, 2366, y)
    }
    const v = $('drPlane').value
    if (faces.length) {
      const box = Assembly.bounds(faces)
      if (v === 'sheet')
        for (let i = 0; i < 4; i++)
          project(faces, box, i, 60 + (i % 2) * 1140, 64 + Math.floor(i / 2) * 700, 1140, 700)
      else project(faces, box, +v, 60, 65, 2280, 1390)
    } else text(1200, 760, 'Empty assembly   /   Add a part in CAD', 44, 'center')
    line(43, 1490, 2357, 1490, 3)
    for (const x of [460, 1510, 1920, 2170]) line(x, 1490, x, 1658)
    const logo = $('swPaper'),
      word = $('swPrint')
    if (logo.naturalWidth) ctx.drawImage(logo, 80, 1514, 94, 111)
    if (word.naturalWidth) {
      ctx.save()
      ctx.filter = 'brightness(0)'
      ctx.drawImage(word, 193, 1548, 218, 44)
      ctx.restore()
    }
    text(490, 1526, name(), 26, 'left', false, 980)
    text(490, 1600, title(), 42, 'left', true, 980)
    for (const [x, h, val] of [
      [1540, 'DRAWING USE', 'Reference only'],
      [1950, 'UNITS', 'mm'],
      [2200, 'SCALE', 'NTS'],
    ]) {
      text(x, 1530, h, 20)
      text(x, 1601, val, 32, 'left', true)
    }
    if (meter) overlay()
  }
  function overlay() {
    const c = canvas.getContext('2d')
    c.drawImage(sheet, 0, 0)
    if (!meter || !origin) return
    c.save()
    c.strokeStyle = '#a14015'
    c.fillStyle = '#a14015'
    c.lineWidth = 4
    const mark = ([x, y]) => {
      c.beginPath()
      c.arc(x, y, 8, 0, Math.PI * 2)
      c.fill()
    }
    mark(origin)
    if (end) {
      mark(end)
      c.beginPath()
      c.moveTo(...origin)
      c.lineTo(...end)
      c.stroke()
      const length = Math.hypot(end[0] - origin[0], end[1] - origin[1]) / scaleFactor
      const msg = 'Projected  ' + mm(length) + ' mm'
      $('drReading').textContent = msg
      const x = Math.max(255, Math.min(2145, (origin[0] + end[0]) / 2)),
        y = Math.max(90, (origin[1] + end[1]) / 2 - 50)
      c.font = 'bold 30px Arial'
      c.textAlign = 'center'
      c.fillStyle = 'white'
      c.fillRect(x - 233, y - 33, 466, 51)
      c.fillStyle = '#983e16'
      c.fillText(msg, x, y)
    }
    c.restore()
  }
  function measure(active) {
    meter = active
    origin = end = null
    $('drMeasure').setAttribute('aria-pressed', meter)
    $('drReading').hidden = !meter
    $('drReading').textContent = 'Pick two points · projected distance only'
    canvas.style.cursor = meter ? 'crosshair' : 'zoom-in'
    if (meter && ['sheet', '1'].includes($('drPlane').value)) $('drPlane').value = '0'
    draw()
  }
  $('drMeasure').onclick = () => measure(!meter)
  canvas.onclick = (e) => {
    if (!meter) return
    const r = canvas.getBoundingClientRect()
    const pos = [((e.clientX - r.left) * 2400) / r.width, ((e.clientY - r.top) * 1700) / r.height]
    if (pos[1] > 1470 || pos[1] < 50 || pos[0] < 48 || pos[0] > 2350) return
    if (!origin || end) {
      origin = pos
      end = null
      $('drReading').textContent = 'Pick second point'
    } else end = pos
    overlay()
  }
  function make(target, tag, value) {
    const e = document.createElement(tag)
    if (value != null) e.textContent = value
    target.append(e)
    return e
  }
  function row(root, label, value) {
    const e = make(root, 'div')
    make(e, 'span', label)
    make(e, 'b', value)
  }
  function properties() {
    const root = $('drProperties')
    root.replaceChildren()
    const c = parts()[selected],
      box = c || (parts().length ? Assembly.bounds(model.built.faces) : null)
    make(root, 'strong', title())
    if (!box) {
      make(root, 'p', 'Add a component in CAD.')
      return
    }
    row(root, 'Mass', (c ? c.part.mass : model.metrics.mass).toFixed(3) + ' kg')
    if (c) row(root, 'Role', Assembly.roles[c.part.role])
    else row(root, 'Components', parts().length)
    make(root, 'h3', 'Overall dimensions')
    for (const [i, key] of ['X', 'Y', 'Z'].entries()) row(root, key, mm(box.size[i]) + ' mm')
    make(root, 'h3', 'Bounds center')
    for (const [i, key] of ['X', 'Y', 'Z'].entries()) row(root, key, mm(box.center[i]) + ' mm')
    if (!c) {
      make(root, 'h3', 'Assembly calculations')
      row(root, 'CG along Y', model.metrics.mass ? mm(model.metrics.cg) + ' mm' : 'Unassigned')
      row(root, 'Wing area', number(model.metrics.wing.area) + ' m²')
    }
    make(root, 'p', 'World axes · includes hidden geometry. View scales vary.')
    if (model.draft) make(root, 'p', 'Open sketch excluded until committed.')
  }
  function select(i) {
    selected = i
    if (meter) measure(false)
    for (const b of $('drNodes').children)
      b.setAttribute('aria-pressed', Number(b.dataset.index) === i)
    for (const r of $('drRows').children)
      r.classList.toggle('drSelected', Number(r.dataset.index) === i)
    $('drEdit').textContent = i < 0 ? 'Edit assembly' : 'Edit component'
    properties()
    draw()
  }
  function nodes() {
    const filter = $('drFilter').value.toLowerCase()
    $('drNodes').replaceChildren()
    for (let i = -1; i < parts().length; i++) {
      const label = i < 0 ? 'Assembly' : parts()[i].part.name
      if (i >= 0 && !label.toLowerCase().includes(filter)) continue
      const btn = make($('drNodes'), 'button')
      make(btn, 'span', i < 0 ? '▾' : item(i))
      make(btn, 'b', label)
      btn.dataset.index = i
      btn.setAttribute('aria-pressed', selected === i)
      btn.onclick = () => select(i)
    }
  }
  const headings = ['Item', 'Component', 'Role', 'X (mm)', 'Y (mm)', 'Z (mm)', 'Mass (kg)']
  function values(c, i) {
    return [
      item(i),
      c.part.name,
      Assembly.roles[c.part.role],
      ...c.size.map((n) => (n * unit).toFixed(2)),
      c.part.mass.toFixed(3),
    ]
  }
  function table() {
    const head = $('drColumns'),
      body = $('drRows')
    head.replaceChildren()
    body.replaceChildren()
    const hr = make(head, 'tr')
    for (const key of showChecks ? ['Source', 'Result', 'Details', 'Review'] : headings)
      make(hr, 'th', key)
    $('drItems').setAttribute('aria-pressed', !showChecks)
    $('drIssues').setAttribute('aria-pressed', showChecks)
    $('drIssues').textContent = 'Checks (' + checks.length + ')'
    $('drSummary').textContent =
      parts().length + ' parts   /   ' + model.metrics.mass.toFixed(3) + ' kg'
    if (showChecks) {
      for (const [source, result, note, target] of checks) {
        const r = make(body, 'tr')
        for (const v of [source, result, note]) make(r, 'td', v)
        make(make(r, 'td'), 'button', 'Open').onclick = () => $(target).click()
      }
    } else
      parts().forEach((c, i) => {
        const r = make(body, 'tr')
        r.dataset.index = i
        r.classList.toggle('drSelected', i === selected)
        values(c, i).forEach((v, k) => {
          const cell = make(r, 'td')
          make(cell, k === 1 ? 'button' : 'span', v)
        })
        r.onclick = () => select(i)
      })
  }
  function open() {
    model = Designer.reviewAssembly()
    model.metrics = Assembly.measure(model.built)
    selected = -1
    const missing = parts().filter((c) => !c.part.mass)
    checks = [
      [
        'CAD mass',
        missing.length ? 'Review' : parts().length ? 'Assigned' : 'Empty',
        missing.length
          ? missing.length + ' parts with zero mass'
          : parts().length + ' components in assembly',
        'modelTab',
      ],
    ]
    try {
      const result = Compute.circuit(busValues(), rows, $('firmware').value)
      const count = result.data.filter((d) => d.values.warning !== 0).length
      checks.push([
        'Recorded run',
        count ? 'Review' : 'No flags',
        count + ' of ' + result.data.length + ' samples flagged by power monitor',
        'powerTab',
      ])
    } catch (e) {
      checks.push(['Power monitor', 'Unavailable', e.message, 'powerTab'])
    }
    const pcb = Designer.linkedPCB()
    if (pcb) {
      try {
        const n = Packaging.analyze(pcb).filter((v) => v.issues.length).length
        checks.push([
          'Package bounds',
          n ? 'Review' : 'No warnings',
          n + ' components with fit or thermal warnings',
          'mainBoard',
        ])
      } catch (e) {
        checks.push(['Package bounds', 'Unavailable', e.message, 'mainBoard'])
      }
    } else checks.push(['Board Link', 'Unlinked', 'No reviewed board mounted', 'mainBoard'])
    $('drFilter').value = ''
    nodes()
    table()
    select(-1)
  }
  function fit() {
    if (!page.clientWidth || !page.clientHeight) return
    const w = Math.min(page.clientWidth - 30, ((page.clientHeight - 24) * 24) / 17)
    canvas.style.width = Math.max(120, w * zoom) + 'px'
  }
  function scale(z) {
    zoom = Math.min(5, Math.max(0.5, z))
    fit()
  }
  $('drZoomIn').onclick = () => scale(zoom * 1.25)
  $('drZoomOut').onclick = () => scale(zoom / 1.25)
  $('drFit').onclick = () => scale(1)
  $('drAll').onclick = () => {
    select(-1)
    scale(1)
  }
  $('drPlane').onchange = () => {
    scale(1)
    measure(meter && !['sheet', '1'].includes($('drPlane').value))
  }
  canvas.ondblclick = (e) => {
    if (meter) return
    const rect = canvas.getBoundingClientRect(),
      v = $('drPlane')
    v.value =
      v.value === 'sheet'
        ? String(
            +(e.clientX > rect.left + rect.width / 2) +
              2 * +(e.clientY > rect.top + rect.height * 0.45)
          )
        : 'sheet'
    v.onchange()
  }
  $('drDims').onclick = () => {
    $('drDims').setAttribute('aria-pressed', $('drDims').getAttribute('aria-pressed') !== 'true')
    draw()
  }
  $('drItems').onclick = () => {
    showChecks = false
    table()
  }
  $('drIssues').onclick = () => {
    showChecks = true
    table()
  }
  $('drFilter').oninput = nodes
  $('drEdit').onclick = () => {
    const i = selected
    $('modelTab').click()
    requestAnimationFrame(() => Designer.reviewSelection(i))
  }
  $('drPrint').onclick = () => {
    if (meter) measure(false)
    window.print()
  }
  for (const id of ['desktop', 'pcb'])
    $(id).addEventListener('close', () => {
      if (mode === 'drawing') open()
    })
  $('drCsv').onclick = () => {
    const quote = (v) =>
      '"' +
      String(v)
        .replace(/^([=+@-])/, "'$1")
        .replaceAll('"', '""') +
      '"'
    downloadText(
      'assembly-parts.csv',
      [headings, ...parts().map(values)].map((r) => r.map(quote).join(',')).join('\r\n')
    )
  }
  for (const b of document.querySelectorAll('#drawingDesk [data-target]'))
    b.onclick = () => $(b.dataset.target).click()
  $('projectName').addEventListener('change', () => {
    if (mode === 'drawing') draw()
  })
  new ResizeObserver(fit).observe(page)
  return { open }
})()
