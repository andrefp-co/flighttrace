'use strict'
// Screen coordinates use Web Mercator. Metric analysis always uses the source track.
const Atlas = (() => {
  const el = (id) => document.getElementById(id)
  let geo = [],
    times = [],
    points = [],
    zoom = 0,
    cx = 0,
    cy = 0,
    gap = 0,
    fitted = false
  let restore,
    xy,
    drag,
    online = false,
    demo = false,
    lastTiles = ''
  function project(lat, lon) {
    const phi = (Math.min(85.05112878, Math.max(-85.05112878, lat)) * Math.PI) / 180
    return [(lon + 180) / 360, (1 - Math.asinh(Math.tan(phi)) / Math.PI) / 2]
  }
  function reset(log, simulated) {
    geo = log.geoPath || []
    demo = simulated
    times = geo.map((p) => p.t)
    gap = Flight.gapLimit(times, 2)
    points = []
    for (const p of geo) {
      const [x, y] = project(p.lat, p.lon)
      points.push([x + (points.length ? Math.round(points.at(-1)[0] - x) : 0), y])
    }
    online = false
    fitted = false
    drag = null
    restore = null
    el('tiles').replaceChildren()
    lastTiles = ''
    el('atlas').hidden = !points.length
    el('map').hidden = Boolean(points.length)
    el('coords').hidden = Boolean(points.length)
    el('scale').hidden = Boolean(points.length)
    el('geoTools').hidden = !points.length
    el('mapTitle').textContent = points.length ? 'Route' : 'Ground track'
    el('mapCard').classList.remove('expanded')
    el('expandMap').textContent = 'Expand'
    el('street').textContent = 'Streets'
    el('credit').hidden = true
    el('geoInfo').hidden = !points.length
    el('mapMessage').textContent = ''
  }
  function tiles(w, h, size) {
    const layer = el('tiles')
    if (!online) return
    const n = 2 ** zoom,
      x0 = cx * size - w / 2,
      y0 = cy * size - h / 2
    const signature = [x0, y0, zoom, w, h].join(',')
    if (signature === lastTiles) return
    lastTiles = signature
    const existing = new Map([...layer.children].map((img) => [img.dataset.key, img]))
    const keep = new Set()
    for (let x = Math.floor(x0 / 256); x < (x0 + w) / 256; x++) {
      for (let y = Math.max(0, Math.floor(y0 / 256)); y < Math.min(n, (y0 + h) / 256); y++) {
        const key = zoom + '/' + x + '/' + y
        let img = existing.get(key)
        if (!img) {
          img = new Image()
          img.alt = ''
          img.dataset.key = key
          img.onerror = () => {
            if (img.isConnected)
              el('mapMessage').textContent = 'Street layer unavailable. Track still works.'
          }
          img.src =
            'https://tile.openstreetmap.org/' + zoom + '/' + (((x % n) + n) % n) + '/' + y + '.png'
          layer.append(img)
        }
        keep.add(key)
        img.style.left = Math.round(x * 256 - x0) + 'px'
        img.style.top = Math.round(y * 256 - y0) + 'px'
      }
    }
    for (const [key, img] of existing) if (!keep.has(key)) img.remove()
  }
  function render() {
    if (!points.length) return
    const surface = layer(el('world')),
      { w, h, c } = surface
    if (!w || !h) return
    if (!fitted) {
      let l = Infinity,
        r = -Infinity,
        t = Infinity,
        b = -Infinity
      for (const [x, y] of points) {
        l = Math.min(l, x)
        r = Math.max(r, x)
        t = Math.min(t, y)
        b = Math.max(b, y)
      }
      cx = (l + r) / 2
      cy = (t + b) / 2
      zoom = clamp(
        Math.floor(
          Math.log2(
            Math.min(
              Math.max(30, w - 68) / Math.max(1e-12, r - l),
              Math.max(30, h - 70) / Math.max(1e-12, b - t)
            ) / 256
          )
        ),
        1,
        19
      )
      fitted = true
    }
    const size = 256 * 2 ** zoom
    tiles(w, h, size)
    xy = ([x, y]) => [(x - cx) * size + w / 2, (y - cy) * size + h / 2]
    if (!online) {
      for (let x = w / 2 - ((cx * size) % 32); x > -32; x -= 32) line(c, x, 0, x, h, '#213746')
      for (let x = w / 2 - ((cx * size) % 32) + 32; x < w; x += 32) line(c, x, 0, x, h, '#213746')
      for (let y = (h / 2 - cy * size) % 32; y < h; y += 32) line(c, 0, y, w, y, '#213746')
    }
    c.lineCap = 'round'
    for (const active of [false, true]) {
      c.beginPath()
      for (let i = 0; i < points.length; i++) {
        if (active && (times[i] < start || times[i] > end)) continue
        const [x, y] = xy(points[i])
        if (!i || times[i] - times[i - 1] > gap || (active && times[i - 1] < start)) c.moveTo(x, y)
        else c.lineTo(x, y)
      }
      c.strokeStyle = online ? '#fff' : '#09141f'
      c.lineWidth = 5
      c.stroke()
      c.strokeStyle = active ? (online ? '#0752c0' : '#66dcff') : '#728697'
      c.lineWidth = 2.6
      c.stroke()
    }
    dot(c, ...xy(points[0]), 5, '#fff')
    const mpp = 40075016.686 / size / Math.cosh(Math.PI * (1 - 2 * cy))
    const step = 10 ** Math.floor(Math.log10(mpp * 80))
    const meters = step * ([5, 2, 1].find((x) => x * step <= mpp * 80) || 1)
    c.fillStyle = '#102131e6'
    c.fillRect(8, h - 35, 96, 29)
    c.fillStyle = '#fff'
    c.fillText(meters >= 1000 ? meters / 1000 + ' km' : fmt(meters) + ' m', 14, h - 19)
    line(c, 14, h - 13, 14 + meters / mpp, h - 13, '#fff', 2)
    restore = surface.restore
    paint(cursor)
  }
  function paint(time) {
    if (!restore || !geo.length) return
    const c = restore(),
      i = nearest(times, time),
      p = geo[i],
      j = Review.lower(times, time)
    if (
      Math.abs(p.t - time) > gap ||
      (j > 0 && j < times.length && times[j] !== time && times[j] - times[j - 1] > gap)
    ) {
      el('geoInfo').textContent = 'No position near cursor'
      return
    }
    const [x, y] = xy(points[i])
    // The fading trail is based on recorded times, independent of replay speed.
    let newer = i
    for (let k = i - 1; k >= 0 && p.t - times[k] <= 6 && k >= i - 600; k--) {
      if (times[k + 1] - times[k] > gap) break
      const [ax, ay] = xy(points[k]),
        [bx, by] = xy(points[newer])
      if (Math.hypot(ax - bx, ay - by) < 1) continue
      c.globalAlpha = Math.max(0.1, 1 - (p.t - times[k]) / 6)
      line(c, ax, ay, bx, by, '#ff982e', 4)
      newer = k
    }
    c.globalAlpha = 1
    dot(c, x, y, 15, '#ff913d44')
    dot(c, x, y, 8, '#12283d')
    dot(c, x, y, 5, '#ffab54')
    el('geoInfo').textContent =
      (demo ? 'Sim · ' : '') +
      p.lat.toFixed(6) +
      ', ' +
      p.lon.toFixed(6) +
      ' · ' +
      p.t.toFixed(3) +
      ' s'
  }
  function setup() {
    const canvas = el('world')
    el('geoPlus').onclick = () => {
      zoom = Math.min(19, zoom + 1)
      render()
    }
    el('geoMinus').onclick = () => {
      zoom = Math.max(1, zoom - 1)
      render()
    }
    el('geoFit').onclick = () => {
      fitted = false
      render()
    }
    el('expandMap').onclick = () => {
      const large = el('mapCard').classList.toggle('expanded')
      el('expandMap').textContent = large ? 'Collapse' : 'Expand'
      fitted = false
      render()
    }
    el('street').onclick = () => {
      if (!online) {
        if (location.protocol !== 'https:') {
          el('mapMessage').textContent = 'Street tiles require the HTTPS site.'
          return
        }
        if (
          !confirm(
            'Load OpenStreetMap tiles? The tile provider receives your IP address and the approximate area you view. Keep this off for sensitive routes.'
          )
        )
          return
      }
      online = !online
      el('street').textContent = online ? 'Grid' : 'Streets'
      el('credit').hidden = !online
      el('mapMessage').textContent = ''
      if (!online) {
        el('tiles').replaceChildren()
        lastTiles = ''
      }
      render()
    }
    canvas.onpointerdown = (e) => {
      if (drag) return
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx, cy }
      canvas.setPointerCapture(e.pointerId)
    }
    canvas.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return
      const size = 256 * 2 ** zoom
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5 && !drag.moved) return
      drag.moved = true
      cx = drag.cx - (e.clientX - drag.x) / size
      cy = clamp(drag.cy - (e.clientY - drag.y) / size, 0, 1)
      if (!drag.frame)
        drag.frame = requestAnimationFrame(() => {
          if (drag) drag.frame = 0
          render()
        })
    }
    canvas.onpointercancel = () => {
      drag = null
    }
    canvas.onpointerup = (e) => {
      if (drag?.id !== e.pointerId) return
      const moved = drag.moved
      drag = null
      if (moved) return
      let best = 24,
        index = -1
      points.forEach((p, i) => {
        const [x, y] = xy(p),
          dist = Math.hypot(e.offsetX - x, e.offsetY - y)
        if (dist < best) {
          best = dist
          index = i
        }
      })
      if (index >= 0) seek(times[index])
    }
    el('mapPlay').onclick = () => $('play').click()
    document.addEventListener('keydown', (e) => {
      if (
        e.key === 'Escape' &&
        !document.querySelector('dialog[open]') &&
        el('mapCard').classList.contains('expanded')
      )
        el('expandMap').click()
    })
  }
  return { setup, reset, render, paint, project }
})()
if (typeof module !== 'undefined') module.exports = Atlas
