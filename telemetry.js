'use strict'
;(() => {
  const $ = (id) => document.getElementById(id)
  const worker = new Worker('telemetry-worker.js?v=64')
  const waiting = new Map()
  let seq = 0,
    run = '',
    meta = null,
    point = null,
    start,
    end,
    traces = [],
    generation = 0,
    cursor = 0,
    snapshot = 0,
    loading = false
  const colors = ['#edbd73', '#8ed7b5', '#d8dadd', '#de998f']
  function say(text, error = false) {
    $('readout').textContent = text
    $('readout').classList.toggle('error', error)
  }
  function issue(e) {
    say(e.message || 'Cannot display that recording.', true)
  }
  function job(type, input) {
    const id = ++seq
    return new Promise((resolve, reject) => {
      waiting.set(id, { resolve, reject })
      worker.postMessage({ type, id, ...input })
    })
  }
  worker.onmessage = ({ data }) => {
    const p = waiting.get(data.id)
    waiting.delete(data.id)
    if (p) data.ok ? p.resolve(data) : p.reject(Error(data.error))
  }
  worker.onerror = () => {
    for (const p of waiting.values())
      p.reject(Error('Telemetry worker unavailable. Reload the page.'))
    waiting.clear()
  }
  const safe =
    (fn) =>
    (...args) =>
      Promise.resolve()
        .then(() => fn(...args))
        .catch(issue)
  const val = (n) => (Number.isFinite(n) ? String(Number(n.toPrecision(6))) : 'missing')
  const time = (n) => n.toFixed(3) + ' s'
  function line(parent, tag, text) {
    const n = document.createElement(tag)
    n.textContent = text
    parent.append(n)
    return n
  }
  function xAt(w, x) {
    return start === end ? w / 2 : 63 + ((w - 84) * (x - start)) / (end - start || 1)
  }
  function plot(track) {
    if (!track.info) return
    const { canvas, info, color } = track
    const g = canvas.getContext('2d'),
      w = canvas.clientWidth,
      h = canvas.clientHeight,
      s = info.stats
    if (!w || !h) return
    const scale = Math.min(devicePixelRatio || 1, 2)
    canvas.width = w * scale
    canvas.height = h * scale
    g.scale(scale, scale)
    g.font = '11px PlexMono, monospace'
    g.fillStyle = '#b8bdbf'
    if (!s.count) {
      g.fillText('No finite readings in view', 16, 30)
      return
    }
    const pad = (s.max - s.min) * 0.12 || Math.max(0.001, Math.abs(s.max) * 0.01)
    const a = s.min - pad,
      b = s.max + pad
    const y = (v) => h - 25 - ((v - a) / (b - a)) * (h - 34),
      x = (v) => xAt(w, v)
    const steps = w > 630 ? 8 : 4
    for (let i = 0; i <= steps; i++) {
      const at = start + ((end - start) * i) / steps
      g.strokeStyle = '#252b2f'
      g.beginPath()
      g.moveTo(x(at), 8)
      g.lineTo(x(at), h - 25)
      g.stroke()
      g.textAlign = 'center'
      g.fillText(val(at), x(at), h - 7, Math.min(69, (w - 77) / steps - 3))
    }
    for (let i = 0; i <= 3; i++) {
      const num = a + ((b - a) * i) / 3
      g.strokeStyle = '#31373c'
      g.beginPath()
      g.moveTo(63, y(num))
      g.lineTo(w - 21, y(num))
      g.stroke()
      g.textAlign = 'right'
      g.fillText(val(num), 56, y(num) + 4, 51)
    }
    if (Number.isFinite(track.limit) && track.limit >= a && track.limit <= b) {
      g.strokeStyle = '#f0a2a0'
      g.setLineDash([4, 4])
      g.beginPath()
      g.moveTo(63, y(track.limit))
      g.lineTo(w - 21, y(track.limit))
      g.stroke()
      g.setLineDash([])
    }
    g.lineWidth = 1.5
    g.strokeStyle = color
    g.beginPath()
    let gap = true
    for (const r of info.samples) {
      if (!r) {
        gap = true
        continue
      }
      if (gap) {
        g.moveTo(x(r[0]), y(r[1]))
        g.lineTo(x(r[0]) + 0.75, y(r[1]))
        gap = false
      } else g.lineTo(x(r[0]), y(r[1]))
    }
    g.stroke()
    if (point && point.time >= start && point.time <= end) {
      const t = x(point.time),
        v = point.values[s.name]
      g.lineWidth = 1
      g.strokeStyle = '#d3d7d7'
      g.beginPath()
      g.moveTo(t, 7)
      g.lineTo(t, h - 25)
      g.stroke()
      if (Number.isFinite(v)) {
        g.fillStyle = color
        g.beginPath()
        g.arc(t, y(v), 3.6, 0, Math.PI * 2)
        g.fill()
      }
    }
  }
  function renderCursor() {
    if (!point) return
    $('scrubber').value = Math.round((100000 * (point.time - start)) / (end - start || 1))
    $('stamp').textContent = time(point.time)
    $('scrubber').setAttribute('aria-valuetext', time(point.time))
    for (const item of traces) {
      if (!item.info) continue
      item.value.textContent = val(point.values[item.name])
      plot(item)
    }
  }
  const inspect = safe(async (t) => {
    if (!meta || loading) return
    const id = ++cursor
    const match = await job('seek', { time: t })
    if (cursor !== id || loading) return
    point = match
    renderCursor()
  })
  function focus(name) {
    $('channel').value = name
    for (const row of traces) row.node.classList.toggle('active', row.name === name)
    const row = traces.find((r) => r.name === name)
    $('limit').value = row?.limit ?? ''
    $('events').replaceChildren()
    $('eventBox').hidden = row?.limit === undefined
    if (row?.info && row.limit !== undefined) {
      $('eventCount').textContent =
        row.info.eventCount +
        (row.info.eventCount === 1 ? ' transition at ' : ' transitions at ') +
        val(row.limit) +
        (row.info.eventCount > 100 ? ' · first 100 shown' : '')
      for (const e of row.info.events.slice(0, 100)) {
        const b = line($('events'), 'button', (e.direction === 'up' ? '↑ ' : '↓ ') + time(e.time))
        b.onclick = () => inspect(e.time)
      }
    }
  }
  async function refresh() {
    if (!meta || loading) return
    const id = ++generation
    const width = Math.max(20, Math.min(2200, $('traces').clientWidth - 105))
    const info = await Promise.all(
      traces.map((r) => job('query', { channel: r.name, start, end, width, threshold: r.limit }))
    )
    if (generation !== id || loading) return
    for (let j = 0; j < info.length; j++) {
      const item = traces[j],
        s = info[j].stats
      item.info = info[j]
      item.nums.replaceChildren()
      const extreme = (label, value) => {
        const sample = item.info.samples.find((r) => r && r[1] === value)
        const action = line(item.nums, 'button', label + ' ' + val(value))
        action.disabled = !sample
        action.title = sample ? 'Jump to ' + time(sample[0]) : 'No finite readings'
        action.setAttribute('aria-label', 'Go to ' + label.toLowerCase() + ' of ' + item.name)
        action.onclick = () => {
          focus(item.name)
          inspect(sample[0])
        }
      }
      extreme('Min', s.min)
      line(item.nums, 'span', 'Mean ' + val(s.mean))
      extreme('Max', s.max)
      line(item.nums, 'span', 'Missing ' + s.missing)
      plot(item)
    }
    $('selection').textContent =
      (info[0]?.rows || 0).toLocaleString() +
      ' rows in view · ' +
      time(start) +
      ' to ' +
      time(end) +
      ' · gap rule ' +
      val(meta.gapSeconds) +
      ' s'
    focus($('channel').value)
    renderCursor()
  }
  function add(name) {
    if (!name || traces.some((x) => x.name === name)) return
    if (traces.length >= 4) throw Error('Remove a trace before adding a fifth.')
    const node = line($('traces'), 'div', '')
    node.className = 'track'
    const head = line(node, 'div', '')
    head.className = 'graphhead'
    const title = line(head, 'button', name)
    const out = line(head, 'output', ''),
      nums = line(head, 'span', '')
    nums.className = 'nums'
    const del = line(head, 'button', '×')
    del.setAttribute('aria-label', 'Remove ' + name)
    const canvas = line(node, 'canvas', '')
    canvas.setAttribute('aria-label', name + ' by time in seconds')
    const color = colors.find((c) => !traces.some((x) => x.color === c))
    out.style.color = color
    const item = { node, canvas, color, value: out, nums, name }
    traces.push(item)
    title.onclick = () => focus(name)
    del.onclick = safe(async () => {
      if (traces.length === 1) throw Error('Add another channel before removing the last trace.')
      node.remove()
      traces = traces.filter((r) => r !== item)
      if ($('channel').value === name) $('channel').value = traces[0].name
      await refresh()
    })
    const read = (e) => {
      if (!item.info) return
      const x = e.clientX - canvas.getBoundingClientRect().left
      if ($('channel').value !== name) focus(name)
      inspect(
        start + Math.max(0, Math.min(1, (x - 63) / (canvas.clientWidth - 84))) * (end - start)
      )
    }
    canvas.onpointerdown = read
    canvas.onpointermove = (e) => {
      if (e.buttons === 1) read(e)
    }
    return item
  }
  const load = safe(async (file, project = false) => {
    if (loading) return
    loading = true
    generation++
    cursor++
    const id = ++snapshot
    say('Reading local samples…')
    const example = !file && !project
    let label = file?.name,
      data,
      bytes
    try {
      if (file) {
        if (file.size <= 64 * 1024 * 1024 && crypto.subtle) bytes = await file.arrayBuffer()
        data = { file }
      } else {
        await DeviceProfile.ready
        if (DeviceProfile.locked) throw Error('Session locked.')
        const raw = project
          ? DeviceProfile.storage().getItem(Revisions.key)
          : await (await fetch('teton-project.json', { credentials: 'omit' })).text()
        const doc = JSON.parse(raw)
        if (!Array.isArray(doc?.rows) || doc.rows.length < 2 || doc.rows.length > 20000)
          throw Error('Record a Studio run before opening it here.')
        if (crypto.subtle) bytes = new TextEncoder().encode(raw)
        const cols = ['t', 'v', 'h', 'bank', 'throttle', 'alpha', 'x', 'y', 'gamma', 'psi']
        const header =
          't,speed_m_s,height_m,bank_deg,throttle,alpha_deg,east_m,north_m,gamma_rad,heading_rad'
        data = {
          text: [
            header,
            ...doc.rows.map((r) => cols.map((c) => (Number.isFinite(r[c]) ? r[c] : '')).join(',')),
          ].join('\n'),
        }
        label = project
          ? 'Saved project · ' + String(doc.workspace?.name || 'untitled').slice(0, 60)
          : 'Teton · simulated flight · example bank threshold 20°'
      }
      const digest = bytes
        ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
            v.toString(16).padStart(2, '0')
          ).join('')
        : ''
      bytes = undefined
      const next = await job('load', data)
      if (id !== snapshot || DeviceProfile.locked) return
      meta = next
      start = meta.start
      end = meta.end
      point = null
      run = digest
      traces = []
      $('traces').replaceChildren()
      $('channel').replaceChildren()
      for (const c of meta.channels) $('channel').add(new Option(c.name, c.name))
      if (example) {
        add('bank_deg')
        add('throttle')
        add('alpha_deg')
        traces[0].limit = 20
      } else {
        for (const c of meta.channels.filter((x) => x.count).slice(0, 3)) add(c.name)
      }
      if (!traces.length) add(meta.channels[0].name)
      $('channel').value = traces[0].name
      say(
        label + ' · ' + meta.rows.toLocaleString() + ' rows · ' + meta.channels.length + ' channels'
      )
      $('digest').textContent = digest
        ? 'Run ' + digest.slice(0, 14)
        : 'Time links unavailable for this file'
    } finally {
      loading = false
    }
    await refresh()
    if (id === snapshot) await inspect((example && traces[0]?.info?.events[0]?.time) || start)
  })
  $('channel').onchange = () => focus($('channel').value)
  $('addTrace').onclick = safe(async () => {
    if (!loading && meta) {
      add($('channel').value)
      await refresh()
    }
  })
  $('applyLimit').onclick = safe(async () => {
    if (loading || !meta) return
    if (!$('limit').validity.valid) throw Error('Enter a finite threshold.')
    const key = $('channel').value
    const trace = traces.find((item) => item.name === key) || add(key)
    trace.limit = $('limit').value === '' ? undefined : $('limit').valueAsNumber
    await refresh()
  })
  $('scrubber').oninput = () =>
    inspect(start + ((end - start) * $('scrubber').valueAsNumber) / 100000)
  function zoom(scale) {
    if (!meta || loading || !point || start === end) return
    const length = Math.min(
      meta.end - meta.start,
      Math.max((meta.end - meta.start) / 1e6, (end - start) * scale)
    )
    start = Math.max(meta.start, Math.min(meta.end - length, point.time - length / 2))
    end = Math.min(meta.end, start + length)
    if (scale === Infinity) {
      start = meta.start
      end = meta.end
    }
    safe(refresh)()
  }
  $('larger').onclick = () => zoom(0.5)
  $('smaller').onclick = () => zoom(2)
  $('all').onclick = () => zoom(Infinity)
  $('demo').onclick = () => load(null)
  $('mine').onclick = () => load(null, true)
  $('recording').onchange = (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) load(file)
  }
  let timer
  window.addEventListener('resize', () => {
    clearTimeout(timer)
    timer = setTimeout(safe(refresh), 125)
  })
  const group = TeamRelay.mount($('discussion'), {
    getAnchor: () => {
      const channel = $('channel').value
      return !loading &&
        run &&
        point &&
        point.time >= 0 &&
        point.time <= 1e12 &&
        channel.length <= 96 &&
        traces.some((t) => t.name === channel)
        ? { run, t: point.time, channel }
        : null
    },
    seek: ({ run: target, t, channel }) => {
      if (
        loading ||
        !run ||
        run !== target ||
        !meta ||
        t < meta.start ||
        t > meta.end ||
        !meta.channels.some((c) => c.name === channel)
      )
        return false
      if (!traces.some((c) => c.name === channel)) {
        if (traces.length === 4) {
          say('Remove a trace to open this link.', true)
          return false
        }
        add(channel)
      }
      $('channel').value = channel
      if (t < start || t > end) {
        start = meta.start
        end = meta.end
      }
      safe(refresh)()
      inspect(t)
      $('workspace').scrollIntoView({ block: 'start' })
      return true
    },
  })
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) {
      group.destroy()
      worker.terminate()
    }
  })
  load(null)
})()
