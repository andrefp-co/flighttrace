'use strict'
const BoardReview = (() => {
  const $ = (id) => document.getElementById(id),
    P = Packaging
  let angle = -0.55,
    pitch = 0.68,
    zoom = 1,
    drag,
    mode = 'layout',
    tab = 'body',
    current
  function el(root, name, label, cls) {
    const a = document.createElement(name)
    if (label != null) a.textContent = label
    if (cls) a.className = cls
    root.append(a)
    return a
  }
  function orbit(b, items, i) {
    const c = $('brScene'),
      ctx = c.getContext('2d'),
      w = c.width,
      h = c.height
    ctx.clearRect(0, 0, w, h)
    const scale = zoom * 0.81 * Math.min(w / Math.hypot(b.w, b.h), h / Math.max(b.h, b.w * 0.72))
    const cos = Math.cos(angle),
      sin = Math.sin(angle),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch)
    function project(x, y, z) {
      x -= b.w / 2
      y -= b.h / 2
      z -= b.thickness / 2
      const t = sin * x + cos * y
      return [
        w / 2 + scale * (cos * x - sin * y),
        h / 2 + scale * (t * sp - z * cp),
        t * cp + z * sp,
      ]
    }
    const faces = []
    function triangle(a, d, e, color) {
      const u = d.map((n, j) => n - a[j]),
        v = e.map((n, j) => n - a[j])
      const z = u[0] * v[1] - u[1] * v[0]
      if (Math.abs(z) < 0.025) return
      const x = (u[1] * v[2] - u[2] * v[1]) * scale,
        y = (u[2] * v[0] - u[0] * v[2]) * scale
      const k = 0.55 + 0.45 * Math.abs((-0.34 * x - 0.5 * y + 0.79 * z) / Math.hypot(x, y, z))
      faces.push({
        a,
        d,
        e,
        depth: (a[2] + d[2] + e[2]) / 3,
        color: 'rgb(' + color.map((v) => Math.round(v * k)).join(',') + ')',
      })
    }
    function quad(a, d, e, f, color) {
      triangle(a, d, e, color)
      triangle(a, e, f, color)
    }
    // A thin board with separate front and back faces. Draw the far side first.
    const contours = BoardLink.rings(b)
    const slab = (z) => contours.map((loop) => loop.map(([x, y]) => project(x, y, z)))
    const top = slab(b.thickness),
      bottom = slab(0)
    top.forEach((path, i) => {
      for (let j = 0; j < path.length; j++) {
        const k = (j + 1) % path.length
        quad(path[j], path[k], bottom[i][k], bottom[i][j], [183, 163, 108])
      }
    })
    function paint() {
      faces.sort((a, b) => a.depth - b.depth)
      for (const { a, d, e, color } of faces) {
        ctx.fillStyle = ctx.strokeStyle = color
        ctx.lineWidth = 0.55
        ctx.beginPath()
        ctx.moveTo(...a.slice(0, 2))
        ctx.lineTo(...d.slice(0, 2))
        ctx.lineTo(...e.slice(0, 2))
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
      faces.length = 0
    }
    paint()
    const back = pitch < 0
    ctx.beginPath()
    for (const path of back ? bottom : top) {
      ctx.moveTo(path[0][0], path[0][1])
      for (let i = 1; i < path.length; i++) ctx.lineTo(path[i][0], path[i][1])
      ctx.closePath()
    }
    ctx.fillStyle = '#305a4e'
    ctx.fill('evenodd')
    const z = back ? 0 : b.thickness
    ctx.lineCap = 'round'
    for (const [x, y, X, Y, width, layer] of b.tracks) {
      if (layer !== (back ? 'B.Cu' : 'F.Cu')) continue
      ctx.beginPath()
      ctx.strokeStyle = '#608e71'
      ctx.lineWidth = Math.max(1, width * scale)
      ctx.moveTo(...project(x, y, z).slice(0, 2))
      ctx.lineTo(...project(X, Y, z).slice(0, 2))
      ctx.stroke()
    }
    items.forEach(({ g, f, issues }, j) => {
      if (!!f.back !== back) return
      for (const p of f.pads) {
        const [x, y] = project(p.x, p.y, z)
        ctx.fillStyle = '#dbb77b'
        ctx.beginPath()
        ctx.ellipse(
          x,
          y,
          (p.width * scale) / 2,
          (p.height * scale * Math.abs(sp)) / 2,
          0,
          0,
          Math.PI * 2
        )
        ctx.fill()
      }
      if (!g) return
      const vs = []
      for (let n = 0; n < g.points.length; n += 3) vs.push(project(...g.points.slice(n, n + 3)))
      const color = issues.length
        ? [232, 124, 90]
        : j === i
          ? [248, 206, 132]
          : g.model
            ? [210, 214, 218]
            : [122, 131, 134]
      for (let k = 0; k < g.index.length; k += 3)
        triangle(vs[g.index[k]], vs[g.index[k + 1]], vs[g.index[k + 2]], color)
    })
    paint()
    ctx.font = '24px system-ui'
    ctx.fillStyle = '#eee'
    ctx.fillText(back ? 'Back face' : 'Front face', 24, 40)
  }
  function draw() {
    if (!current) return
    const { b, i, items } = current
    $('brScene').hidden = mode !== 'solid'
    $('blView').hidden = mode === 'solid'
    for (const btn of $('brModes').children)
      btn.setAttribute('aria-pressed', btn.dataset.mode === mode)
    $('brCaption').textContent =
      mode === 'solid'
        ? 'Drag to orbit · scroll to zoom · drag past horizontal to see the other side'
        : mode === 'heat'
          ? 'Case estimate at ' + (b.study?.seconds ?? 120) + ' s · red exceeds the assigned limit'
          : 'Top view · mm from upper left · select a pad to inspect its nets'
    if (mode === 'solid') orbit(b, items, i)
    else {
      const c = $('blView'),
        ctx = c.getContext('2d'),
        s = Math.min((c.width - 100) / b.w, (c.height - 100) / b.h)
      ctx.save()
      ctx.translate((c.width - b.w * s) / 2, (c.height - b.h * s) / 2)
      ctx.scale(s, s)
      items.forEach(({ f, g, heat, issues }, j) => {
        if (!g) return
        if (mode === 'heat') {
          const q = P.settings(f)
          ctx.fillStyle = heat.margin < 0 ? '#ef6959aa' : q.power ? '#f6b05c77' : '#9993'
          ctx.fillRect(g.x, g.y, g.X - g.x, g.Y - g.y)
          if (items.length < 50 || j === i) {
            ctx.font = 'bold ' + 24 / s + 'px system-ui'
            ctx.fillStyle = '#fff'
            ctx.fillText(
              q.power ? heat.temperature.toFixed(1) + ' °C' : 'No loss',
              g.x,
              g.Y + 30 / s
            )
          }
        }
        ctx.strokeStyle = issues.length ? '#ff8a68' : j === i ? '#fff' : '#b4beb862'
        ctx.lineWidth = (i === j ? 3 : 1.4) / s
        ctx.strokeRect(g.x, g.y, g.X - g.x, g.Y - g.y)
      })
      ctx.restore()
    }
  }
  function show(b, i, commit, redraw, fail) {
    const root = $('brPanel')
    root.replaceChildren()
    current = null
    $('brScene').hidden = true
    $('brModes').hidden = !b
    if (!b) {
      $('brCaption').textContent = ''
      return
    }
    const items = P.analyze(b),
      item = items[i],
      env = { ...P.environment, ...b.study }
    current = { b, i, items }
    draw()
    const warns = items.filter((a) => a.issues.length)
    const summary = el(root, 'details', null, 'brSummary')
    el(
      summary,
      'summary',
      warns.length ? warns.length + ' components to review' : 'No envelope warnings'
    )
    el(
      summary,
      'p',
      b.outline
        ? 'Edge.Cuts and axis-aligned package bounds. Verify actual clearances separately.'
        : 'Legacy bounds only. Reimport the PCB to check the outline.'
    )
    for (const a of warns.slice(0, 60)) el(summary, 'p', a.f.ref + ' · ' + a.issues.join(', '))
    if (!item) return
    const { f, g, heat, issues } = item,
      q = P.settings(f)
    const tabs = el(root, 'div', null, 'brTabs')
    for (const [key, title] of [
      ['body', 'Model'],
      ['fit', 'Fit'],
      ['heat', 'Thermal'],
    ]) {
      const btn = el(tabs, 'button', title)
      btn.setAttribute('aria-pressed', tab === key)
      btn.onclick = () => {
        tab = key
        mode = key === 'heat' ? 'heat' : key === 'body' ? 'solid' : 'layout'
        redraw()
      }
    }
    function change(props, global = false) {
      const next = { ...b, components: b.components.slice() }
      if (global) next.study = { ...b.study, ...props }
      else next.components[i] = { ...f, fit: { ...f.fit, ...props } }
      try {
        P.analyze(next)
        commit(next)
      } catch (e) {
        fail(e.message)
        redraw()
      }
    }
    function field(key, label, min, max, global = false) {
      const row = el(root, 'label', label, 'brField'),
        input = el(row, 'input')
      input.type = 'number'
      input.step = 'any'
      input.min = min
      input.max = max
      input.required = true
      input.value = (global ? env : q)[key]
      input.id = 'br_' + key
      input.onchange = () => {
        if (input.reportValidity()) change({ [key]: input.valueAsNumber }, global)
      }
    }
    if (tab === 'body') {
      const select = el(root, 'select')
      select.id = 'brModel'
      select.setAttribute('aria-label', 'Package model')
      select.add(new Option('Pad envelope', ''))
      for (const [id, m] of Object.entries(P.models))
        select.add(new Option('Adafruit ' + parseInt(id) + ' · ' + m.name, id))
      if (q.step) select.add(new Option(q.step.name, 'step'))
      select.value = q.step ? 'step' : q.model || ''
      select.onchange = () => {
        mode = 'solid'
        change({ step: null, model: select.value })
      }
      const upload = el(root, 'input')
      upload.type = 'file'
      upload.accept = '.step,.stp'
      upload.hidden = true
      el(root, 'button', 'Attach supplier STEP…').onclick = () => upload.click()
      upload.onchange = async () => {
        const file = upload.files[0]
        if (!file) return
        if (file.size > 20000000) return fail('Select a STEP file under 20 MB')
        const revision = current,
          worker = new Worker('step-worker.js?v=66')
        const timeout = setTimeout(() => {
          worker.terminate()
          fail('STEP preview timed out')
        }, 90000)
        function stop() {
          clearTimeout(timeout)
          worker.terminate()
        }
        worker.onmessage = ({ data }) => {
          stop()
          if (revision !== current) return
          if (data.error) return fail(data.error)
          const step = { name: file.name, p: [], ix: [] }
          for (const m of data.meshes) {
            const offset = step.p.length / 3
            for (const j of m.index) step.ix.push(j + offset)
            for (const n of m.points) step.p.push(Math.round(n * 1e6))
          }
          mode = 'solid'
          change({ step, model: '' })
        }
        worker.onerror = () => {
          stop()
          fail('STEP conversion failed')
        }
        try {
          worker.postMessage(await file.arrayBuffer())
        } catch (e) {
          stop()
          fail(e.message)
        }
      }
      if (g) el(root, 'p', [g.X - g.x, g.Y - g.y, g.h].map((n) => n.toFixed(2)).join(' × ') + ' mm')
      if (g?.model) {
        el(
          root,
          'p',
          'Model bounds centered on footprint origin. Base sits on board. Check axis and seating offsets.'
        )
        field('rotation', 'Rotation offset °', -360, 360)
        field('dx', 'X offset · mm', -500, 500)
        field('dy', 'Y offset · mm', -500, 500)
      } else field('height', 'Estimated height · mm', 0.01, 500)
    } else if (tab === 'fit') {
      field('above', 'Lid gap · mm', 0, 1000, true)
      field('below', 'Base gap · mm', 0, 1000, true)
      if (g) el(root, 'strong', 'Remaining clearance ' + item.clearance.toFixed(2) + ' mm')
      const check = el(root, 'label', 'Check connector center', 'brField'),
        box = el(check, 'input')
      box.type = 'checkbox'
      box.checked = !!q.align
      box.id = 'brAlign'
      box.onchange = () =>
        change({ align: box.checked, targetX: q.targetX ?? f.x, targetY: q.targetY ?? f.y })
      if (q.align) {
        field('targetX', 'Target X · mm', -3000, 3000)
        field('targetY', 'Target Y · mm', -3000, 3000)
        field('tolerance', 'Tolerance · mm', 0, 100)
        el(root, 'p', 'Center error ' + item.delta.toFixed(3) + ' mm')
        if (g?.model)
          el(root, 'button', 'Align model to target').onclick = () =>
            change({ dx: q.targetX - f.x, dy: q.targetY - f.y })
        el(root, 'p', 'Moves only the model. Review pin fit before changing the routed footprint.')
      }
    } else {
      el(root, 'strong', heat.temperature.toFixed(2) + ' °C at ' + env.seconds + ' s')
      el(
        root,
        'p',
        'Steady ' + heat.steady.toFixed(2) + ' °C · margin ' + heat.margin.toFixed(2) + ' °C'
      )
      field('ambient', 'Ambient · °C', -100, 250, true)
      field('seconds', 'Duration · s', 0, 86400, true)
      field('power', 'Loss · W', 0, 1000)
      field('theta', 'Thermal R · K/W', 0.01, 5000)
      field('capacity', 'Heat capacity · J/K', 0.001, 10000)
      field('limit', 'Limit · °C', -100, 500)
      el(
        root,
        'p',
        (f.loss != null && f.fit?.power == null
          ? 'Circuit pulse average. '
          : 'Manual power input. ') +
          'Independent RC estimate. Set package parameters from measurements or datasheets.'
      )
      if (f.loss != null)
        el(root, 'button', 'Use circuit loss').onclick = () => change({ power: f.loss })
    }
    for (const msg of issues) el(root, 'p', msg, 'brWarn')
  }
  function init(redraw) {
    for (const btn of $('brModes').children)
      btn.onclick = () => {
        mode = btn.dataset.mode
        redraw()
      }
    const c = $('brScene')
    c.onpointerdown = (e) => {
      c.setPointerCapture(e.pointerId)
      drag = [e.clientX, e.clientY, angle, pitch]
    }
    c.onlostpointercapture = () => (drag = null)
    c.onpointermove = (e) => {
      if (!drag) return
      angle = drag[2] + (e.clientX - drag[0]) * 0.009
      pitch = Math.max(-1.55, Math.min(1.55, drag[3] + (e.clientY - drag[1]) * 0.01))
      draw()
    }
    c.onwheel = (e) => {
      e.preventDefault()
      zoom = Math.max(0.3, Math.min(6, zoom * Math.exp(-e.deltaY * 0.001)))
      draw()
    }
  }
  return { show, init }
})()
