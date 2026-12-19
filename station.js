'use strict'
globalThis.FlightStudio = (() => {
  const $ = (k) => document.getElementById(k)
  function dialog(title, body) {
    const d = document.createElement('dialog')
    d.className = 'station'
    d.setAttribute('aria-label', title)
    d.innerHTML =
      '<div class="stationTitle"><img src="brand/emblem-small.webp?v=65" height="25" alt="SWORT"><b></b><output id="solidBackend"></output><button>Close</button></div>' +
      body
    d.querySelector('b').textContent = title
    d.querySelector('button').onclick = () => d.close()
    d.addEventListener('close', () => d.remove(), { once: true })
    document.body.append(d)
    d.showModal()
    return d
  }
  function job(d, kind, input) {
    return new Promise((resolve, reject) => {
      const w = new Worker('kernel.js?v=65')
      const cancel = () => {
        w.terminate()
        d.removeEventListener('close', cancel)
      }
      d.addEventListener('close', cancel)
      w.onmessage = ({ data }) => {
        cancel()
        if (data.error) reject(Error(data.error))
        else resolve(data.result)
      }
      w.onerror = () => {
        cancel()
        reject(Error('Worker unavailable'))
      }
      w.postMessage({ kind, input })
    })
  }
  // This file can run from a nested release bundle. Resolve the 3D runtime
  // against the page like the worker and the other on-demand editors.
  const loadRenderer = () => import(new URL('solid.js?v=65', document.baseURI).href)
  async function solid(pcb, file) {
    const d = dialog(
      file
        ? 'GLB reference · read only'
        : pcb
          ? 'Electronics   /   3D board'
          : 'Design   /   Assembly',
      `
  <div class="stationBar"><select id="solidMode" aria-label="Display"><option>Realistic</option><option>Engineering</option><option>Analysis</option><option>Cinematic</option></select>
  <select id="solidProjection" aria-label="Projection"><option>Orthographic</option><option>Perspective</option></select>
  <button data-view="0,1.5707">Top</button><button data-view="0,0">Front</button><button data-view="1.5707,0">Right</button><button id="solidFit">Fit</button>
  <select id="solidPart" aria-label="Component"><option value="">All components</option></select>
  <label><input type="checkbox" id="solidOnly"> Isolate</label><label><input type="checkbox" id="solidGhost"> Ghost others</label>
  <button disabled id="solidEdit">Edit selection</button><select id="sectionAxis" aria-label="Section plane"><option>Section off</option><option>Cut X</option><option>Cut Y</option><option>Cut Z</option></select><input type="range" id="sectionDepth" hidden aria-label="Section offset" value="50"><label><input type="checkbox" id="solidAA"> 4× still AA</label><button id="solidShot">4K PNG</button></div>
  <div id="solidHost"></div><output id="solidInfo">Preparing geometry…</output>`
    )
    try {
      if (file) {
        const module = await loadRenderer()
        const groups = await module.reference(file)
        if (d.open) await module.show(d, groups, null)
        return
      }
      let data
      if (pcb) {
        const b = LayoutDesk.currentBoard()
        data = { board: { ...Layout.mesh(b), parts: b.parts.map((p) => p.ref + ' · ' + p.kind) } }
      } else data = Designer.inspectGeometry()
      const [module, groups] = await Promise.all([loadRenderer(), job(d, 'geometry', data)])
      if (d.open) await module.show(d, groups, pcb ? LayoutDesk.selectPart : Designer.selectPart)
    } catch (e) {
      if (d.open) $('solidInfo').textContent = '3D unavailable · ' + e.message
    }
  }
  $('refGLB').onchange = (e) => {
    const f = e.target.files[0]
    if (f) solid(false, f)
    e.target.value = ''
  }
  $('refOpen').onclick = () => $('refGLB').click()
  $('solidOpen').onclick = () => solid(false)
  $('solidBoard').onclick = () => solid(true)
  $('solidBOM').onclick = () => {
    const b = LayoutDesk.currentBoard()
    const d = dialog(
      'Electronics   /   Bill of materials',
      '<div class="stationBar"><input placeholder="Filter by reference or part" type="search"><button>Save CSV</button></div><div class="stationTable"><table></table></div>'
    )
    const table = d.querySelector('table'),
      search = d.querySelector('input')
    const rows = [
      ['Reference', 'Part', 'Value', 'X (mm)', 'Y (mm)', 'Rotation (°)', 'Connected pins'],
    ]
    for (const p of b.parts)
      rows.push([
        p.ref,
        p.kind,
        p.value || '',
        p.x,
        p.y,
        90 * p.r,
        Object.values(p.nets || {}).filter(Boolean).length,
      ])
    for (const r of rows) {
      const tr = table.insertRow()
      for (const a of r) tr.insertCell().textContent = a
    }
    search.oninput = () =>
      Array.from(table.rows).forEach(
        (tr, i) =>
          (tr.hidden = i > 0 && !tr.textContent.toLowerCase().includes(search.value.toLowerCase()))
      )
    d.querySelector('.stationBar button').onclick = () =>
      downloadText(
        'board-parts.csv',
        rows
          .map((r) =>
            r
              .map(
                (a) =>
                  '"' +
                  String(a)
                    .replace(/^[=+@-]/, "'$&")
                    .replaceAll('"', '""') +
                  '"'
              )
              .join(',')
          )
          .join('\n')
      )
    table.onclick = (e) => {
      const i = e.target.closest('tr')?.rowIndex
      if (i) {
        d.close()
        LayoutDesk.selectPart(i - 1)
      }
    }
  }
  function docks(node, center, left, right, key) {
    const desktop = matchMedia('(min-width:1100px)')
    const stage = node.querySelector(center)
    node.classList.add('dockGrid')
    for (const [side, selector, base] of [
      ['left', left, 212],
      ['right', right, 249],
    ]) {
      const pane = node.querySelector(selector)
      const storage = 'ft.dock.' + key + '.' + side
      let width = base
      try {
        const saved = localStorage.getItem(storage)
        if (saved !== null) width = +saved
      } catch {}
      const grip = document.createElement('div')
      grip.className = 'dockGrip ' + side
      grip.setAttribute('role', 'separator')
      grip.tabIndex = 0
      grip.setAttribute('aria-orientation', 'vertical')
      grip.setAttribute('aria-label', side + ' panel width')
      const button = document.createElement('button')
      button.title = 'Show or hide ' + side + ' panel · drag rail to resize'
      button.type = 'button'
      button.className = 'dockSwitch ' + side
      stage.append(grip, button)
      const show = (w) => {
        width = Number.isFinite(w) ? Math.round(w < 80 ? 0 : Math.max(180, Math.min(370, w))) : base
        node.style.setProperty('--' + side, width + 'px')
        pane.classList.toggle('folded', !width)
        grip.setAttribute('aria-valuenow', width)
        grip.setAttribute('aria-valuemax', '370')
        button.textContent = (side === 'left') === !!width ? '‹' : '›'
        button.setAttribute('aria-expanded', !!width)
      }
      const save = () => {
        try {
          localStorage.setItem(storage, width)
        } catch {}
      }
      show(width)
      const dir = side === 'left' ? 1 : -1
      let start
      grip.onpointerdown = (e) => {
        grip.setPointerCapture(e.pointerId)
        start = [e.clientX, width]
      }
      grip.onpointermove = (e) => {
        if (start) show(start[1] + dir * (e.clientX - start[0]))
      }
      grip.onlostpointercapture = () => {
        start = null
        save()
      }
      grip.ondblclick = () => {
        show(base)
        save()
      }
      grip.onkeydown = (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          show(width + dir * (e.key === 'ArrowLeft' ? -16 : 16))
          save()
        }
      }
      button.onclick = () => {
        show(width ? 0 : base)
        save()
      }
      for (const a of [button, grip])
        for (const k of ['pointerdown', 'pointermove', 'click', 'dblclick'])
          a.addEventListener(k, (e) => e.stopPropagation())
    }
  }
  docks(document.querySelector('#designer .board'), '#viewport', '.tree', '.inspector', 'cad')
  docks($('mlDesk'), '#mlCenter', '.mlLeft', '.mlRight', 'pcb')
  function scope(frames, inspect, computer = false) {
    const d = dialog(
      computer ? 'Computer   /   Signal inspection' : 'World   /   Signal inspection',
      `<div class="stationBar"><select id="signalA" aria-label="First channel"></select><select id="signalB" aria-label="Second channel"></select><select id="scopeView" aria-label="Horizontal axis"><option>Time</option><option>Spectrum</option></select><button id="scopeCSV">Export channels</button><button id="scopeGo">Show in World</button></div><div id="scopePlots"><canvas></canvas><canvas></canvas></div><div class="stationBar"><output id="scopePosition"></output><input type="range" id="scopeScrub" aria-label="Sample or bin" min="0"></div><div id="scopeStats"></div>`
    )
    const selects = [$('signalA'), $('signalB')],
      plots = [...d.querySelectorAll('canvas')],
      slider = $('scopeScrub')
    if (frames.length < 2) {
      $('scopeStats').textContent = 'Play a sequence before inspecting signals.'
      d.querySelectorAll('button:not(.stationTitle button),select,input').forEach(
        (a) => (a.disabled = true)
      )
      return
    }
    const time = frames.map((r) => r[0]),
      colors = ['#72c6a1', '#e4ad57']
    for (const a of selects) a.innerHTML = $('runChannel').innerHTML
    if (computer) {
      $('scopeGo').textContent = 'Print sample'
      for (const select of selects) {
        for (const k of ['21', '22', '8']) select.querySelector('[value="' + k + '"]')?.remove()
        select.add(new Option('Load · g', '20'))
        select.add(new Option('Throttle · fraction', '19'))
      }
    }
    selects[0].value = computer ? '3' : $('runChannel').value
    selects[1].value = selects[0].value === '9' ? '7' : '9'
    const channels = () => selects.map((s) => s.selectedOptions[0].text)
    let batch = 0,
      series = [],
      stats = [],
      pending = 0
    const frequency = () => $('scopeView').selectedIndex === 1
    function draw() {
      pending = 0
      if (!d.open || !stats.length) return
      const index = +slider.value,
        fft = frequency()
      const format = (x) => Number(x.toPrecision(5))
      const axis = fft ? stats[0].bins.map((_, i) => i / (stats[0].dt * stats[0].n)) : time
      $('scopePosition').textContent =
        format(axis[index]) + (fft ? ' Hz' : ' s   /   ' + frames[index][23])
      plots.forEach((canvas, i) => {
        const c = canvas.getContext('2d'),
          w = canvas.clientWidth,
          h = canvas.clientHeight,
          r = Math.min(devicePixelRatio, 2)
        if (w < 90 || h < 70) return
        if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) {
          canvas.width = Math.round(w * r)
          canvas.height = Math.round(h * r)
        }
        c.setTransform(r, 0, 0, r, 0, 0)
        c.clearRect(0, 0, w, h)
        const data = fft ? stats[i].bins : series[i],
          lo = fft ? 0 : stats[i].min,
          hi = fft ? Math.max(...data) : stats[i].max
        const x = (j) => 68 + ((w - 84) * (axis[j] - axis[0])) / (axis.at(-1) - axis[0]),
          y = (a) => h - 28 - (h - 70) * (hi === lo ? 0.5 : (a - lo) / (hi - lo))
        c.fillStyle = colors[i]
        c.font = '13px Plex'
        c.fillText(channels()[i] + '    ' + format(data[index]), 12, 20)
        c.font = '11px PlexMono'
        c.fillStyle = '#a2acb6'
        c.strokeStyle = '#34373c'
        c.beginPath()
        for (let j = 0; j <= 4; j++) {
          const v = lo + ((hi - lo) * j) / 4,
            px = 68 + ((w - 84) * j) / 4
          c.moveTo(px, 42)
          c.lineTo(px, h - 28)
          c.moveTo(68, y(v))
          c.lineTo(w - 16, y(v))
          c.fillText(format(v), 5, y(v) + 4)
          c.fillText(format(axis[0] + ((axis.at(-1) - axis[0]) * j) / 4), px - 13, h - 8)
        }
        c.stroke()
        c.strokeStyle = colors[i]
        c.lineWidth = 1.5
        c.beginPath()
        for (let j = 0; j < data.length; j++) c.lineTo(x(j), y(data[j]))
        c.stroke()
        c.strokeStyle = '#ecedef'
        c.lineWidth = 1
        c.beginPath()
        c.moveTo(x(index), 33)
        c.lineTo(x(index), h - 27)
        c.stroke()
        c.fillStyle = '#ecedef'
        c.beginPath()
        c.arc(x(index), y(data[index]), 3, 0, 7)
        c.fill()
      })
    }
    function request() {
      if (!pending) pending = requestAnimationFrame(draw)
    }
    function mode() {
      if (!stats.length) return
      slider.max = (frequency() ? stats[0].bins.length : time.length) - 1
      slider.value = frequency() ? 0 : time.length - 1
      $('scopeGo').disabled = frequency()
      $('scopeStats').textContent =
        stats
          .map(
            (s, i) => channels()[i] + '   mean ' + s.mean.toFixed(3) + '   RMS ' + s.rms.toFixed(3)
          )
          .join('   |   ') +
        (stats[0].bins
          ? '   /   FFT · last ' +
            stats[0].n +
            ' samples · Hann · DC removed · ' +
            (1 / (stats[0].dt * stats[0].n)).toFixed(4) +
            ' Hz/bin'
          : '   /   FFT requires 16 uniformly timed samples within 1%')
      request()
    }
    async function update() {
      const current = ++batch
      series = selects.map((a) => frames.map((r) => r[+a.value]))
      stats = []
      $('scopeStats').textContent = 'Calculating…'
      try {
        const out = await Promise.all(series.map((values) => job(d, 'spectrum', { time, values })))
        if (current !== batch || !d.open) return
        stats = out
        $('scopeView').options[1].disabled = !out[0].bins
        if (!out[0].bins) $('scopeView').selectedIndex = 0
        mode()
      } catch (e) {
        if (current === batch && d.open) $('scopeStats').textContent = e.message
      }
    }
    slider.oninput = request
    for (const a of selects) a.onchange = update
    $('scopeView').onchange = mode
    $('scopeGo').onclick = () => {
      if (stats.length && !frequency()) {
        d.close()
        inspect(+slider.value)
      }
    }
    $('scopeCSV').onclick = () => {
      if (!stats.length) return
      const fft = frequency(),
        data = fft ? stats.map((s) => s.bins) : series
      downloadText(
        'world-' + (fft ? 'fft' : 'channels') + '.csv',
        [
          [fft ? 'Hz' : 'time_s', ...channels()].join(','),
          ...data[0].map((v, i) =>
            [fft ? i / (stats[0].n * stats[0].dt) : time[i], v, data[1][i]].join(',')
          ),
        ].join('\n')
      )
    }
    for (const canvas of plots) {
      canvas.onpointerdown = (e) => {
        canvas.setPointerCapture(e.pointerId)
        canvas.onpointermove(e)
      }
      canvas.onpointermove = (e) => {
        if (!canvas.hasPointerCapture(e.pointerId)) return
        const box = canvas.getBoundingClientRect()
        const ratio = Math.min(1, Math.max(0, (e.clientX - box.left - 68) / (box.width - 84)))
        const t = time[0] + ratio * (time.at(-1) - time[0])
        slider.value = frequency()
          ? Math.round(ratio * slider.max)
          : time.reduce((j, v, i) => (Math.abs(v - t) < Math.abs(time[j] - t) ? i : j), 0)
        request()
      }
    }
    const observer = new ResizeObserver(request)
    observer.observe(plots[0])
    d.onclose = () => observer.disconnect()
    update()
  }

  return { scope }
})()
