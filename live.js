'use strict'
const Live = (() => {
  const local = !!document.querySelector('meta[name="local-engine"]')
  let key = '',
    boardEpoch = 0,
    timer,
    lastPlot,
    tab = 'pcb',
    wave,
    reference,
    hover
  let reflect = () => {}
  const connected = () => !!key
  async function job(name, data, auth = key) {
    if (!auth) throw Error('Connect the local engines first.')
    const r = await fetch((local ? '' : 'http://127.0.0.1:8790') + '/engine/' + name, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-FlightTrace': auth },
      body: JSON.stringify(data),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      keepalive: name === 'disconnect',
      signal: AbortSignal.timeout(65000),
    })
    if (r.status === 403 && key === auth) {
      key = ''
      reflect()
    }
    const out = await r.json()
    if (!r.ok)
      throw Error((out.error || 'Engine failed') + (out.requestId ? ' · ' + out.requestId : ''))
    return out
  }
  // Convex outlines only in browser mode. The desktop worker uses Open Cascade.
  function rounded(q) {
    if (!q.edge || q.edge === 'sharp') return q.loops
    const ring = q.loops[0],
      r = q.radius,
      n = ring.length
    if (!['chamfer', 'fillet'].includes(q.edge) || !(r > 0 && r <= 500) || n < 3 || n > 32)
      throw Error('Use 3 to 32 corners and a positive size up to 500 mm')
    let sign
    const pts = ring.flatMap(([x, y], i) => {
      const dir = ([a, b]) => {
        const len = Math.hypot(a - x, b - y)
        return [(a - x) / len, (b - y) / len, len]
      }
      const a = dir(ring[(i + n - 1) % n]),
        b = dir(ring[(i + 1) % n])
      const cross = a[0] * b[1] - a[1] * b[0],
        theta = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1])))
      sign ??= Math.sign(cross)
      if (cross * sign < 1e-6) throw Error('Use a convex profile or connect FreeCAD')
      const d = q.edge === 'chamfer' ? r : r / Math.tan(theta / 2)
      if (!(2 * d < Math.min(a[2], b[2]))) throw Error('Reduce the corner size')
      const start = [x + d * a[0], y + d * a[1]]
      if (q.edge === 'chamfer') return [start, [x + d * b[0], y + d * b[1]]]
      const cx = start[0] - sign * r * a[1],
        cy = start[1] + sign * r * a[0],
        angle = Math.atan2(start[1] - cy, start[0] - cx)
      return Array.from({ length: 13 }, (_, k) => {
        const t = angle - (sign * (Math.PI - theta) * k) / 12
        return [cx + r * Math.cos(t), cy + r * Math.sin(t)]
      })
    })
    return [pts, ...q.loops.slice(1)]
  }
  function preview(q) {
    return Profiles.extrude({ ...q, loops: rounded(q) })
  }
  let current,
    actions,
    zoom = false
  function image() {
    const plot = $('livePlot')
    const pcb = tab === 'pcb',
      grid = Hardware.grid,
      devices = current.devices
    const box = pcb
      ? [0, 0, 50.8, 38.1]
      : [9, 19, Math.min(devices.length, 3) * 88, Math.ceil(devices.length / 3) * 35.56]
    plot.replaceChildren()
    plot.setAttribute('viewBox', box.join(' '))
    plot.style.width = plot.style.height = zoom ? '200%' : '100%'
    $('liveZoom').textContent = zoom ? 'Fit' : '2×'
    $('liveCopper').setAttribute('aria-pressed', pcb)
    $('liveSheet').setAttribute('aria-pressed', !pcb)
    function draw(tag, attrs, text = '') {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
      el.textContent = text
      plot.append(el)
      return el
    }
    if (lastPlot) {
      const src = lastPlot[tab].replaceAll('#F2EDA1', '#353535').replaceAll('#4D7FC4', '#555555')
      draw('image', {
        x: box[0],
        y: box[1],
        width: box[2],
        height: box[3],
        href: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src),
      })
    } else if (pcb) {
      draw('rect', {
        x: 0,
        y: 0,
        width: 50.8,
        height: 38.1,
        fill: '#e9e7de',
        stroke: '#888',
        'stroke-width': 0.2,
      })
      for (const t of current.tracks)
        draw('polyline', {
          points: t.path.map(([x, y]) => [x * grid, 38.1 - y * grid].join(',')).join(' '),
          stroke: t.layer === 'F.Cu' ? '#ac4d29' : '#626262',
          'stroke-width': 0.32,
          fill: 'none',
        })
      for (const [x, y] of current.pads)
        draw('circle', {
          cx: x * grid,
          cy: 38.1 - y * grid,
          r: 0.7,
          fill: '#fff',
          stroke: '#332c24',
          'stroke-width': 0.4,
        })
    }
    devices.forEach((d, i) => {
      const x = pcb ? (d.x + d.dx / 2) * grid : 50.8 + 88.9 * (i % 3),
        y = pcb ? 38.1 - (d.y + d.dy / 2) * grid : 38.1 + 35.56 * Math.floor(i / 3)
      const w = pcb ? Math.abs(d.dx) * grid + 3 : 70,
        h = pcb ? Math.abs(d.dy) * grid + 3 : 24
      if (!lastPlot && pcb)
        draw('text', { x, y: y - h / 2 - 0.4, 'font-size': 1.2, 'text-anchor': 'middle' }, d.ref)
      if (!lastPlot && !pcb) {
        draw('path', { d: 'M' + (x - 20) + ' ' + y + 'h40', stroke: '#666', 'stroke-width': 0.5 })
        draw('rect', {
          x: x - 10,
          y: y - 4,
          width: 20,
          height: 8,
          stroke: '#555',
          'stroke-width': 0.4,
          fill: 'white',
        })
        for (const [offset, label] of [
          [-25, d.a],
          [0, d.ref],
          [25, d.b],
        ])
          draw('text', { x: x + offset, y: y + 1, 'text-anchor': 'middle', 'font-size': 3 }, label)
        draw('text', { x, y: y + 9, 'text-anchor': 'middle', 'font-size': 3 }, d.label)
      }
      const hit = draw('rect', {
        x: x - w / 2,
        y: y - h / 2,
        width: w,
        height: h,
        rx: pcb ? 0.5 : 2,
        tabindex: 0,
        role: 'button',
        'aria-label': d.ref + ' ' + d.label,
        class: 'partHit',
        'stroke-width': pcb ? 0.18 : 0.5,
      })
      const point = (e) =>
        new DOMPoint(e.clientX, e.clientY).matrixTransform(plot.getScreenCTM().inverse())
      let down
      hit.onkeydown = (e) => {
        if (['Enter', ' '].includes(e.key)) {
          e.preventDefault()
          actions.select(i)
        }
      }
      hit.onpointerdown = (e) => {
        actions.select(i)
        if (pcb) {
          down = point(e)
          hit.setPointerCapture(e.pointerId)
        }
      }
      hit.onpointermove = (e) => {
        if (!down) return
        const p = point(e)
        hit.setAttribute('transform', 'translate(' + (p.x - down.x) + ' ' + (p.y - down.y) + ')')
      }
      hit.onpointercancel = () => {
        down = null
        hit.removeAttribute('transform')
      }
      hit.onpointerup = (e) => {
        if (!down) return
        const p = point(e),
          u = Math.round((p.x - down.x) / grid),
          v = Math.round((down.y - p.y) / grid)
        hit.onpointercancel()
        if (u || v) actions.move(d.x + u, d.y + v, d.r)
      }
    })
    select(actions.index())
  }
  function select(i) {
    if (!current) return
    $('livePlot')
      .querySelectorAll('.partHit')
      .forEach((el, k) => el.setAttribute('aria-pressed', k === i))
  }
  function chart() {
    const svg = $('liveTrace'),
      net = $('liveNet').value
    const idx = wave?.nodes.indexOf(net) ?? -1
    const js = reference.map((row) => [row.t, row['v_' + net]])
    const trace = idx < 0 ? js : wave.rows.map((row) => [row[0], row[idx + 1]])
    const end = js.at(-1)[0],
      hi = Math.max(0.01, ...js.map((r) => r[1])),
      lo = Math.min(0, ...js.map((r) => r[1]))
    let max = hi,
      min = lo
    for (const [, v] of trace) {
      max = Math.max(max, v)
      min = Math.min(min, v)
    }
    const x = (t) => 62 + (t / end) * 518,
      y = (v) => 9 + (96 * (max - v)) / (max - min)
    const path = (a) =>
      a.map(([t, v], i) => (i ? 'L' : 'M') + x(t).toFixed(2) + ' ' + y(v).toFixed(2)).join('')
    svg.replaceChildren()
    function add(tag, attrs, text = '') {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
      el.textContent = text
      svg.append(el)
      return el
    }
    for (let i = 0; i < 3; i++) {
      const v = min + ((max - min) * i) / 2
      add('path', { d: 'M62 ' + y(v) + 'h518', stroke: '#444' })
      add('text', { x: 4, y: y(v) + 4 }, v.toFixed(2) + ' V')
    }
    add('text', { x: 62, y: 123 }, '0 ms')
    add('text', { x: 580, y: 123, 'text-anchor': 'end' }, (end * 1000).toFixed(2) + ' ms')
    if (idx >= 0) add('path', { d: path(js), fill: 'none', stroke: '#f5b84f', 'stroke-width': 3 })
    add('path', { d: path(trace), fill: 'none', stroke: 'white', 'stroke-width': 1.6 })
    const cursor = add('circle', { r: 4, fill: '#fff' })
    hover = (t) => {
      const [time, v] = trace.reduce((a, b) => (Math.abs(a[0] - t) < Math.abs(b[0] - t) ? a : b))
      cursor.setAttribute('cx', x(time))
      cursor.setAttribute('cy', y(v))
      $('liveRead').textContent = (time * 1000).toFixed(3) + ' ms   ' + v.toFixed(4) + ' V'
    }
    hover(end / 2)
    svg.onpointermove = (e) =>
      hover(
        ((new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()).x - 62) /
          518) *
          end
      )
    let diff = ''
    if (idx >= 0) {
      let j = 1,
        square = 0
      for (const [t, v] of js) {
        while (j < trace.length - 1 && trace[j][0] < t) j++
        const [a, va] = trace[j - 1],
          [b, vb] = trace[j]
        const ref = va + (vb - va) * Math.max(0, Math.min(1, (t - a) / (b - a || 1)))
        square += (ref - v) ** 2
      }
      diff = '   /   RMS Δ ' + (Math.sqrt(square / js.length) * 1000).toPrecision(3) + ' mV'
    }
    $('liveStats').textContent =
      (idx >= 0 ? 'White · ngspice    Gold · FlightTrace' : 'FlightTrace') +
      '   /   ' +
      trace.length +
      ' samples' +
      diff
  }
  function cancel() {
    clearTimeout(timer)
    boardEpoch++
  }
  function check(p, b, controls) {
    current = b
    actions = controls
    cancel()
    const epoch = boardEpoch
    lastPlot = wave = null
    image()
    reference = b.rows
    const probe = $('liveNet'),
      nets = [...new Set(b.devices.flatMap((d) => [d.a, d.b]))].filter((n) => n !== '0'),
      old = probe.value
    probe.replaceChildren(...nets.map((n) => new Option(n, n)))
    probe.value = nets.includes(old) ? old : nets.includes('out') ? 'out' : nets.at(-1)
    probe.onchange = chart
    chart()

    $('liveChecks').textContent = b.errors.length
      ? b.errors.join(' · ')
      : connected()
        ? 'Checking schematic and copper…'
        : 'Browser drawing · Select a part or drag a footprint. Connect Engines for native checks.'
    if (!connected()) return

    timer = setTimeout(() => {
      if (!b.errors.length)
        job('board', p)
          .then((result) => {
            if (epoch !== boardEpoch) return
            lastPlot = result
            image()
            $('liveChecks').textContent = [
              'KiCad ' + result.version,
              'ERC ' + result.erc.length,
              'DRC + parity ' + result.drc.length,
              ...result.erc,
              ...result.drc,
            ].join('   /   ')
          })
          .catch((e) => {
            if (epoch !== boardEpoch) return
            $('liveChecks').textContent = 'Browser drawing · KiCad unavailable · ' + e.message
          })
      job('spice', p)
        .then((data) => {
          if (epoch !== boardEpoch) return
          wave = data
          chart()
        })
        .catch((e) => {
          if (epoch === boardEpoch) $('liveStats').textContent = 'FlightTrace only · ' + e.message
        })
    }, 420)
  }
  function init() {
    const setup = $('engineSetup')
    reflect = () => {
      $('engineState').textContent = key
        ? 'Paired for this tab. Disconnects after 15 minutes of inactivity.'
        : 'Browser solver active. Pair using the current one-time code.'
      $('liveConnect').textContent = connected() ? '● Engines' : 'Engines'
      $('engineToggle').hidden = true
      $('pairFields').hidden = false
      $('pairKey').hidden = $('pairGo').hidden = !!key
      $('pairOff').hidden = !key
    }
    function update() {
      reflect()
      window.dispatchEvent(new Event('engineschanged'))
    }
    reflect()
    $('liveConnect').onclick = $('liveLink').onclick = () => setup.showModal()
    setup.addEventListener('close', () => {
      $('pairKey').value = ''
    })
    $('pairGo').onclick = async () => {
      const code = $('pairKey').value.trim()
      $('pairKey').value = ''
      $('pairGo').disabled = true
      try {
        const hosted = ['https://swort.org', 'https://andrefp-co.github.io'].includes(
          location.origin
        )
        if (
          !((local && location.hostname === '127.0.0.1') || (!local && hosted)) ||
          !/^[a-f0-9]{64}$/.test(code)
        )
          throw Error('Use FlightTrace and the one-time code in your private pairing file.')
        const result = await job('hello', {}, code)
        if (!result.connected || !/^[a-f0-9]{64}$/.test(result.session))
          throw Error('Pairing unavailable.')
        key = result.session
        update()
        setup.close()
      } catch (e) {
        $('engineState').textContent = 'Connection failed · ' + e.message
      } finally {
        $('pairGo').disabled = false
      }
    }
    function disconnect() {
      const previous = key
      key = ''
      cancel()
      if (previous) job('disconnect', {}, previous).catch(() => {})
    }
    $('pairOff').onclick = () => {
      disconnect()
      update()
    }
    window.addEventListener('pagehide', () => {
      disconnect()
      reflect()
    })
    $('liveZoom').onclick = () => {
      zoom = !zoom
      image()
    }
    $('liveCopper').onclick = () => {
      tab = 'pcb'
      image()
    }
    $('liveSheet').onclick = () => {
      tab = 'schematic'
      image()
    }
  }
  document.addEventListener('DOMContentLoaded', init)
  return { job, connected, rounded, preview, check, cancel, select }
})()
