'use strict'
;(() => {
  const el = $('space'),
    bar = $('pathTime'),
    box = $('orbit')
  let points = [],
    yaw = 0.7,
    tilt = 0.5,
    zoom = 1,
    drag,
    center,
    extent,
    playing = false,
    last,
    channel,
    origin
  function render() {
    const w = el.clientWidth,
      h = el.clientHeight,
      c = el.getContext('2d'),
      d = Math.min(devicePixelRatio, 2)
    el.width = w * d
    el.height = h * d
    c.scale(d, d)
    if (!points.length) return
    const k = (Math.min(w, h) * zoom * 0.79) / extent
    function project(p) {
      const x = p.e - center.e,
        y = p.n - center.n,
        z = p.z - center.z
      return [
        w / 2 + (x * Math.cos(yaw) - y * Math.sin(yaw)) * k,
        h / 2 - ((x * Math.sin(yaw) + y * Math.cos(yaw)) * Math.sin(tilt) + z * Math.cos(tilt)) * k,
      ]
    }
    function line(a, b, color) {
      c.strokeStyle = color
      c.beginPath()
      c.moveTo(...project(a))
      c.lineTo(...project(b))
      c.stroke()
    }
    for (let i = 0; i <= 10; i++) {
      const a = extent * (i / 10 - 0.5),
        b = extent / 2
      line(
        { ...origin, e: center.e + a, n: center.n - b },
        { ...origin, e: center.e + a, n: center.n + b },
        '#373737'
      )
      line(
        { ...origin, n: center.n + a, e: center.e - b },
        { ...origin, n: center.n + a, e: center.e + b },
        '#373737'
      )
    }
    let best = points[0]
    c.lineWidth = 1.7
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      if (i && !p.break) line(points[i - 1], p, p.t <= +bar.value ? '#fff' : '#717171')
      if (Math.abs(p.t - bar.value) < Math.abs(best.t - bar.value)) best = p
    }
    line(best, { ...best, z: origin.z }, '#aaa')
    c.fillStyle = 'white'
    c.beginPath()
    c.arc(...project(best), 5, 0, 2 * Math.PI)
    c.fill()
    $('pathInfo').textContent =
      'Nearest displayed sample ' +
      stamp(best.t) +
      '  /  ' +
      channel +
      '  ' +
      fmt(best.z) +
      '  /  Grid ' +
      fmt(extent / 10) +
      ' m. Drag to rotate, scroll to zoom. Equal axis scale.'
  }
  function stop() {
    playing = false
    $('pathPlay').textContent = 'Play'
  }
  $('path3').onclick = () => {
    modal('orbit')
    stop()
    points = []
    zoom = 1
    channel = ['Local height · m', 'Height · m', 'MSL altitude · m', 'Altitude · m'].find(
      (key) => data.signals[key]
    )
    const a = data.path.filter((r) => r.t >= start && r.t <= end)
    const stride = Math.max(1, Math.ceil(a.length / 5000)),
      limit = Flight.gapLimit(
        a.map((p) => p.t),
        2
      )
    let broken = false
    if (channel)
      for (let i = 0; i < a.length; i++) {
        const p = a[i]
        if (i && p.t - a[i - 1].t > limit) broken = true
        if (i % stride && i !== a.length - 1) continue
        const sample = Review.reading(data.signals[channel], p.t, start, end)
        if (sample) {
          points.push({ ...p, z: sample.v, break: broken })
          broken = false
        } else broken = true
      }
    bar.disabled = $('pathPlay').disabled = points.length < 2
    if (points.length < 2) {
      points = []
      $('pathInfo').textContent =
        'Requires overlapping horizontal position and altitude. Try a SWORT telemetry CSV or expand the selected interval.'
      render()
      return
    }
    center = {}
    extent = 1
    for (const key of ['e', 'n', 'z']) {
      const v = points.map((p) => p[key]),
        lo = Math.min(...v),
        hi = Math.max(...v)
      center[key] = (lo + hi) / 2
      extent = Math.max(extent, hi - lo)
      if (key === 'z') origin = { z: lo }
    }
    bar.min = start
    bar.max = end
    bar.value = cursor
    render()
  }
  bar.oninput = () => {
    stop()
    render()
  }
  box.onclose = () => {
    stop()
    if (points.length) seek(+bar.value)
  }
  $('pathPlay').onclick = () => {
    if (playing) {
      stop()
      return
    }
    if (+bar.value >= end) bar.value = start
    playing = true
    last = performance.now()
    $('pathPlay').textContent = 'Pause'
    function loop(now) {
      if (!playing) return
      bar.value = Math.min(end, +bar.value + ((now - last) / 1000) * parseFloat($('speed').value))
      last = now
      render()
      if (+bar.value >= end) stop()
      else requestAnimationFrame(loop)
    }
    requestAnimationFrame(loop)
  }
  el.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY, yaw, tilt]
    el.setPointerCapture(e.pointerId)
  }
  el.onpointermove = (e) => {
    if (drag) {
      yaw = drag[2] + 0.01 * (e.clientX - drag[0])
      tilt = clamp(drag[3] + 0.01 * (e.clientY - drag[1]), 0.01, 1.57)
      render()
    }
  }
  el.onlostpointercapture = () => (drag = null)
  el.onwheel = (e) => {
    e.preventDefault()
    zoom = clamp(zoom * Math.exp(-e.deltaY * 0.001), 0.3, 6)
    render()
  }
  window.addEventListener('resize', () => {
    if (box.open) render()
  })
})()
