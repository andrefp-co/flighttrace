'use strict'
globalThis.ControlRoom = (() => {
  const host = document.createElement('dialog')
  host.id = 'controlRoom'
  host.setAttribute('aria-label', 'Flight computer simulator')
  const desk = document.createElement('div')
  desk.id = 'fcDesk'
  desk.innerHTML = `<header><img src="brand/emblem-small.webp?v=63" width="22" alt=""><img src="brand/wordmark-light-72h.png?v=63" width="78" alt="SWORT"><span> / Flight computer</span><strong id="fcMode">Simulation only</strong><div></div><button data-key="detach">Detach</button><button data-key="close">Close</button></header>
 <nav><button data-key="start">Run live</button><button data-key="pause">Pause</button><button data-key="step">Step 20 ms</button><button data-key="run 10">+10 s</button><button data-key="reset">Reset</button><i></i><button data-key="scope">Scope</button><button data-key="analyze">Log analysis</button><button data-key="export">CSV ↓</button><button data-key="record">Save run</button><button data-key="load">Open run</button><input type="file" hidden accept=".json" id="fcFile"><button data-key="save">Project ↓</button></nav>
 <div id="fcGrid">
 <aside><h3>Simulation targets</h3><div id="fcTargets"></div><button data-key="demo">Run 60 s example</button><h3>Project tools</h3><div id="fcTools"></div></aside>
 <section id="fcMain"><div id="fcMetrics"></div><canvas id="fcTrace" aria-label="Simulated altitude, airspeed and bank against targets over the last 60 seconds"></canvas>
 <div id="fcLegend"><span>Recorded</span><span>Target</span><small>60 s window · 50 Hz recording</small></div></section>
 <section id="fcTerm"><div class="fcTitle">Terminal <span>FlightTrace commands</span><button data-key="help">Help</button></div>
 <pre id="fcLog" role="log"></pre>
 <form id="fcForm"><label for="fcInput">swort $</label><input id="fcInput" aria-label="FlightTrace command" autocomplete="off" spellcheck="false" placeholder="set bank 20" maxlength="140"><button>Enter ↵</button></form></section>
 </div><footer><strong id="fcState">Starting</strong><span id="fcClock"></span><span id="fcModel"></span><span>Virtual I/O only</span></footer>`
  host.append(desk)
  document.body.append(host)
  const el = (id) => desk.querySelector('#fc' + id)
  const tools = {
    cad: 'modelTab',
    drawing: 'drawingTab',
    pcb: 'layoutTab',
    schematic: 'circuitTab',
    flight: 'flyTab',
    world: 'worldOpen',
    code: 'codeTab',
    bench: 'labTab',
    projects: 'versions',
    firmware: 'monitorTab',
  }
  const channels = [
    ['altitude', 'Altitude', 'm', 1],
    ['speed', 'Airspeed', 'm/s', 3],
    ['bank', 'Bank', '°', 5],
  ]
  for (const [id, label, unit] of channels) {
    const form = document.createElement('form')
    form.innerHTML =
      '<label>' +
      label +
      ' · ' +
      unit +
      '<input type="number" id="fc' +
      id +
      '" required step="any"></label><button>Set</button>'
    form.onsubmit = (e) => {
      e.preventDefault()
      command('set ' + id + ' ' + el(id).value)
    }
    el('Targets').append(form)
  }
  for (const key of Object.keys(tools)) {
    const b = document.createElement('button')
    b.dataset.key = 'open ' + key
    b.textContent =
      key === 'pcb' || key === 'cad' ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1)
    el('Tools').append(b)
  }
  for (const label of ['Altitude · m', 'Speed · m/s', 'Bank · °', 'Load · g']) {
    const block = document.createElement('div')
    block.textContent = label
    block.append(document.createElement('b'))
    el('Metrics').append(block)
  }
  let worker,
    snapshot,
    popup,
    raf = 0,
    history = [],
    position = 0
  const screen = () => (popup && !popup.closed ? popup : window)
  function print(s) {
    const l = el('Log')
    l.textContent = (l.textContent + s + '\n').slice(-12000)
    l.scrollTop = l.scrollHeight
  }
  function trace() {
    raf = 0
    if (!snapshot || !desk.isConnected) return
    const canvas = el('Trace'),
      ctx = canvas.getContext('2d'),
      w = canvas.clientWidth,
      h = canvas.clientHeight,
      d = Math.min(screen().devicePixelRatio, 2)
    if (w < 90 || h < 100) return
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d)
      canvas.height = Math.round(h * d)
    }
    ctx.setTransform(d, 0, 0, d, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const data = snapshot.tail,
      start = Math.max(0, snapshot.last[0] - 60)
    ctx.font = '11px monospace'
    for (const [j, [, label, , k]] of channels.entries()) {
      const y0 = (j * (h - 22)) / 3,
        span = (h - 22) / 3 - 24
      const v = data.flatMap((r) => [r[k], r[k + 1]])
      const lo = Math.min(...v) - 0.5,
        hi = Math.max(...v) + 0.5
      const y = (n) => y0 + 12 + (span * (hi - n)) / (hi - lo)
      ctx.fillStyle = '#a4aab2'
      ctx.fillText(hi.toFixed(1), 6, y(hi) + 4)
      ctx.fillText(lo.toFixed(1), 6, y(lo) + 4)
      ctx.fillText(label, w - 72, y0 + 13)
      ctx.strokeStyle = '#2c3237'
      ctx.beginPath()
      for (let t = 0; t <= 5; t++) {
        const x = 60 + (t * (w - 76)) / 5
        ctx.moveTo(x, y0 + 12)
        ctx.lineTo(x, y0 + span + 12)
        if (j === 2) ctx.fillText((start + t * 12).toFixed(0) + 's', x - 14, h - 5)
      }
      for (const n of [lo, hi]) {
        ctx.moveTo(60, y(n))
        ctx.lineTo(w - 16, y(n))
      }
      ctx.stroke()
      for (const diff of [1, 0]) {
        ctx.strokeStyle = diff ? '#e4ad57' : '#72c6a1'
        ctx.setLineDash(diff ? [5, 4] : [])
        ctx.beginPath()
        for (const r of data) ctx.lineTo(60 + ((r[0] - start) * (w - 76)) / 60, y(r[k + diff]))
        ctx.stroke()
        ctx.setLineDash([])
      }
    }
  }
  function render() {
    if (!raf) raf = screen().requestAnimationFrame(trace)
  }
  const observer = new ResizeObserver(render)
  observer.observe(el('Trace'))
  function post(op, args = []) {
    worker.postMessage({
      op,
      args,
      model:
        op === 'reset' || op === 'demo'
          ? Object.fromEntries([...Object.keys(Aero.defaults), 'geometry'].map((k) => [k, p[k]]))
          : undefined,
    })
  }
  function receive({ data }) {
    if (data.error) {
      print(data.error)
      el('State').textContent = 'Unavailable'
      return
    }
    if (data.op === 'record') {
      downloadText('flight-computer.json', JSON.stringify(data.file))
      return
    }
    if (data.op === 'export') {
      downloadText('flight-computer.csv', data.csv)
      return
    }
    if (data.op === 'analyze') {
      try {
        sessionStorage.setItem(
          DeviceProfile.scope('swort.flighttrace.review'),
          JSON.stringify({ name: 'Flight computer · simulation', csv: data.csv })
        )
        location.assign('analyzer.html#run')
      } catch {
        print('Storage unavailable. Save CSV instead.')
      }
      return
    }
    if (data.op === 'scope') {
      if (popup) dock()
      const frames = data.log.map((r) => {
        const a = Atmosphere.at(r[1], r[3])
        return [
          r[0],
          0,
          0,
          r[1],
          r[10],
          0,
          r[5],
          r[3],
          Math.sqrt(Math.max(0, r[3] ** 2 - r[7] ** 2)),
          r[7],
          a.mach,
          a.temperatureK,
          a.pressurePa,
          a.density,
          a.qPa,
          0,
          0,
          0,
          null,
          r[9],
          r[8],
          r[1],
          0,
          'Simulation',
        ]
      })
      FlightStudio.scope(
        frames,
        (i) =>
          print(
            'Sample ' +
              i +
              ' · ' +
              data.log[i]
                .slice(0, 7)
                .map((x) => x.toFixed(2))
                .join(' / ')
          ),
        true
      )
      return
    }
    snapshot = data
    if (data.message) print(data.message)
    if (data.fresh || data.message.startsWith('set '))
      for (const [key] of channels) el(key).value = data.target[key]
    el('State').textContent = data.stop ? 'Stopped' : data.active ? 'Running' : 'Paused'
    el('Clock').textContent =
      (data.ticks / 50).toFixed(2) + ' s  /  ' + data.ticks + ' ticks  /  50 Hz model'
    el('Model').textContent = data.mass.toFixed(1) + ' kg · ' + data.area.toFixed(2) + ' m²'
    el('Metrics')
      .querySelectorAll('b')
      .forEach((b, i) => (b.textContent = data.last[[1, 3, 5, 8][i]].toFixed(2)))
    render()
  }
  function open() {
    if (popup && !popup.closed) {
      popup.focus()
      return
    }
    if (!ready) return
    setRunning(false)
    if (!host.open) host.showModal()
    if (!worker) {
      worker = new Worker('console-worker.js?v=63')
      worker.onmessage = receive
      worker.onerror = () => print('Simulation worker unavailable. Reload the application.')
      print(
        'FlightTrace / simulation terminal\nType help for commands. Try set bank 20 followed by run 10.\nReset reads the active Flight model. CAD edits must be applied to Flight first.'
      )
      post('reset')
    }
    render()
  }
  function dock() {
    const win = popup
    popup = null
    raf = 0
    host.append(desk)
    desk.querySelector('[data-key=detach]').textContent = 'Detach'
    if (win && !win.closed) win.close()
    if (!document.querySelector('dialog[open]')) open()
  }
  function detach() {
    if (popup) {
      dock()
      return
    }
    const win = window.open('', '_blank', 'popup,width=1180,height=760')
    if (!win) {
      print('Window blocked. Allow popups for this site to detach.')
      return
    }
    popup = win
    raf = 0
    win.document.title = 'SWORT · Flight computer'
    const css = win.document.createElement('link')
    css.rel = 'stylesheet'
    css.href = new URL('console.css?v=63', location.href).href
    win.document.head.append(css)
    win.document.body.style.margin = 0
    win.document.body.append(desk)
    host.close()
    desk.querySelector('[data-key=detach]').textContent = 'Dock'
    win.addEventListener('pagehide', () => {
      if (popup === win) {
        popup = null
        host.append(desk)
        raf = 0
        post('pause')
        desk.querySelector('[data-key=detach]').textContent = 'Detach'
      }
    })
    win.addEventListener('resize', render)
    css.onload = render
  }
  function command(input) {
    const text = input.trim()
    if (!text) return
    const [op, ...args] = text.toLowerCase().split(/\s+/)
    print('$ ' + text)
    const counts = {
      start: [0],
      pause: [0],
      step: [0, 1],
      run: [1],
      set: [2],
      record: [0],
      export: [0],
      scope: [0],
      analyze: [0],
      reset: [0],
    }
    if (Object.hasOwn(counts, op) && counts[op].includes(args.length)) {
      if (
        op === 'reset' &&
        snapshot?.ticks &&
        !screen().confirm('Replace the current simulation recording?')
      )
        return
      if (op === 'set' && channels.some(([id]) => id === args[0]) && Number.isFinite(+args[1]))
        el(args[0]).value = args[1]
      post(op, args)
      return
    }
    switch (op) {
      case 'demo':
        if (snapshot?.ticks && !screen().confirm('Replace this simulation with the example?'))
          return
        post('demo')
        break
      case 'load':
        el('File').click()
        break
      case 'help':
        print(
          'start | pause | step [ticks] | run seconds | reset | demo\nset altitude m | set bank deg | set speed m/s\nstatus | ls | open workspace | detach | scope | analyze\nrecord (save run) | load | export (CSV) | save (studio JSON) | clear | close\nSimulation only. No hardware outputs or OS shell access.'
        )
        break
      case 'ls':
        print(Object.keys(tools).join('   '))
        break
      case 'status':
        if (snapshot)
          print(
            el('Clock').textContent +
              ' · ' +
              el('State').textContent +
              '\nTargets ' +
              JSON.stringify(snapshot.target) +
              '\nLargest live catch-up ' +
              snapshot.delay +
              ' ticks'
          )
        break
      case 'save':
        downloadText('flighttrace-project.json', saveProject())
        break
      case 'detach':
        detach()
        break
      case 'clear':
        el('Log').textContent = ''
        break
      case 'close':
        if (popup) dock()
        host.close()
        post('pause')
        break
      case 'open':
        if (Object.hasOwn(tools, args[0])) {
          if (!popup) host.close()
          window.focus()
          $(tools[args[0]]).click()
          break
        }
        print('Unknown workspace. Type ls.')
        break
      default:
        print('Unknown command or missing argument. Type help.')
    }
  }
  el('File').onchange = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 1024 * 1024) return print('Recording exceeds 1 MiB')
    if (snapshot?.ticks && !screen().confirm('Replace this simulation recording?')) return
    try {
      post('load', [JSON.parse(await file.text())])
    } catch {
      print('Invalid simulation file')
    }
  }
  desk.onclick = (e) => {
    const key = e.target.closest('button')?.dataset.key
    if (key) command(key)
  }
  el('Form').onsubmit = (e) => {
    e.preventDefault()
    const v = el('Input').value
    el('Input').value = ''
    if (v) {
      history.push(v)
      position = history.length
      command(v)
    }
  }
  el('Input').onkeydown = (e) => {
    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      position = Math.max(0, Math.min(history.length, position + (e.key === 'ArrowUp' ? -1 : 1)))
      e.target.value = history[position] || ''
    }
  }
  host.onclose = () => {
    if (!popup && worker) post('pause')
    if (location.hash === '#console' && !popup) window.history.replaceState(null, '', '#drawing')
  }
  window.addEventListener('pagehide', () => {
    popup?.close()
    worker?.terminate()
    worker = null
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && host.open) open()
  })
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.code === 'Backquote') {
      e.preventDefault()
      if (host.open) host.close()
      else open()
    }
  })
  $('fcOpen').onclick = open
  return { open }
})()
