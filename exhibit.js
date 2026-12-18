'use strict'
// Orthographic reference viewer. Reuse the very same parametric parts as the Fleet editor.
;(() => {
  const canvas = document.getElementById('aircraft')
  const ctx = canvas.getContext('2d')
  const model = Fleet.models[1],
    parts = Fleet.make(1, false)
  const vertex = [],
    faces = []
  const unit = ([x, y, z]) => {
    const d = Math.hypot(x, y, z) || 1
    return [x / d, y / d, z / d]
  }
  const normal = (a, b, c) => {
    const x = b[0] - a[0],
      y = b[1] - a[1],
      z = b[2] - a[2],
      u = c[0] - a[0],
      v = c[1] - a[1],
      w = c[2] - a[2]
    return unit([y * w - z * v, z * u - x * w, x * v - y * u])
  }
  for (const { name, shape } of parts) {
    const offset = vertex.length
    for (let i = 0; i < shape.points.length; i += 3) vertex.push(shape.points.slice(i, i + 3))
    const isSurface = !/glazing|spinner|exhaust/.test(name)
    for (let i = 0; i < shape.index.length; i += 3) {
      const [a, b, c] = shape.index.slice(i, i + 3).map((k) => offset + k)
      const n = normal(vertex[a], vertex[b], vertex[c])
      const brightness = Math.abs(n[0] * 0.22 + n[1] * 0.29 + n[2] * 0.93)
      const shade = Math.round(Math.max(15, shape.tone * (0.34 + 0.61 * brightness)))
      faces.push({
        a,
        b,
        c,
        depth: 0,
        paint: 'rgb(' + shade + ',' + (shade + 4) + ',' + (shade + 3) + ')',
        line: isSurface && i % 6 === 0,
      })
    }
  }
  let yaw = 0.98,
    tilt = 0.67,
    mode = 0,
    grip,
    selected = 'iso',
    frame = 0,
    dirty = true
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const partsLabel = document.getElementById('exhibitCaption')
  const n = document.getElementById('exhibitNote')
  n.textContent = model.span.toFixed(2) + ' m span  /  ' + model.length.toFixed(2) + ' m length'
  function paint() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const ratio = Math.min(devicePixelRatio || 1.5, 2.5)
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const ca = Math.cos(yaw),
      sa = Math.sin(yaw),
      ce = Math.cos(tilt),
      se = Math.sin(tilt)
    let l = 1e4,
      r = -1e4,
      t = 1e4,
      d = -1e4
    const coords = vertex.map(([x, y, z]) => {
      const u = x * ca - y * sa,
        v = x * sa + y * ca,
        q = v * se - z * ce
      l = Math.min(l, u)
      r = Math.max(r, u)
      t = Math.min(t, q)
      d = Math.max(d, q)
      return [u, q, v * ce + z * se]
    })
    const scale = Math.min((w - 40) / (r - l), (h - 32) / (d - t), w / 47)
    for (const p of coords) {
      p[0] = w * 0.5 + (p[0] - (r + l) * 0.5) * scale
      p[1] = h * 0.5 + (p[1] - (t + d) * 0.5) * scale
    }
    const segment = (a, b) => {
      ctx.moveTo(...a.slice(0, 2))
      ctx.lineTo(...b.slice(0, 2))
    }
    const axes = (x, y, len) => {
      ctx.moveTo(x - len, y)
      ctx.lineTo(x + len, y)
      ctx.moveTo(x, y - len)
      ctx.lineTo(x, y + len)
    }
    ctx.beginPath()
    const radius = Math.min(w, h) * 0.42
    ctx.arc(w / 2, h / 2, radius, 0, 2 * Math.PI)
    ctx.strokeStyle = 'rgba(167,184,179,.16)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.beginPath()
    for (let i = 0; i < 120; i++) {
      const a = (i * Math.PI) / 60
      const radial = (m) => [w / 2 + Math.cos(a) * (radius + m), h / 2 + Math.sin(a) * (radius + m)]
      segment(radial(3), radial(i % 10 ? 5 : 11))
    }
    ctx.strokeStyle = 'rgba(167,184,179,.27)'
    ctx.stroke()
    ctx.beginPath()
    for (const x of [12, w - 12]) for (const y of [12, h - 12]) axes(x, y, 5)
    ctx.strokeStyle = '#848b87'
    ctx.stroke()
    for (const f of faces) f.depth = coords[f.a][2] + coords[f.b][2] + coords[f.c][2]
    faces.sort((a, b) => a.depth - b.depth)
    ctx.lineJoin = 'round'
    for (const { a, b, c, paint, line } of faces) {
      const x = coords[a],
        y = coords[b],
        z = coords[c]
      ctx.beginPath()
      ctx.moveTo(x[0], x[1])
      ctx.lineTo(y[0], y[1])
      ctx.lineTo(z[0], z[1])
      ctx.closePath()
      ctx.fillStyle = mode ? '#192022' : paint
      ctx.fill()
      ctx.strokeStyle = ctx.fillStyle
      ctx.lineWidth = 0.66
      ctx.stroke()
      if (line) {
        ctx.beginPath()
        ctx.moveTo(x[0], x[1])
        ctx.lineTo(y[0], y[1])
        ctx.lineTo(z[0], z[1])
        ctx.strokeStyle = mode ? 'rgba(226,239,228,.72)' : 'rgba(31,39,39,.43)'
        ctx.lineWidth = mode ? 0.72 : 0.55
        ctx.stroke()
      }
    }
    if (w > 380) {
      const point = (label, idx, side, dy) => {
        const start = coords[idx]
        const end = [side ? w - 24 : 24, Math.max(32, Math.min(h - 20, start[1] + dy))]
        ctx.beginPath()
        ctx.arc(start[0], start[1], 3.25, 0, Math.PI * 2)
        ctx.fillStyle = '#ffbe75'
        ctx.fill()
        ctx.lineWidth = 1
        ctx.strokeStyle = '#191b1c'
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(start[0], start[1])
        ctx.lineTo(
          start[0] + (side ? 1 : -1) * Math.min(60, Math.abs(end[0] - start[0]) * 0.5),
          end[1]
        )
        ctx.lineTo(...end)
        ctx.strokeStyle = '#a49c86'
        ctx.lineWidth = 0.8
        ctx.stroke()
        ctx.textAlign = side ? 'right' : 'left'
        ctx.font = '11px Mono,monospace'
        ctx.fillStyle = '#d1d3cf'
        ctx.fillText(label, end[0], end[1] - 6)
      }
      if (selected === 'iso' && !grip) {
        point(
          '01   /   PORT WING',
          vertex.findIndex((v) => v[0] < -25),
          0,
          -66
        )
        point(
          '02   /   NACELLE',
          vertex.findIndex((v) => v[0] > 10 && v[1] > 8 && v[2] < 3.1),
          1,
          86
        )
      }
    }
    dirty = false
  }
  function queue() {
    dirty = true
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        if (dirty) paint()
      })
  }
  const bar = document.getElementById('viewTools')
  function activate(choice) {
    selected = choice
    if (choice === 'iso') {
      yaw = 0.98
      tilt = 0.67
    }
    if (choice === 'top') {
      yaw = Math.PI / 2
      tilt = Math.PI / 2
    }
    if (choice === 'side') {
      yaw = Math.PI / 2
      tilt = 0
    }
    for (const b of bar.querySelectorAll('[data-pose]'))
      b.setAttribute('aria-pressed', String(b.dataset.pose === choice))
    partsLabel.textContent = model.name + '   /   ' + parts.length + ' parts'
    queue()
  }
  bar.onclick = (e) => {
    if (e.target.dataset.pose) activate(e.target.dataset.pose)
    if (e.target.id === 'wire') {
      mode = 1 - mode
      e.target.setAttribute('aria-pressed', String(!!mode))
      queue()
    }
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return
    canvas.setPointerCapture(e.pointerId)
    grip = [e.clientX, e.clientY, yaw, tilt]
  }
  canvas.onpointermove = (e) => {
    if (!grip || !canvas.hasPointerCapture(e.pointerId)) return
    yaw = grip[2] + (e.clientX - grip[0]) * 0.009
    tilt = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, grip[3] + (e.clientY - grip[1]) * 0.009))
    activate('free')
  }
  canvas.onlostpointercapture = () => {
    grip = null
    queue()
  }
  canvas.onkeydown = (e) => {
    if (!e.key.startsWith('Arrow')) return
    e.preventDefault()
    yaw += e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0
    tilt += e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowDown' ? -0.1 : 0
    activate('free')
  }
  new ResizeObserver(queue).observe(canvas)
  document.fonts.ready.then(queue)
  activate('iso')
  if (!reduced.matches) canvas.classList.add('sweep')
})()
