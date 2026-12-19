'use strict'
;(() => {
  const $ = (id) => document.getElementById(id)
  const el = (parent, tag, label = '') => {
    const node = document.createElement(tag)
    node.textContent = label
    parent.append(node)
    return node
  }
  const notify = (text, bad = false) => {
    $('notice').textContent = text
    $('notice').hidden = !text
    $('notice').toggleAttribute('data-error', bad)
  }
  const task = (fn) => async (e) => {
    const target = e?.currentTarget
    if (target?.disabled) return
    if (target) target.disabled = true
    notify('')
    try {
      await fn(e)
    } catch (err) {
      notify(err.message, true)
    } finally {
      if (target) target.disabled = false
    }
  }
  const action = (parent, label, fn) => {
    const b = el(parent, 'button', label)
    b.onclick = task(fn)
    return b
  }
  const academy = DeviceProfile.scope('swort.academy.v1')
  let current,
    example,
    session,
    raw,
    damaged = false,
    dirty = false,
    install
  const project = () => current || example
  const title = () => project()?.workspace?.name || 'Untitled'
  function file(name, content) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  function check(data) {
    if (data?.version !== 'SWORT-1' || !Array.isArray(data.rows) || !data.rows.length || !data.p)
      throw Error('Choose a FlightTrace SWORT-1 project with a recorded run.')
    return data
  }
  function unchanged() {
    if (raw !== DeviceProfile.storage().getItem(Revisions.key))
      throw Error('The project changed in another tab. Refresh before continuing.')
  }
  function verify() {
    unchanged()
    if (damaged) throw Error('Recover the working copy in Projects before continuing.')
    return check(project())
  }
  // One calculation drives the report and the project screen. Do not estimate
  // the whole load with a base-accessory trace while the review is loading.
  let data = null,
    channel = 'current',
    selected = 0,
    chartFrame
  const fmt = (v, n = 2) => (Number.isFinite(v) ? v.toFixed(n) : 'N/A')
  const findSample = (t) => {
    let a = 0,
      b = data.length - 1
    while (a < b) {
      let mid = (a + b) >> 1
      if (data[mid].t < t) a = mid + 1
      else b = mid
    }
    return a && Math.abs(data[a - 1].t - t) < Math.abs(data[a].t - t) ? a - 1 : a
  }

  // Keep the replay local to the tab. The fragment only carries a random
  // lookup key. The receiver verifies the complete source file before use.
  const focusKey = DeviceProfile.scope('swort.review.focus.')
  const backKey = DeviceProfile.scope('swort.review.return.v1')
  let exampleRaw,
    spans = []
  function clearHandoffs() {
    try {
      for (const key of Object.keys(sessionStorage)) {
        if (key.startsWith(focusKey)) sessionStorage.removeItem(key)
      }
    } catch {}
  }
  const projectDigest = async () => {
    const source = current ? raw : exampleRaw
    if (!source || !crypto.subtle)
      throw Error('A secure browser context is required to reopen this sample.')
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))
    return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')
  }
  const aim = (i) => {
    choose(i)
    $('sampleSeek').focus({ preventScroll: true })
  }
  // Each uninterrupted span of out-of-bounds samples is a single excursion.
  function spanAt(i) {
    let left = 0,
      right = spans.length
    while (left < right) {
      const mid = (left + right) >> 1
      if (spans[mid].end < i) left = mid + 1
      else right = mid
    }
    return left
  }
  function drawPosition() {
    const idx = spanAt(selected),
      r = spans[idx],
      active = r && selected >= r.start
    $('prevFailure').disabled = !idx && (!r || r.start >= selected)
    $('nextFailure').disabled = !r || (active && idx === spans.length - 1)
    $('spanDetail').textContent = active
      ? 'Excursion ' +
        (idx + 1) +
        ' of ' +
        spans.length +
        ' · ' +
        fmt(data[r.start].t) +
        ' to ' +
        fmt(data[r.end].t) +
        ' s'
      : spans.length
        ? spans.length + ' excursion' + (spans.length === 1 ? '' : 's') + ' in this run'
        : 'No excursions in this run'
  }
  $('prevFailure').onclick = () => {
    const i = spanAt(selected)
    const prev = spans[i]?.start < selected ? i : i - 1
    if (spans[prev]) aim(spans[prev].start)
  }
  $('nextFailure').onclick = () => {
    const i = spanAt(selected)
    const next = spans[i]?.start <= selected ? i + 1 : i
    if (spans[next]) aim(spans[next].start)
  }
  $('openSample').onclick = task(async () => {
    const doc = verify()
    const trace = data,
      index = selected,
      field = channel
    if (
      !trace ||
      trace.length !== doc.rows.length ||
      trace.length < 2 ||
      trace.length > 20000 ||
      trace.some(
        (r, i) => !Number.isFinite(r.t) || r.t !== doc.rows[i].t || (i && r.t <= trace[i - 1].t)
      )
    )
      throw Error('Record a run with increasing timestamps before opening this sample.')
    const digest = await projectDigest()
    if (data !== trace || verify() !== doc || $('home').hidden) return
    const token = crypto.randomUUID()
    const focus = {
      when: Date.now(),
      source: current ? 'current' : 'example',
      digest,
      index,
      t: trace[index].t,
      channel: field,
    }
    try {
      clearHandoffs()
      sessionStorage.setItem(backKey, JSON.stringify(focus))
      sessionStorage.setItem(
        focusKey + token,
        JSON.stringify({
          ...focus,
          current: trace.map((r) => r.current),
          bus_v: trace.map((r) => r.bus_v),
        })
      )
    } catch {
      try {
        sessionStorage.removeItem(backKey)
      } catch {}
      throw Error('The tab could not hold the recording. Free some browser storage and retry.')
    }
    location.assign('telemetry.html#focus=' + token)
  })
  async function restoreCursor(trace) {
    try {
      const saved = sessionStorage.getItem(backKey)
      if (!saved || $('home').hidden) return
      sessionStorage.removeItem(backKey)
      const focus = JSON.parse(saved)
      const button = channels.find((b) => b.dataset.channel === focus.channel)
      const at = focus.index
      if (
        !Number.isInteger(at) ||
        !Number.isFinite(focus.t) ||
        !Number.isSafeInteger(focus.when) ||
        Date.now() - focus.when > 3600000 ||
        Date.now() < focus.when ||
        !button ||
        button.disabled ||
        focus.source !== (current ? 'current' : 'example') ||
        trace[at]?.t !== focus.t ||
        focus.digest !== (await projectDigest()) ||
        trace !== data ||
        $('home').hidden
      )
        return
      verify()
      button.click()
      choose(at)
    } catch {}
  }

  function choose(i) {
    if (!data) return
    selected = Math.max(0, Math.min(data.length - 1, i))
    $('sampleSeek').value = selected
    if (!chartFrame)
      chartFrame = requestAnimationFrame(() => {
        chartFrame = null
        chart()
      })
  }
  $('sampleSeek').oninput = (e) => choose(+e.target.value)
  $('firstFailure').onclick = () => {
    choose(data.findIndex((r) => r.warning))
    $('sampleSeek').focus({ preventScroll: true })
  }
  function pointAt(e) {
    if (!data) return
    const rect = $('trace').getBoundingClientRect()
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left - 50) / (rect.width - 66)))
    choose(findSample(data[0].t + x * (data.at(-1).t - data[0].t)))
  }
  $('trace').onpointerdown = pointAt
  $('trace').onpointermove = (e) => {
    if (e.buttons === 1) pointAt(e)
  }
  const channels = [...document.querySelectorAll('[data-channel]')]
  for (const b of channels) {
    b.disabled = true
    b.onclick = () => {
      channel = b.dataset.channel
      for (const c of channels) c.setAttribute('aria-pressed', String(b === c))
      chart()
    }
  }
  function chart() {
    if (!data || $('home').hidden) return
    const c = $('trace'),
      w = c.clientWidth,
      h = c.clientHeight
    if (w <= 80 || h <= 80) return
    const ctx = c.getContext('2d'),
      ratio = Math.min(window.devicePixelRatio || 1, 2)
    if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) {
      c.width = Math.round(w * ratio)
      c.height = Math.round(h * ratio)
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const t0 = data[0].t,
      dt = data.at(-1).t - t0
    const bus = project().workspace?.bus || {}
    const [label, unit, limit] = {
      current: ['Current', 'A', bus.limit],
      bus_v: ['Voltage', 'V', bus.threshold],
      h: ['Altitude', 'm'],
    }[channel]
    const x = (t) => 50 + ((w - 66) * (t - t0)) / (dt || 1)
    let min = Infinity,
      max = -Infinity
    for (const r of data)
      if (Number.isFinite(r[channel])) {
        min = Math.min(min, r[channel])
        max = Math.max(max, r[channel])
      }
    $('traceLabel').textContent = label + ' · ' + unit
    $('run').textContent = data.length + ' samples · ' + fmt(dt, 1) + ' s'
    drawPosition()
    const sample = data[selected],
      value = sample[channel]
    const readout =
      fmt(sample.t, 2) +
      ' s  /  ' +
      (Number.isFinite(value) ? fmt(value, unit === 'm' ? 1 : 3) + ' ' + unit : 'N/A')
    const flags = []
    if (!sample.online) flags.push('Bus offline')
    else {
      if (sample.current > bus.limit) flags.push('High current')
      if (sample.bus_v < bus.threshold) flags.push('Low voltage')
    }
    $('sampleReadout').textContent =
      readout + (sample.warning ? ' · ' + (flags.join(' / ') || 'Bus limit') : '')
    $('sampleReadout').toggleAttribute('data-warning', sample.warning)
    $('sampleSeek').setAttribute('aria-valuetext', $('sampleReadout').textContent)
    if (!Number.isFinite(min)) {
      c.setAttribute('aria-label', 'No energized samples')
      ctx.fillStyle = '#ecb875'
      ctx.fillText('No energized samples', 20, 33)
      return
    }
    const lo0 = Number.isFinite(limit) ? Math.min(min, limit) : min,
      hi0 = Number.isFinite(limit) ? Math.max(max, limit) : max
    const pad = Math.max(unit === 'm' ? 0.5 : 0.015, (hi0 - lo0) * 0.14),
      lo = lo0 - pad,
      hi = hi0 + pad
    const y = (v) => 14 + ((h - 39) * (hi - v)) / (hi - lo)
    const line = (x1, y1, x2, y2, color, width = 1) => {
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.lineWidth = width
      ctx.strokeStyle = color
      ctx.stroke()
    }
    ctx.font = '11px Mono,monospace'
    ctx.fillStyle = '#b6bab5'
    ctx.textAlign = 'right'
    const ny = h > 163 ? 4 : 3
    for (let i = 0; i <= ny; i++) {
      const n = lo + ((hi - lo) * i) / ny,
        d = y(n)
      line(50, d, w - 16, d, '#343b3a')
      ctx.fillText(fmt(n, unit === 'm' ? 0 : Math.abs(n) >= 100 ? 1 : 2), 42, d + 4, 42)
    }
    const nx = w > 355 ? 5 : 3
    for (let i = 0; i <= nx; i++) {
      const t = t0 + (dt * i) / nx,
        px = x(t)
      line(px, 14, px, h - 25, '#2c3231')
      ctx.textAlign = i === nx ? 'right' : i ? 'center' : 'left'
      ctx.fillText(fmt(t, dt < 10 ? 2 : 1) + 's', px, h - 5)
    }
    const showWarning = channel !== 'h'
    if (showWarning) {
      let i = 0
      while (i < data.length) {
        if (!data[i].warning) {
          i++
          continue
        }
        let start = x(data[i].t)
        while (i < data.length && data[i].warning) i++
        const width = Math.max(1, x(data[Math.min(data.length - 1, i)].t) - start)
        ctx.fillStyle = '#edb45a14'
        ctx.fillRect(start, 14, width, h - 39)
        ctx.fillStyle = '#eab66d'
        ctx.fillRect(start, 12, width, 2)
      }
    }
    ctx.beginPath()
    let continuous = false
    for (const r of data) {
      const v = r[channel]
      if (!Number.isFinite(v)) {
        continuous = false
        continue
      }
      if (continuous) ctx.lineTo(x(r.t), y(v))
      else ctx.moveTo(x(r.t), y(v))
      continuous = true
    }
    ctx.lineJoin = 'round'
    ctx.lineWidth = 1.85
    ctx.strokeStyle = '#abe0c5'
    ctx.stroke()
    if (Number.isFinite(limit)) {
      ctx.setLineDash([5, 5])
      line(50, y(limit), w - 16, y(limit), '#edb45a')
      ctx.setLineDash([])
      ctx.textAlign = 'right'
      const text = fmt(limit) + ' ' + unit + ' limit'
      ctx.fillStyle = '#111616'
      ctx.fillRect(
        w - 21 - ctx.measureText(text).width,
        y(limit) - 16,
        ctx.measureText(text).width + 6,
        14
      )
      ctx.fillStyle = '#f6cc8d'
      ctx.fillText(text, w - 19, y(limit) - 5)
    }
    const sx = x(sample.t)
    line(sx, 11, sx, h - 25, '#eee9')
    if (Number.isFinite(value)) {
      ctx.beginPath()
      ctx.arc(sx, y(value), 4, 0, 2 * Math.PI)
      ctx.fillStyle = sample.warning && showWarning ? '#f6bf79' : '#dbfff0'
      ctx.fill()
      ctx.strokeStyle = '#121719'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    c.setAttribute(
      'aria-label',
      label +
        ' in ' +
        unit +
        ' from ' +
        fmt(min, 3) +
        ' to ' +
        fmt(max, 3) +
        ' over ' +
        fmt(dt, 1) +
        ' seconds.' +
        (Number.isFinite(limit) ? ' Limit ' + limit + ' ' + unit + '.' : '')
    )
  }
  function updateDecision(report) {
    const m = report?.metrics
    const findings = report?.findings || []
    const first = findings.find((f) => f.level === 'Blocker' || f.level === 'Review')
    const blocks = findings.filter((f) => f.level === 'Blocker').length
    const missing = findings.filter((f) => f.level === 'Missing').length
    $('reviewCount').textContent = report
      ? blocks
        ? blocks + ' blocker' + (blocks === 1 ? '' : 's')
        : missing
          ? missing + ' missing'
          : 'No blockers'
      : 'Unavailable'
    $('reviewCount').toggleAttribute('data-warning', !!(blocks || missing))
    $('decisionTitle').textContent =
      first?.title || (report ? 'Review evidence gaps' : 'Could not review this design')
    $('decisionNext').textContent = first
      ? first.area + ' · ' + first.next
      : report
        ? 'Check the assumptions and missing evidence before making a design decision.'
        : 'Open the review to see the error and retry.'
    const proof = findings.find((f) => f.id === 'validation')
    $('channelStatus').textContent = proof
      ? proof.title + '. ' + proof.evidence
      : 'Resolve the project checks before attaching measurements.'
    const eligible = report?.evidence && m?.trace?.length > 1 && !m.offline && !m.cut_w
    $('evidenceRoute').hidden = !eligible
    $('evidenceFallback').hidden = !!eligible
    $('evidenceError').hidden = true
    $('evidenceRoute').onclick = () => {
      try {
        verify()
        ProjectReview.validate(report)
      } catch (err) {
        $('evidenceError').hidden = false
        $('evidenceError').textContent = err.message
        $('evidenceFallback').hidden = false
        $('evidenceRoute').hidden = true
      }
    }
    spans = []
    $('spanDetail').textContent = ''
    $('openSample').disabled = true
    $('excursions').hidden = true
    if (!m?.trace?.length) {
      for (const b of channels) b.disabled = true
      $('sampleSeek').disabled = true
      $('sampleReadout').textContent = 'No replay'
      $('stressBlock').hidden = $('firstFailure').hidden = true
      $('trace').width = $('trace').width
      data = null
      $('chartScope').textContent =
        'The saved design could not be evaluated. Review the input warnings.'
      $('traceLabel').textContent = 'No data'
      $('run').textContent = ''
      for (const k of ['peakCurrent', 'lowVoltage', 'badFrames']) $(k).textContent = 'N/A'
      return
    }
    data = m.trace.map((r, i) => ({
      ...r,
      h: project().rows[i]?.h,
      current: r.online ? r.current : null,
      bus_v: r.online ? r.bus_v : null,
    }))
    for (let i = 0; i < data.length; i++) {
      if (!data[i].warning) continue
      if (i && data[i - 1].warning) spans.at(-1).end = i
      else spans.push({ start: i, end: i })
    }
    $('excursions').hidden = !spans.length
    $('openSample').disabled = data.length < 2
    $('peakCurrent').textContent = fmt(m.peakA, 3) + ' A'
    $('lowVoltage').textContent = fmt(m.minV, 3) + ' V'
    $('badFrames').textContent = m.exceptions + ' / ' + m.samples
    $('badFrames').toggleAttribute('data-warning', m.exceptions > 0)
    $('chartScope').textContent =
      'Simulated accessory bus · ' +
      fmt(m.boards_w) +
      ' W board load · ' +
      fmt(m.branch_loss_w) +
      ' W wiring loss' +
      (m.cut_w ? ' · ' + fmt(m.cut_w) + ' W disconnected' : '') +
      '. Excludes propulsion.' +
      (m.exceptions ? ' Amber marks electrical limit excursions.' : '')
    for (const b of channels)
      b.disabled = b.dataset.channel === 'h' && !data.some((r) => Number.isFinite(r.h))
    $('sampleSeek').max = data.length - 1
    $('sampleSeek').disabled = false
    $('firstFailure').hidden = !m.exceptions
    const stress = m.stress
    $('stressBlock').hidden = !stress
    if (stress) {
      $('stressTitle').textContent = 'What if I add ' + stress.addedW + ' W?'
      $('stressFinding').textContent =
        stress.exceptions +
        ' of ' +
        m.samples +
        ' samples outside limits.' +
        (stress.firstS != null ? ' First at ' + fmt(stress.firstS, 1) + ' s.' : '') +
        (stress.headroomW == null
          ? ''
          : (stress.bounded ? ' Added load tested within limits up to ' : ' At least ') +
            (Math.floor(stress.headroomW * 100) / 100).toFixed(2) +
            ' W' +
            (stress.bounded ? '.' : ' tested within limits.'))
    }
    selected = Math.max(
      0,
      data.findIndex((r) => r.warning)
    )
    $('sampleSeek').value = selected
    chart()
    restoreCursor(data)
  }
  function courses() {
    let solved = 0
    try {
      solved = Object.values(
        JSON.parse(DeviceProfile.storage().getItem(academy))?.solved || {}
      ).filter(Boolean).length
    } catch {}
    $('courseName').textContent =
      solved === 18
        ? 'Review completed lessons'
        : solved
          ? 'Continue learning'
          : 'Start with the fundamentals'
    $('courseStats').textContent = solved + ' / 18 exercises · 6 courses'
    $('progress').value = solved
    $('learnLabel').textContent =
      solved === 18 ? 'Review courses' : solved ? 'Continue learning' : 'Courses'
    $('startLearn').classList.toggle('hasProgress', solved > 0)
    $('startLearn').textContent = solved
      ? solved + ' / 18 exercises completed'
      : '6 courses · 18 exercises'
  }
  // Use actual flight heights only. The small profile is a preview, never
  // the example electrical result or an interpolation over a missing channel.
  function savedProfile(rows) {
    const panel = $('savedProfile')
    panel.hidden = true
    const first = rows[0]?.t
    const duration = rows.at(-1)?.t - first
    if (!(duration > 0) || !Number.isFinite(duration) || !Number.isFinite(first)) return
    let low = Infinity,
      high = -Infinity,
      prev = first
    for (const { t, h } of rows) {
      if (!Number.isFinite(t) || !Number.isFinite(h) || t < prev) return
      prev = t
      low = Math.min(low, h)
      high = Math.max(high, h)
    }
    if (!Number.isFinite(high - low)) return
    const canvas = $('recordedHeight')
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    canvas.width = 800
    canvas.height = 120
    ctx.lineWidth = 3
    ctx.strokeStyle = '#92d8bc'
    ctx.beginPath()
    for (const { t, h } of rows) {
      ctx.lineTo(
        2 + 796 * ((t - first) / duration),
        high === low ? 60 : 109 - 98 * ((h - low) / (high - low))
      )
    }
    ctx.stroke()
    const span = (high === low ? fmt(low, 1) : fmt(low, 1) + ' to ' + fmt(high, 1)) + ' m'
    $('heightRange').textContent = 'Altitude · ' + span
    panel.hidden = false
  }
  function overview() {
    const p = project(),
      ws = p?.workspace
    if (current) {
      $('startDetail').textContent = title()
      $('launchData').href = 'telemetry.html#current'
      document.querySelector('.hubNav a[href^="telemetry.html"]').href = 'telemetry.html#current'
      $('launchData').querySelector('small').textContent = 'Inspect your saved run'
      $('welcome').textContent = 'Continue working on ' + title() + '.'
      // Never attach the demonstration trace to the user's own design.
      $('runPreview').hidden = true
      savedProfile(p.rows)
      const results = $('startResult')
      results.replaceChildren()
      el(results, 'strong', 'Inspect recorded run')
      const duration = p.rows.at(-1)?.t - p.rows[0]?.t
      el(
        results,
        'small',
        p.rows.length +
          ' samples' +
          (Number.isFinite(duration) && duration >= 0 ? ' · ' + fmt(duration, 1) + ' s' : '')
      )
    }
    $('reviewTitle').textContent =
      title() + (current ? ' · Saved working copy' : ' · Example project')
    $('name').textContent = title()
    $('working').textContent = title() + (current ? '' : ' · Example')
    $('where').textContent = current
      ? DeviceProfile.cloud
        ? 'Private · this tab'
        : 'Local · this browser'
      : 'Example project'
    $('subtitle').textContent = current
      ? [
          ws?.design?.parts?.length + ' CAD parts',
          ws?.multilayer?.parts?.length + ' PCB parts',
          p.pin ? 'Reference run' : '',
          ws?.processInputs ? 'Mixer attached' : '',
        ]
          .filter((t) => t && !t.startsWith('undefined'))
          .join('  /  ') || 'Saved on this device'
      : 'Inspect a simulated voltage margin study and change the electrical loads.'
    $('resume').href = current ? 'index.html' : 'index.html#electrical'
    $('resume').textContent = current ? 'Resume project' : 'Edit power system'
    $('workingSummary').textContent = [
      p.rows.length.toLocaleString() + ' samples',
      DeviceProfile.cloud ? 'This signed-in tab' : 'This browser',
    ].join(' · ')
    if (current) {
      const sections = {
        cad: 'CAD assembly',
        drawing: 'Drawing',
        electrical: 'Power system',
        bench: 'Circuit bench',
        code: 'Worksheet',
        flight: 'Flight',
        layout: 'PCB layout',
        circuit: 'Schematic',
        wiring: 'Wiring',
        firmware: 'Firmware',
        pcb: 'PCB',
        world: 'World',
      }
      let hash = ''
      try {
        hash = sessionStorage.getItem(DeviceProfile.scope('swort.studio.last-view.v1')) || ''
      } catch {}
      const known = hash.startsWith('#') && Object.hasOwn(sections, hash.slice(1))
      for (const a of [
        $('launchStudio'),
        $('resume'),
        document.querySelector('header > .action'),
      ]) {
        a.href = known ? 'index.html' + hash : 'index.html'
      }
      $('launchStudio').querySelector('span').textContent = known
        ? 'Resume ' + sections[hash.slice(1)]
        : 'Resume project'
      if (known) $('resume').textContent = 'Resume ' + sections[hash.slice(1)]
    }
    $('board').textContent = ws?.multilayer
      ? title() +
        ' · ' +
        ws.multilayer.parts.length +
        ' placed components. Check all layers in the editor.'
      : 'No saved multilayer board in this copy. Start in the PCB editor.'
    if (current) globalThis.FlightExhibit?.showSaved(p)
    chart()
    courses()
    if (!dirty) fillMixer(ws?.processInputs || ProcessLab.defaults)
  }
  function row(parent, name, detail) {
    const item = el(parent, 'div')
    item.className = 'row'
    const info = el(item, 'div')
    el(info, 'strong', name)
    el(info, 'span', detail)
    return item
  }
  const stamp = (t, bytes) =>
    new Date(t).toLocaleString() + (bytes ? ' · ' + (bytes / 1024).toFixed(1) + ' KiB' : '')
  async function open(id) {
    unchanged()
    if (await Revisions.stage(id, { expected: raw, damaged })) location.assign('index.html')
  }
  $('downloadOriginal').onclick = task(() => {
    unchanged()
    if (damaged) file('FlightTrace-unreadable-original.txt', raw)
  })
  const revisionMetrics = [
    ['Flight samples', (p) => p.rows.length],
    ['CAD parts', (p) => p.workspace?.design?.parts?.length],
    ['Board components', (p) => p.workspace?.multilayer?.parts?.length],
    ['Mass (kg)', (p) => p.p.mass],
    ['Wing span (m)', (p) => p.p.span],
    ['Source (V)', (p) => p.workspace?.bus?.volts],
    ['Current limit (A)', (p) => p.workspace?.bus?.limit],
    ['Voltage floor (V)', (p) => p.workspace?.bus?.threshold],
  ]
  function compareRevision(item, button, entry) {
    const open = item.querySelector('.versionDiff')
    if (open) {
      open.remove()
      button.setAttribute('aria-expanded', 'false')
      return
    }
    const before = check(JSON.parse(entry.json)),
      now = verify()
    const section = el(item, 'div')
    section.className = 'versionDiff'
    const table = el(section, 'table')
    el(table, 'caption', 'Selected parameters · ' + entry.name)
    const head = el(el(table, 'thead'), 'tr')
    for (const label of ['Parameter', 'Saved', 'Working']) el(head, 'th', label).scope = 'col'
    const body = el(table, 'tbody')
    for (const [label, read] of revisionMetrics) {
      const pair = [before, now].map(read)
      if (!pair.some(Number.isFinite)) continue
      const row = el(body, 'tr')
      el(row, 'th', label).scope = 'row'
      const display = pair.map((n) => (Number.isFinite(n) ? String(n) : 'Unavailable'))
      el(row, 'td', display[0])
      const right = el(row, 'td', display[1])
      if (display[0] !== display[1]) {
        right.setAttribute('data-changed', '')
        right.title = 'Different from saved revision'
      }
    }
    el(
      section,
      'p',
      'This compares the listed values only. Parts, routing and code may differ even when the counts match.'
    )
    button.setAttribute('aria-expanded', 'true')
  }
  function filterRevisions() {
    const rows = [...$('versions').children]
    const q = $('versionSearch').value.toLowerCase().trim()
    let shown = 0
    for (const item of rows) {
      item.hidden = !item.firstElementChild.textContent.toLowerCase().includes(q)
      if (!item.hidden) shown++
    }
    $('versionSearch').hidden = !rows.length
    $('versionCount').textContent = q ? shown + ' of ' + rows.length : String(rows.length)
    $('versionEmpty').hidden = shown > 0
    $('versionEmpty').textContent = rows.length
      ? 'No matching revisions. Try part of the name or date.'
      : 'Save a revision above to compare changes or return to this point.'
  }
  $('versionSearch').oninput = filterRevisions
  $('label').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      $('save').click()
    }
  }
  async function history() {
    const entries = await Revisions.store('readonly', (s) => s.getAll())
    const list = $('versions')
    list.replaceChildren()
    for (const entry of entries.reverse()) {
      const item = row(list, entry.name, stamp(entry.time, new Blob([entry.json]).size))
      if (!entry.damaged) {
        action(item, 'Restore', () => open(entry.id))
        if (!damaged) {
          const compare = action(item, 'Compare', () => compareRevision(item, compare, entry))
          compare.setAttribute('aria-expanded', 'false')
        }
      }
      action(item, entry.damaged ? 'Download original' : 'Download', () => {
        DeviceProfile.storage()
        if (entry.damaged) file('unreadable-' + entry.id + '.txt', entry.json)
        else
          file(
            'revision-' + entry.id + '.json',
            JSON.stringify(DeviceProfile.portable(JSON.parse(entry.json)))
          )
      })
      action(item, 'Remove', async () => {
        if (confirm('Delete this local revision?')) {
          await Revisions.store('readwrite', (s) => s.delete(entry.id))
          await history()
        }
      })
    }
    filterRevisions()
  }
  $('save').onclick = task(async () => {
    await Revisions.add($('label').value.trim() || title(), JSON.stringify(verify()))
    $('label').value = ''
    $('versionSearch').value = ''
    await history()
    notify(
      DeviceProfile.cloud
        ? 'Revision saved in this tab until sign-out.'
        : 'Revision saved on this device.'
    )
  })
  $('lockFile').onclick = () =>
    passwordForm(
      $('passwordArea'),
      true,
      async (password) => {
        const source = verify()
        const sealed = await Revisions.lockedFile(password, source)
        if (source !== verify()) throw Error('Project changed. Export again.')
        file('FlightTrace.ftlock', sealed)
      },
      true
    )
  $('unlockFile').onclick = () => $('lockedInput').click()
  $('lockedInput').onchange = task(async () => {
    const f = $('lockedInput').files[0]
    $('lockedInput').value = ''
    if (!f) return
    if (f.size > 17e6) throw Error('Choose a backup under 17 MB.')
    passwordForm(
      $('passwordArea'),
      false,
      async (password) => {
        const p = check(await Revisions.unlockFile(password, await f.text()))
        unchanged()
        if (DeviceProfile.cloud) {
          if (
            confirm('Open the decrypted project in this signed-in tab? Cloud upload is separate.')
          )
            await restorePrivate(p)
        } else if (
          confirm(
            'Save the decrypted project and revision in this browser? The working copy will be readable on this device.'
          )
        ) {
          await open(await Revisions.add('Unlocked backup', JSON.stringify(p)))
        }
      },
      true
    )
  })
  $('export').onclick = task(() => file('FlightTrace-project.json', JSON.stringify(verify())))
  $('import').onclick = () => $('file').click()
  $('file').onchange = task(async () => {
    const f = $('file').files[0]
    $('file').value = ''
    if (!f) return
    if (f.size > 12e6) throw Error('Choose a project under 12 MB.')
    const p = DeviceProfile.portable(check(JSON.parse(await f.text())))
    if (DeviceProfile.cloud) {
      const msg = [
        'Open ' + (p.workspace?.name || f.name) + ' in this signed-in tab?',
        p.rows.length +
          ' flight samples, ' +
          (p.workspace?.design?.parts?.length || 0) +
          ' CAD parts and ' +
          (p.workspace?.multilayer?.parts?.length || 0) +
          ' PCB parts.',
        'May include source code and circuit data. Local copies are unchanged. Upload is separate.',
      ].join('\n')
      if (confirm(msg)) await restorePrivate(p)
    } else
      await open(
        await Revisions.add('Imported · ' + (p.workspace?.name || f.name), JSON.stringify(p))
      )
  })
  function reviewResult() {
    if (rendered.report) return Promise.resolve(rendered.report)
    return (rendered.inFlight ||= new Promise((resolve) => {
      const finish = (report) => {
        clearTimeout(timer)
        rendered.resolve = null
        rendered.inFlight = null
        resolve(report)
      }
      const timer = setTimeout(() => finish(null), 27000)
      rendered.resolve = finish
      checkProject()
    }))
  }
  $('ask').onsubmit = (e) => {
    e.preventDefault()
    task(async () => {
      const dest = $('advice')
      dest.hidden = false
      dest.textContent = 'Checking project…'
      await loadProject()
      const result = await EngineeringGuide.plan(
        $('request').value,
        project(),
        $('localAI').checked
      )
      if (
        project() &&
        ['hub.html#review', 'index.html?coach=best#electrical'].includes(result.url)
      ) {
        const report = await reviewResult()
        if (result.url === 'hub.html#review') {
          const issue = report?.findings.find((f) => f.level !== 'Result')
          if (issue) {
            result.title = issue.level + ' · ' + issue.area + ' · ' + issue.title
            result.reason = issue.evidence + ' ' + issue.next + ' Simulation review only.'
            result.source = 'Project checks'
          }
        } else {
          const m = report?.metrics
          result.title = 'Accessory bus · saved design'
          result.reason = m
            ? m.exceptions +
              ' outside limits out of ' +
              m.samples +
              ' samples. Peak ' +
              fmt(m.peakA, 4) +
              ' A, minimum ' +
              fmt(m.minV, 3) +
              ' V. Includes ' +
              fmt(m.boards_w) +
              ' W of board load and ' +
              fmt(m.branch_loss_w) +
              ' W of branch loss. ' +
              m.offline +
              ' samples offline. Propulsion excluded.'
            : 'No valid power replay. Open Engineering checks to see which inputs are missing.'
          result.source = m ? 'Project checks' : 'No estimate'
          if (!m) result.url = 'hub.html#review'
        }
      }
      dest.replaceChildren()
      el(dest, 'strong', result.title)
      el(dest, 'p', result.reason)
      const link = el(
        dest,
        'a',
        result.url === 'hub.html#review' ? 'See all findings' : 'Open tool'
      )
      const url = new URL(result.url, location.href)
      if (
        url.origin !== location.origin ||
        !/^(index|validate|hub|learn|deck|analyzer)\.html$/.test(url.pathname.split('/').at(-1))
      )
        throw Error('Choose a built-in study.')
      link.href = url.href
      if (result.url === 'validate.html' && !$('evidenceRoute').hidden) {
        link.textContent = 'Compare this electrical replay'
        link.onclick = (e) => {
          e.preventDefault()
          $('evidenceRoute').click()
          if (!$('evidenceError').hidden) $('evidenceError').scrollIntoView({ block: 'center' })
        }
      }
      el(dest, 'small', ' · ' + result.source)
    })({ currentTarget: $('ask').querySelector('.primary') })
  }
  for (const b of $('examples').children)
    b.onclick = () => {
      $('request').value = b.textContent
      $('ask').requestSubmit()
    }
  const fields = []
  for (const [i, label] of [
    'A · flow (kg/s)',
    'A · inlet (°C)',
    'A · cp (kJ/kg·K)',
    'A · solute (wt %)',
    'B · flow (kg/s)',
    'B · inlet (°C)',
    'B · cp (kJ/kg·K)',
    'B · solute (wt %)',
    'Heat input (kW)',
    'Outlet target (°C)',
  ].entries()) {
    const holder = el(document.querySelector('.feeds'), 'label', label)
    const input = el(holder, 'input')
    input.type = 'number'
    input.step = 'any'
    input.required = true
    input.id = 'feed' + i
    fields.push(input)
  }
  const values = () => fields.map((f) => f.valueAsNumber)
  function mix() {
    $('balance').replaceChildren()
    try {
      const r = ProcessLab.solve(values())
      const list = el($('balance'), 'dl')
      for (const [label, v, u] of [
        ['Outlet flow', r.rate, 'kg/s'],
        ['Solute mass flow', r.solute, 'kg/s'],
        ['Solute fraction', r.concentration, 'wt %'],
        ['Outlet temperature', r.temperature, '°C'],
        ['Total heat for target', r.requiredKW, 'kW'],
        ['Additional heat needed', r.additionalKW, 'kW'],
        ['Energy residual', r.residualW, 'W'],
      ]) {
        el(list, 'dt', label)
        el(list, 'dd', v.toFixed(3) + ' ' + u)
      }
      $('attach').disabled = $('download').disabled = false
    } catch (err) {
      $('balance').textContent = err.message
      $('attach').disabled = $('download').disabled = true
    }
  }
  function fillMixer(inputs) {
    fields.forEach((f, i) => (f.value = inputs[i]))
    mix()
  }
  $('presetFeed').onchange = () => {
    const key = $('presetFeed').value
    if (key)
      fillMixer(key === 'water' ? [0.4, 15, 4.18, 0, 0.1, 65, 4.18, 0, 0, 30] : ProcessLab.defaults)
    $('mixNote').textContent =
      key === 'water'
        ? 'Liquid water at constant heat capacity of 4.18 kJ/kg·K. No phase change.'
        : key === 'solution'
          ? 'Example solution with assumed properties. No reactions or phase change.'
          : 'Enter measured properties for both inlet streams.'
    dirty = true
  }
  $('mixer').oninput = (e) => {
    if (e.target !== $('presetFeed')) {
      $('presetFeed').value = ''
      $('mixNote').textContent = 'Custom inputs. Check heat capacity at operating conditions.'
    }
    dirty = true
    mix()
  }
  $('mixer').onsubmit = (e) => e.preventDefault()
  $('download').onclick = task(() =>
    file(
      'mixer.json',
      JSON.stringify(
        {
          model: 'adiabatic walls with external duty, fixed cp, nonreacting',
          inputs: fields.map((f) => [f.parentElement.textContent, f.valueAsNumber]),
          results: ProcessLab.solve(values()),
        },
        null,
        2
      )
    )
  )
  $('attach').onclick = task(async () => {
    const p = structuredClone(verify())
    ProcessLab.solve(values())
    p.workspace.processInputs = values()
    await Revisions.add('Mixer · ' + title(), JSON.stringify(p))
    dirty = false
    location.hash = 'projects'
    notify('Saved a new revision. Choose Restore to make it your working copy.')
  })
  async function api(path, body, method = body ? 'POST' : 'GET') {
    const response = await fetch('/api/' + path, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        'X-CSRF-Token': session.csrf,
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const result = await response.json()
    if ([401, 403].includes(response.status)) await DeviceProfile.refresh()
    if (DeviceProfile.locked) throw Error('Sign in again to continue.')
    if (!response.ok) throw Error(result.error || 'Could not complete this request.')
    return result
  }
  async function restorePrivate(data) {
    unchanged()
    check(data)
    if (damaged) {
      const portable = DeviceProfile.portable(data)
      return open(
        await Revisions.add(
          'Recovery · ' + (portable.workspace?.name || 'project'),
          JSON.stringify(portable)
        )
      )
    }
    await Revisions.restorePrivate(data)
    location.assign('index.html')
  }
  function passwordForm(item, create, action, portable = false) {
    item.querySelector('form')?.remove()
    const form = el(item, 'form')
    form.className = 'buttons'
    el(
      form,
      'p',
      portable
        ? create
          ? 'Use a unique passphrase of 12 to 256 characters. Recovery is unavailable. Anyone with this file and passphrase can open it.'
          : 'Unlock locally. Opening the project requires a separate confirmation.'
        : create
          ? 'Trusted device only. This encrypted copy stays after sign-out. Use a unique passphrase of 12 to 256 characters. A lost passphrase cannot be recovered.'
          : 'Enter your backup passphrase to open this copy in the current tab.'
    )
    const field = (label) => {
      const input = el(form, 'input')
      input.type = 'password'
      input.minLength = 12
      input.maxLength = 256
      input.placeholder = label
      input.setAttribute('aria-label', label)
      input.autocomplete = create ? 'new-password' : 'current-password'
      input.required = true
      return input
    }
    const password = field('Backup passphrase')
    const repeat = create && field('Repeat passphrase')
    const apply = el(
      form,
      'button',
      create ? (portable ? 'Encrypt and download' : 'Encrypt and keep') : 'Unlock'
    )
    const cancel = el(form, 'button', 'Cancel')
    cancel.type = 'button'
    cancel.onclick = () => form.remove()
    form.onsubmit = async (event) => {
      event.preventDefault()
      if (apply.disabled) return
      if (repeat && password.value !== repeat.value) return notify('Passphrases must match.', true)
      apply.disabled = cancel.disabled = true
      const secret = password.value
      form.reset()
      try {
        await action(secret)
        form.remove()
      } catch (err) {
        notify(err.message, true)
      } finally {
        apply.disabled = cancel.disabled = false
      }
    }
    password.focus()
  }
  async function account(initial = false) {
    session = await (initial ? DeviceProfile.ready : DeviceProfile.refresh())
    if (DeviceProfile.locked) return
    const user = session?.user
    $('remote').replaceChildren()
    const local = DeviceProfile.current
    const name = user ? '@' + user.login : local?.name
    $('account').textContent = name || 'Sign in'
    $('account').toggleAttribute('data-signed', !!name)
    $('launchFlag').textContent = [
      name,
      damaged ? 'Recovery available' : current ? 'Working copy' : 'Example project',
    ]
      .filter(Boolean)
      .join(' · ')
    $('profileBtn').textContent = local ? 'Device profile' : 'Sign in'
    $('profileBtn').hidden = !!user && !local
    $('cloudSign').hidden = !!user || !session?.configured
    accountReady = true
    panels()
    $('login').hidden = $('githubSign').hidden = !!user || !session?.github
    $('cloudKeys').hidden = !!user || !session?.passkeys || !globalThis.FlightPasskeys?.available()
    $('providerInfo').textContent =
      session?.passkeys && $('cloudKeys').hidden && !user
        ? 'Passkeys need a supported browser and a secure connection.'
        : session?.passkeys && session?.github
          ? 'Passkeys and GitHub create separate accounts.'
          : ''
    if (access.open) renderAccess(access.dataset.view)
    for (const id of ['logout', 'upload', 'sync']) $(id).hidden = !user
    if (damaged) $('upload').hidden = true
    $('status').textContent = !session?.configured
      ? (local ? 'Local profile · ' + local.name + '. ' : 'Guest workspace. ') +
        'Projects stay in this browser. Cloud sync is unavailable on this site.'
      : !user
        ? 'Sign in to save projects online and sync learning progress.'
        : 'Signed in as ' +
          user.login +
          ' · ' +
          (user.plan === 'team' ? 'Business' : user.plan) +
          ' · ' +
          session.limits.projects +
          ' project limit'
    if (!user) return
    if ($('historyPolicy'))
      $('historyPolicy').textContent =
        'Working copies, course progress and tab revisions clear on sign-out. Upload or export to keep them. To move a local project here, export it while signed out and use Import JSON for a preview.'
    const { projects } = await api('projects')
    for (const pr of projects) {
      const item = row($('remote'), pr.name, 'Revision ' + pr.revision + ' · ' + stamp(pr.updated))
      const path = 'projects/' + encodeURIComponent(pr.id)
      const slot = await Revisions.vaultSlot(pr.id)
      let kept = false
      try {
        kept = !!localStorage.getItem(slot)
      } catch {}
      if (kept) {
        action(item, 'Unlock copy', () =>
          passwordForm(item, false, async (password) => {
            await restorePrivate(await Revisions.unseal(pr.id, password))
          })
        )
        action(item, 'Forget copy', async () => {
          if (!confirm('Remove the encrypted copy on this device?')) return
          localStorage.removeItem(slot)
          await account()
        })
      }
      action(item, 'History', async () => {
        const old = item.querySelector('div.history')
        if (old) {
          old.remove()
          return
        }
        const panel = el(item, 'div')
        panel.className = 'history'
        const owner = session.user.id
        async function appendPage(before, more) {
          const suffix = before ? '?before=' + encodeURIComponent(before) : ''
          const { revisions, nextBefore } = await api(path + '/revisions' + suffix)
          if (!panel.isConnected || owner !== session?.user?.id) return
          more?.remove()
          for (const r of revisions) {
            const rev = row(panel, 'r' + r.revision + ' · ' + r.name, stamp(r.updated, r.bytes))
            const load = async () => check((await api(path + '/revisions/' + r.revision)).project)
            action(rev, 'Open in tab', async () => restorePrivate(await load()))
            action(rev, kept ? 'Replace encrypted copy' : 'Keep encrypted copy', () =>
              passwordForm(rev, true, async (password) => {
                if (
                  localStorage.getItem(slot) &&
                  !confirm('Replace this project’s encrypted copy?')
                )
                  return
                await Revisions.seal(pr.id, password, await load())
                await account()
                notify('Encrypted copy saved. Sign in and use Unlock copy to reopen it.')
              })
            )
          }
          if (nextBefore) {
            const button = el(panel, 'button', 'Older revisions')
            button.onclick = task(async () => {
              button.disabled = true
              try {
                await appendPage(nextBefore, button)
              } finally {
                button.disabled = false
              }
            })
          }
        }
        try {
          await appendPage()
        } catch (error) {
          panel.remove()
          throw error
        }
      })
      action(item, 'Add revision', async () => {
        await upload(pr.id, pr.revision, pr.name)
      })
      action(item, 'Delete', async () => {
        if (kept)
          throw Error(
            'Export or forget the encrypted copy on this device before deleting the cloud project.'
          )
        if (confirm('Delete ' + pr.name + ' and all of its cloud revisions permanently?')) {
          await api(path, { base: pr.revision }, 'DELETE')
          await account()
        }
      })
    }
  }
  async function upload(id, base, name) {
    const p = verify()
    if (
      !confirm(
        (base
          ? 'Append this revision to ' + name + '?'
          : 'Upload ' + title() + ' as a new cloud project?') +
          '\nThis includes source code, circuits and flight records. Authorized service operators can read cloud projects. Keep restricted information offline.'
      )
    )
      return
    if (new Blob([JSON.stringify(p)]).size > session.limits.maxBytes)
      throw Error('This project exceeds the upload limit. Keep a local revision.')
    await api('projects/' + encodeURIComponent(id) + '/revisions', {
      name: title(),
      base,
      project: p,
    })
    await account()
    notify('Saved your cloud revision.')
  }
  $('upload').onclick = task(() => upload(crypto.randomUUID(), 0))
  $('logout').onclick = task(async () => {
    if (
      !confirm(
        'Sign out on this browser? Unsynced work and course progress in all signed-in tabs will be cleared. Exports, local projects and encrypted copies stay on this device.'
      )
    )
      return
    await api('logout', {})
    DeviceProfile.logout()
  })
  $('sync').onclick = task(async () => {
    const local = DeviceProfile.storage().getItem(academy)
    const { progress } = await api('progress', {
      progress: JSON.parse(local) || { solved: {}, misses: {} },
    })
    if (DeviceProfile.storage().getItem(academy) !== local)
      throw Error('Progress changed while syncing. Please sync again.')
    DeviceProfile.storage().setItem(academy, JSON.stringify(progress))
    courses()
    notify('Course progress merged with this account.')
  })
  let accountReady = false,
    rendered = {},
    creating = false
  function checkProject() {
    if (rendered.review === project()) return
    rendered.review = project()
    ProjectReview.render($('reviewBoard'), project(), (data) => {
      if (!data) rendered.review = null
      rendered.report = data
      rendered.resolve?.(data)
      updateDecision(data)
    })
  }
  const pilotForm = $('pilotForm')
  const pilotTriggers = [...document.querySelectorAll('[data-pilot]')]
  const pilotPath = 'quotes?kind=pilot'
  let pilotHistoryId = 0,
    pilotKey,
    pilotBusy = false,
    pilotSent = false,
    pilotSession
  const pilotUser = () => !!(session?.configured && session.user && session.csrf)
  function pilotUpdate() {
    const plan = $('pilotPlan').value
    for (const button of pilotTriggers) {
      button.setAttribute(
        'aria-expanded',
        String(!pilotForm.hidden && button.dataset.pilot === plan)
      )
      button.disabled = pilotBusy
    }
    $('pilotTitle').textContent = plan + ' pilot request'
    const signedIn = pilotUser()
    $('pilotLogin').hidden = signedIn || !session?.configured
    $('pilotHosted').hidden = !!session?.configured
    $('pilotConsent').hidden = $('pilotSend').hidden = !signedIn
    $('pilotSend').disabled = pilotBusy || pilotSent || !$('pilotCheck').checked
    const limit = plan === 'Pro' ? 30 : 150
    $('pilotCapacity').textContent =
      $('pilotCount').valueAsNumber > limit
        ? 'This exceeds the ' +
          limit +
          '-project limit. SWORT can review your needs before you choose a plan.'
        : ''
    $('pilotCancel').textContent = pilotSent ? 'Done' : 'Cancel'
  }
  function resetPilot() {
    pilotKey = null
    pilotSent = false
    $('pilotCheck').checked = false
    $('pilotStatus').textContent = ''
    pilotUpdate()
  }
  function openPilot(plan) {
    pilotForm.hidden = false
    $('pilotPlan').value = plan
    resetPilot()
    $('pilotTitle').focus({ preventScroll: true })
    pilotForm.scrollIntoView({ block: 'nearest' })
  }
  for (const b of pilotTriggers) b.onclick = () => openPilot(b.dataset.pilot)
  $('pilotCancel').onclick = () => {
    const original = pilotTriggers.find((b) => b.dataset.pilot === $('pilotPlan').value)
    pilotForm.hidden = true
    pilotForm.reset()
    resetPilot()
    original?.focus()
  }
  $('pilotLogin').onclick = () => $('account').click()
  pilotForm.oninput = (e) => {
    if (e.target === $('pilotCheck')) pilotUpdate()
    else resetPilot()
  }
  async function pilotHistory() {
    const requestId = ++pilotHistoryId
    const owner = session
    const list = $('pilotHistory')
    list.replaceChildren()
    if (!pilotUser()) return
    try {
      const { requests } = await api(pilotPath)
      if (requestId !== pilotHistoryId || owner !== session || !requests.length) return
      el(list, 'h2', 'Pilot requests · last 30 days')
      for (const request of requests) {
        const item = el(list, 'div')
        el(item, 'strong', request.reference)
        el(item, 'span', new Date(request.created_ms).toLocaleDateString() + ' · ' + request.status)
        if (request.reply) el(item, 'p', request.reply)
      }
    } catch {
      if (requestId === pilotHistoryId && owner === session)
        list.textContent =
          'Could not load pilot requests. Check your connection before submitting again.'
    }
  }
  pilotForm.onsubmit = async (e) => {
    e.preventDefault()
    if (
      !pilotUser() ||
      pilotBusy ||
      pilotSent ||
      !$('pilotCheck').checked ||
      !pilotForm.reportValidity()
    )
      return
    const brief = {
      plan: $('pilotPlan').value,
      goal: $('pilotGoal').value,
      projects: $('pilotCount').valueAsNumber,
    }
    const owner = session
    pilotKey ??= crypto.randomUUID()
    pilotBusy = true
    for (const field of pilotForm.elements) field.disabled = true
    pilotUpdate()
    $('pilotStatus').textContent = 'Sending request…'
    try {
      const { reference } = await api(pilotPath, { key: pilotKey, brief, consent: true })
      if (owner !== session) return
      if (!reference) throw Error('Missing receipt.')
      pilotSent = true
      $('pilotCheck').checked = false
      $('pilotStatus').textContent =
        'Request received. Keep ' +
        reference +
        ' and check Plans for replies. Requests stay visible for 30 days.'
    } catch (err) {
      if (owner === session)
        $('pilotStatus').textContent =
          'Request unconfirmed. ' + err.message + ' Check the history before retrying.'
    } finally {
      pilotBusy = false
      for (const field of pilotForm.elements) field.disabled = false
      pilotUpdate()
      pilotHistory()
    }
  }
  function showPlans() {
    if (!accountReady || session === pilotSession) return
    pilotSession = session
    pilotHistory()
    const draft = window.history.state?.pilot
    if (draft && pilotUser()) {
      window.history.replaceState(null, '', '#plans')
      $('pilotGoal').value = draft.goal
      $('pilotCount').value = draft.projects
      openPilot(draft.plan)
    } else pilotUpdate()
  }
  function panels() {
    if (location.hash === '#plans') showPlans()
    if (!project() || !globalThis.ProjectReview) return
    const route = location.hash.slice(1)
    if (route === 'review' || route === 'home') checkProject()
    if (route === 'explore' && rendered.explore !== project()) {
      ExploreProjects.render($('discoverPanel'), project())
      rendered.explore = project()
    }
    if (
      route === 'fabricate' &&
      accountReady &&
      (!rendered.quote ||
        rendered.quote.project !== project() ||
        rendered.quote.session !== session)
    ) {
      SwortQuotes.render($('quotePanel'), current || null, session || null)
      rendered.quote = { project: project(), session }
    }
  }
  // A presentation preference only, independent of project state.
  $('drawingGrid').onclick = () => {
    const control = $('drawingGrid')
    const enabled = control.getAttribute('aria-pressed') !== 'true'
    control.setAttribute('aria-pressed', String(enabled))
    document.querySelector('.sheetGrid').hidden = !enabled
  }
  const access = $('access')
  const localProfile = DeviceProfile.current
  let keyRequest,
    verifying = false
  function resetSecret() {
    $('pass').value = ''
    $('pass').type = 'password'
    $('revealPass').textContent = 'Show'
    $('revealPass').setAttribute('aria-label', 'Show passphrase')
    $('accessError').textContent = ''
  }
  function mode(create) {
    creating = create
    resetSecret()
    $('accessTitle').textContent = create ? 'Create a local profile' : 'Sign in locally'
    $('accessAbout').textContent = create
      ? 'Keep projects and course progress separate on this browser.'
      : 'Use the profile name and passphrase you saved in this browser.'
    $('enterLocal').textContent = create ? 'Create local profile' : 'Sign in locally'
    $('switchMode').textContent = create
      ? 'Already have a local profile? Sign in'
      : 'Create a local profile'
    $('pass').autocomplete = create ? 'new-password' : 'current-password'
    $('aliasRule').hidden = $('passRule').hidden = !create
  }
  function reloadStart() {
    window.history.replaceState(null, '', '#start')
    location.reload()
  }
  function focusAccess(id) {
    access.scrollTop = 0
    // Opening a virtual keyboard immediately obscures the local profile information.
    if (
      (id === 'alias' && matchMedia('(pointer: coarse)').matches) ||
      access.scrollHeight > access.clientHeight
    )
      id = 'accessTitle'
    $(id).focus({ preventScroll: true })
  }
  function renderAccess(view = 'signin') {
    if (!access.open || keyRequest || DeviceProfile.locked) return
    access.dataset.view = view
    if (session?.user) {
      access.close()
      location.hash = 'projects'
      return
    }
    resetSecret()
    $('keyStatus').textContent = ''
    const loading = DeviceProfile.hosted && !accountReady
    const hasKey = session?.configured && !$('cloudKeys').hidden
    const hasCloud = !!(hasKey || (session?.configured && session?.github))
    const local = !loading && (view === 'local' || !DeviceProfile.hosted)
    const unavailable = !loading && !local && !hasCloud
    const newAccount = !!hasKey && !local && view === 'create'
    $('cloudSign').hidden = loading || local || unavailable
    $('keyLogin').hidden = newAccount
    $('keyCreate').hidden = !newAccount
    $('githubSign').hidden = !session?.github || newAccount
    $('keySwitch').hidden = !hasKey
    $('keySwitchIntro').textContent = newAccount
      ? 'Already have an account?'
      : 'New to FlightTrace?'
    $('keyMode').textContent = newAccount ? 'Sign in' : 'Create account'
    $('localChoice').hidden = local || loading || newAccount
    $('localChoice').textContent = localProfile ? 'Local profile' : 'Use a local profile'
    $('backToKeys').hidden = !local || !DeviceProfile.hosted
    $('backToKeys').textContent = localProfile ? 'Cloud sign-in' : 'Back to sign in'
    $('guestChoice').hidden = !!localProfile || newAccount
    $('activeProfile').hidden = !local || !localProfile
    $('localFields').hidden = !local || !!localProfile
    $('retryCloud').hidden = !unavailable
    $('checkCloud').hidden = !!session?.configured
    $('cloudReason').textContent = session?.configured
      ? 'Open this site in a browser that supports passkeys to sign in online.'
      : navigator.onLine
        ? 'Check your connection and try again.'
        : 'You’re offline.'
    if (loading) {
      $('accessTitle').textContent = 'Sign in'
      $('accessAbout').textContent = 'Checking sign-in options…'
      focusAccess('accessTitle')
    } else if (unavailable) {
      $('accessTitle').textContent = 'Cloud sign-in unavailable'
      $('accessAbout').textContent =
        'You can still open projects on this device using a local profile or the guest workspace.'
      focusAccess($('checkCloud').hidden ? 'accessTitle' : 'checkCloud')
    } else if (local && localProfile) {
      $('accessTitle').textContent = localProfile.name
      $('accessAbout').textContent =
        'Local profile on this browser. Signing out closes this profile across open tabs and keeps your projects here.'
      focusAccess('manageProfile')
    } else if (local) {
      let first = false
      try {
        first = !Object.keys(localStorage).some((k) => k.startsWith('swort.profile.v1.'))
      } catch {}
      mode(first)
      focusAccess('alias')
    } else {
      $('accessTitle').textContent = newAccount ? 'Create an account' : 'Sign in'
      $('accessAbout').textContent = newAccount
        ? 'Use a passkey to save revisions and continue courses across devices.'
        : 'Access your projects and course progress on this device.'
      focusAccess(newAccount ? 'accessTitle' : hasKey ? 'useKey' : 'githubSign')
    }
  }
  $('account').onclick = $('profileBtn').onclick = (e) => {
    if (session?.user && e.currentTarget === $('account')) {
      location.hash = 'projects'
      return
    }
    access.showModal()
    const pilotSignIn =
      location.hash === '#plans' && !pilotForm.hidden && e.currentTarget === $('account')
    renderAccess(localProfile && !pilotSignIn ? 'local' : 'signin')
  }
  $('checkCloud').onclick = task(async () => {
    accountReady = false
    renderAccess()
    await account()
  })
  $('localChoice').onclick = () => renderAccess('local')
  $('backToKeys').onclick = () => renderAccess()
  $('keyMode').onclick = () => renderAccess($('keyCreate').hidden ? 'create' : 'signin')
  async function usePasskey(create) {
    if (
      keyRequest ||
      !access.open ||
      $('cloudSign').hidden ||
      $('cloudKeys').hidden ||
      create === $('keyCreate').hidden
    )
      return
    const status = $('keyStatus')
    const controller = new AbortController()
    keyRequest = controller
    let redirecting = false
    function busy(pending) {
      for (const id of ['newKey', 'useKey', 'keyMode', 'localChoice', 'guestChoice'])
        $(id).disabled = pending
      $('githubSign').inert = pending
      $('cloudKeys').setAttribute('aria-busy', String(pending))
    }
    busy(true)
    status.removeAttribute('data-error')
    status.textContent = 'Follow the prompt on your device.'
    const options = {
      signal: controller.signal,
      verifying() {
        verifying = true
        $('closeAccess').disabled = true
        status.textContent = 'Verifying your passkey…'
      },
    }
    try {
      const result = create
        ? await FlightPasskeys.register(options)
        : await FlightPasskeys.login(options)
      if (!result?.ok) throw Error('Could not verify the passkey.')
      if (controller.signal.aborted || DeviceProfile.locked) return
      status.textContent = 'Signed in. Opening your workspace…'
      if (location.hash === '#plans' && !pilotForm.hidden) {
        // Restore only the three request fields once. Consent never survives sign-in.
        const pilot = {
          plan: $('pilotPlan').value,
          goal: $('pilotGoal').value,
          projects: $('pilotCount').value,
        }
        window.history.replaceState({ pilot }, '', '#plans')
        location.reload()
      } else reloadStart()
      redirecting = true
    } catch (error) {
      if (!access.open || controller.signal.aborted) return
      status.dataset.error = ''
      status.textContent = error.message || 'Sign-in failed. Please try again.'
      // A response can be lost after registration. Prefer a sign-in retry so
      // the user doesn't create a second, empty account.
      if (create && verifying) {
        const note = status.textContent
        keyRequest = null
        renderAccess()
        status.textContent = note + ' Try signing in with the passkey you just saved.'
      }
    } finally {
      if (!redirecting) {
        verifying = false
        keyRequest = null
        $('closeAccess').disabled = false
        busy(false)
        if (access.open) ($('keyCreate').hidden ? $('useKey') : $('newKey')).focus()
      }
    }
  }
  $('newKey').onclick = () => usePasskey(true)
  $('useKey').onclick = () => usePasskey(false)
  access.onclose = () => {
    if (!verifying) keyRequest?.abort()
    $('keyStatus').textContent = ''
    $('alias').value = ''
    resetSecret()
  }
  addEventListener('pagehide', () => {
    if (access.open) resetSecret()
  })
  $('switchMode').onclick = () => {
    mode(!creating)
    focusAccess('alias')
  }
  $('closeAccess').onclick =
    $('manageProfile').onclick =
    $('guestChoice').onclick =
      () => access.close()
  $('exitLocal').onclick = () => {
    DeviceProfile.leave()
    reloadStart()
  }
  $('revealPass').onclick = () => {
    const reveal = $('pass').type === 'password'
    $('pass').type = reveal ? 'text' : 'password'
    $('revealPass').textContent = reveal ? 'Hide' : 'Show'
    $('revealPass').setAttribute('aria-label', (reveal ? 'Hide' : 'Show') + ' passphrase')
  }
  $('localFields').onsubmit = async (e) => {
    e.preventDefault()
    if (!access.open || $('localFields').hidden || localProfile || $('enterLocal').disabled) return
    const controls = [
      'enterLocal',
      'switchMode',
      'closeAccess',
      'guestChoice',
      'backToKeys',
      'checkCloud',
    ]
    for (const id of controls) $(id).disabled = true
    $('accessError').textContent = 'Checking local profile…'
    try {
      await DeviceProfile.enter($('alias').value, $('pass').value, creating)
      resetSecret()
      reloadStart()
    } catch (err) {
      resetSecret()
      $('accessError').textContent =
        err.name === 'SecurityError' || err.name === 'QuotaExceededError'
          ? 'Enable site storage and check available space to use a local profile.'
          : err.message
      for (const id of controls) $(id).disabled = false
      $(/letters|already exists/.test(err.message) ? 'alias' : 'pass').focus()
    }
  }
  access.oncancel = (e) => {
    if (verifying || $('enterLocal').disabled) e.preventDefault()
  }
  // Open the same run the user inspected. The editor always gives existing saves priority.
  document.addEventListener(
    'click',
    (e) => {
      const link = e.target.closest('a[href]')
      if (current || !link || !link.getAttribute('href').startsWith('index.html')) return
      const url = new URL(link.href)
      if (url.hash === '#bus-study' || url.searchParams.has('study')) return
      url.searchParams.set('example', 'teton')
      link.href = url.href
    },
    true
  )
  const catalog = [
    [
      'Project',
      [
        ['Overview', '#home', 'Run and power budget'],
        ['Revisions', '#projects', 'Save, restore or share a project'],
        ['Explore designs', '#explore', 'Examples and shared projects'],
        ['Courses', 'learn.html', 'Practical exercises'],
        ['Plans', '#plans', 'Workspace allowances'],
        ['Get the app', '#app', 'Install on this device'],
      ],
    ],
    [
      'Design',
      [
        ['CAD assembly', 'index.html#cad', 'Model a part or inspect an assembly'],
        ['Drawing', 'index.html#drawing', 'Dimensions and views'],
        ['Schematic', 'index.html#circuit', 'Connect symbols and assign pins'],
        ['PCB layout', 'index.html#layout', 'Inspect footprints and route copper'],
        ['Power system', 'index.html#electrical', 'Supply, wiring and loads'],
        ['Firmware', 'index.html#firmware', 'Monitor limits and warnings'],
        ['Worksheet', 'index.html#code', 'Write equations for recorded channels'],
      ],
    ],
    [
      'Simulate',
      [
        ['Circuit bench', 'index.html#bench', 'Electrical and mechanical response'],
        ['Process lab', '#process', 'Liquid mixing and thermal duty'],
        ['Flight simulation', 'index.html#flight', 'Replay the working design'],
        ['Flight deck', 'deck.html', 'Fly an independent JSBSim scenario'],
        ['World', 'index.html#world', 'Geographic replay'],
      ],
    ],
    [
      'Verify',
      [
        ['Engineering checks', '#review', 'Review blockers and compare alternatives'],
        [
          'Telemetry review',
          'telemetry.html',
          'Compare channels, annotate runs and open group chat',
        ],
        ['Fault isolation', 'diagnosis.html', 'CSIA · distinguish pack and wiring losses'],
        ['Measurements', 'validate.html', 'Compare model and test data'],
        ['Cross-channel checks', '#home', 'CSIA · current, voltage and power evidence'],
        ['Log analysis', 'analyzer.html', 'Explore telemetry and events'],
        ['Research', 'research.html', 'Inspect benchmark results'],
      ],
    ],
    ['Manufacture', [['Request a quote', '#fabricate', 'Prepare a PCB pricing brief']]],
  ]
  const glyphs = {
    project: 'M3 6V4h7l2 3h9v13H3zM3 10h18',
    design: 'M12 2 22 7.5v9L12 22 2 16.5v-9ZM2 7.5 12 13 22 7.5M12 13v9M7 5l10 5.3',
    simulate: 'M2 13h5l3-9 4 16 3-10 2 3h3',
    verify: 'M4 5h4V3h8v2h4v16H4zM8 5v2h8V5M8 14l3 3 5-6',
    make: 'M3 21V10l6-4v5l6-5v5l3-2V3h3v18zM7 16v1m5-1v1m5-1v1',
    more: 'M4 6h16M4 12h16M4 18h16',
  }
  for (const a of document.querySelectorAll('[data-mark]')) {
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg'),
      path = document.createElementNS(ns, 'path')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('aria-hidden', 'true')
    path.setAttribute('d', glyphs[a.dataset.mark])
    svg.append(path)
    a.prepend(svg)
  }
  const finder = $('toolFinder'),
    query = $('toolQuery')
  let filter = ''
  const toolTerms = {
    'CAD assembly': 'sketch extrude revolve fillet import STEP solids geometry',
    'PCB layout': 'board trace router place footprints gerber BOM kicad copper',
    Schematic: 'schematics wire netlist pin component symbol board circuit',
    'Power system': 'voltage harness battery current electrical accessory bus',
    Worksheet: 'calculate script code formula',
    Firmware: 'software embedded monitor program',
    'Circuit bench': 'spice electronics circuit test simulate',
    'Telemetry review': 'open csv plot graphs charts channels cursor notes team group chat review',
    'Log analysis': 'ulog ulg PX4 ardupilot dataflash bin csv file upload flight log vibration',
    Revisions: 'project history backup import export encrypted restore json',
    'Engineering checks': 'compare requirements findings verify design alternatives',
    'Fault isolation': 'CSIA sensor health measure diagnose battery NASA benchmark',
    'Request a quote': 'gerber fabrication fab manufacture assembly order board build cost',
    Courses: 'learn training lessons tutorials academy',
    'Get the app': 'install offline desktop download windows',
    'Flight simulation': 'test flight fly aircraft physics',
    World: 'rocket drone vehicle replay fly environment',
  }
  for (const category of ['', ...catalog.map(([name]) => name)]) {
    const b = el($('toolGroups'), 'button', category || 'All')
    b.type = 'button'
    b.dataset.section = category
    b.onclick = () => {
      filter = category
      listTools()
    }
  }
  function listTools() {
    const term = query.value.toLowerCase().trim()
    const dest = $('toolChoices')
    dest.replaceChildren()
    for (const [section, tools] of catalog) {
      if (filter && section !== filter) continue
      const tokens = term.split(/\s+/)
      const found = tools.filter(([name, url, desc]) => {
        const text = [section, name, desc, toolTerms[name] || ''].join(' ').toLowerCase()
        return tokens.every((word) => text.includes(word))
      })
      if (!found.length) continue
      if (term || !filter) el(dest, 'h3', section)
      for (const [name, url, desc] of found) {
        const a = el(dest, 'a')
        a.href = current && url === 'telemetry.html' ? 'telemetry.html#current' : url
        el(a, 'strong', name)
        el(a, 'span', desc)
        a.addEventListener('click', (e) => {
          finder.close()
          if (
            name === 'Cross-channel checks' &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.shiftKey &&
            !e.altKey
          ) {
            e.preventDefault()
            location.hash = 'home'
            requestAnimationFrame(() => {
              $('channelHeading').focus()
              $('channelHeading').scrollIntoView({ block: 'center' })
            })
          }
        })
      }
    }
    for (const b of $('toolGroups').children)
      b.setAttribute('aria-pressed', String(filter === b.dataset.section))
    if (!dest.children.length) {
      if (filter) {
        el(dest, 'p', 'No results in ' + filter + '.')
        const all = el(dest, 'button', 'Search all workspaces')
        all.onclick = () => {
          filter = ''
          listTools()
          query.focus()
        }
      } else el(dest, 'p', 'No match. Try “board”, “flight” or “power”.')
    }
    dest.scrollTop = 0
    $('toolsTitle').textContent = term ? 'Find a tool' : filter || 'Find a tool'
  }
  function showTools(section = '') {
    filter = section
    query.value = ''
    listTools()
    finder.showModal()
    $('toolGroups')
      .querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (matchMedia('(pointer:fine)').matches) query.focus()
  }
  $('findTool').onclick = () => showTools()
  $('chooseWorkspace').onclick = () => showTools()
  for (const b of document.querySelectorAll('[data-tools]')) {
    b.onclick = () => showTools(b.dataset.tools)
    b.setAttribute('aria-haspopup', 'dialog')
  }
  $('dismissTools').onclick = () => finder.close()
  finder.addEventListener('click', (e) => {
    if (e.target !== finder) return
    const r = finder.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      finder.close()
  })
  query.oninput = listTools
  query.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault()
      const first = $('toolChoices').querySelector('a')
      if (e.key === 'Enter') first?.click()
      else first?.focus()
    }
  }
  $('toolChoices').onkeydown = (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
    const links = [...$('toolChoices').querySelectorAll('a')]
    const i = links.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1)
    e.preventDefault()
    if (i < 0) query.focus()
    else links[i]?.focus()
  }
  addEventListener('keydown', (e) => {
    if (
      e.key !== '/' ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      document.querySelector('dialog[open]') ||
      e.target.closest('input,textarea,select,[contenteditable]')
    )
      return
    e.preventDefault()
    showTools()
  })
  document.querySelector('.skip').onclick = (e) => {
    e.preventDefault()
    $('content').focus()
  }
  function navigate() {
    const id =
      [...document.querySelectorAll('main > section')].find((n) => n.id === location.hash.slice(1))
        ?.id || 'start'
    if (damaged && ['home', 'review', 'explore', 'fabricate', 'process'].includes(id)) {
      location.replace('#projects')
      return
    }
    document.body.classList.toggle('launching', id === 'start')
    // Only the active view owns a top-level heading. Its title may be updated
    // asynchronously when a local copy is restored.
    for (const section of document.querySelectorAll('main > section')) {
      section.hidden = section.id !== id
      const heading = section.querySelector('[data-view-title]')
      const tag = section.hidden ? 'h2' : 'h1'
      if (heading && heading.localName !== tag) {
        const next = document.createElement(tag)
        next.dataset.viewTitle = ''
        if (heading.id) next.id = heading.id
        next.textContent = heading.textContent
        heading.replaceWith(next)
      }
    }
    document.title =
      id === 'start'
        ? 'FlightTrace | SWORT Engineering'
        : ($(id).querySelector('h1')?.textContent || 'Projects') + ' | FlightTrace'
    for (const a of document.querySelectorAll('nav a')) {
      if (a.getAttribute('href') === '#' + id) {
        a.setAttribute('aria-current', 'page')
      } else a.removeAttribute('aria-current')
    }
    if (finder.open) finder.close()
    document
      .querySelector('.moreTask')
      .toggleAttribute(
        'data-current',
        ['projects', 'plans', 'app', 'explore', 'fabricate'].includes(id)
      )
    document
      .querySelector('[data-tools="Simulate"]')
      .toggleAttribute('data-current', id === 'process')
    window.scrollTo(0, 0)
    // Native fragment scrolling can happen after the project view becomes visible.
    requestAnimationFrame(() => {
      if (!$(id).hidden && window.scrollY <= 100) window.scrollTo(0, 0)
    })
    if (id !== 'plans') pilotSession = undefined
    if (id === 'projects') task(history)()
    if (id === 'home') {
      chart()
      if (data) restoreCursor(data)
    }
    if (id === 'projects') {
      // History remains available even when the example cannot be fetched.
      // Hide the input until it accepts keystrokes, including on slow phones.
      const panel = $('workingPanel')
      const progress = $('revisionLoading')
      progress.hidden = false
      progress.textContent = 'Opening the working copy…'
      panel.hidden = true
      panel.setAttribute('aria-busy', 'true')
      task(async () => {
        try {
          if (!damaged) await loadProject()
          if (DeviceProfile.locked) return
          panel.hidden = false
          progress.hidden = true
        } catch (err) {
          progress.textContent = err.message
        } finally {
          panel.removeAttribute('aria-busy')
        }
      })()
    } else if (['home', 'review', 'explore', 'fabricate', 'process'].includes(id)) {
      const view = $(id)
      view.inert = true
      view.setAttribute('aria-busy', 'true')
      task(async () => {
        try {
          await loadProject()
          view.inert = false
        } finally {
          view.removeAttribute('aria-busy')
        }
      })()
    } else panels()
  }
  addEventListener('hashchange', () => {
    notify('')
    navigate()
    $('content').focus({ preventScroll: true })
  })
  addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
  addEventListener('storage', (e) => {
    if (e.key === academy) courses()
    if (e.key === Revisions.key)
      notify('Working copy changed in another tab. Reload before saving.', true)
  })
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    install = e
    $('install').hidden = false
  })
  $('install').onclick = task(async () => {
    await install.prompt()
    install = null
    $('install').hidden = true
  })
  const keepOffline = $('keepOffline')
  const offlineStatus = $('offlineStatus')
  if ('serviceWorker' in navigator && window.isSecureContext) {
    const workers = navigator.serviceWorker
    const workerURL = new URL('desktop-worker.js?v=67', location.href).href
    const registration = workers.register(workerURL).catch(() => workers.getRegistration())
    let saving = false
    async function offline(save) {
      if (saving) return
      if (save) {
        saving = true
        keepOffline.disabled = true
        offlineStatus.textContent = 'Saving Studio, lessons and examples. Stay online until ready.'
      }
      let timer
      const channel = new MessageChannel()
      try {
        const reply = new Promise((resolve, reject) => {
          timer = setTimeout(() => reject(Error('Timeout')), save ? 180000 : 20000)
          channel.port1.onmessage = ({ data }) => resolve(data)
        })
        // Resolve only when the worker that matches this page takes control.
        const ask = async () => {
          const reg = await registration
          if (!reg) throw Error('Registration unavailable')
          await workers.ready
          if (reg.active?.scriptURL !== workerURL) {
            await new Promise((resolve) =>
              workers.addEventListener('controllerchange', resolve, { once: true })
            )
          }
          if (reg.active?.scriptURL !== workerURL) throw Error('Reload required')
          reg.active.postMessage({ type: save ? 'save-shell' : 'check-shell' }, [channel.port2])
          return reply
        }
        const state = await Promise.race([ask(), reply])
        if (!save && saving) return
        if (state === 'ready') {
          offlineStatus.textContent =
            'Ready offline. Open Studio, lessons and examples on this device.'
          keepOffline.textContent = 'Check offline files'
        } else if (state === 'missing') {
          offlineStatus.textContent = 'Save the local tools before disconnecting.'
        } else throw Error('Unavailable')
      } catch {
        if (save || !saving)
          offlineStatus.textContent =
            'Could not verify the offline copy. Check your connection and available storage, then reload and retry.'
      } finally {
        clearTimeout(timer)
        channel.port1.close()
        if (save) {
          saving = false
          keepOffline.disabled = false
        }
      }
    }
    keepOffline.onclick = () => offline(true)
    addEventListener('appinstalled', () => offline(true))
    offline(!!(navigator.standalone || window.matchMedia('(display-mode: standalone)').matches))
  } else {
    keepOffline.disabled = true
    offlineStatus.textContent = 'Offline installation requires HTTPS and service worker support.'
  }
  new ResizeObserver(chart).observe($('trace'))
  // Load analysis and example data only for views that consume them. Keep
  // Studio, sign-in, courses and install usable even when a request fails.
  let loading, toolsReady
  async function loadProject() {
    if (DeviceProfile.locked) return
    if (!loading) {
      loading = Promise.all([
        globalThis.FTProjectBundle && !globalThis.ProjectReview
          ? (toolsReady ||= new Promise((resolve, reject) => {
              const script = document.createElement('script')
              script.src = globalThis.FTProjectBundle
              script.onload = () => resolve()
              script.onerror = () => {
                toolsReady = undefined
                script.remove()
                reject(Error('Could not load project tools. Reopen this view to retry.'))
              }
              document.head.append(script)
            }))
          : undefined,
        project()
          ? undefined
          : fetch('teton-project.json').then(async (res) => {
              if (!res.ok) throw Error('Could not load Teton. Reopen this view to retry.')
              exampleRaw = await res.text()
              example = check(JSON.parse(exampleRaw))
            }),
      ])
        .then(() => {
          if (!current) overview()
          document.fonts.ready.then(chart)
        })
        .catch((err) => {
          loading = undefined
          throw err
        })
    }
    await loading
    panels()
  }
  // Guest and device projects are available immediately. A bound private tab
  // must wait for server verification before any of its storage is read.
  function start() {
    if (DeviceProfile.locked) return
    clearHandoffs()
    try {
      raw = DeviceProfile.storage().getItem(Revisions.key)
      if (raw !== null) current = DeviceProfile.portable(check(JSON.parse(raw)))
    } catch {
      damaged = typeof raw === 'string'
      if (damaged) {
        $('workingPanel').toggleAttribute('data-recovery', true)
        for (const id of ['workingHeading', 'workingSummary', 'saveBar', 'export', 'lockFile'])
          $(id).hidden = true
        $('recoverProject').hidden = false
        $('launchStudio').href = '#projects'
        $('launchStudio').querySelector('span').textContent = 'Recover project'
      } else notify('Could not read site storage. Check permissions before editing.', true)
    }
    if (current) {
      $('launchFlag').textContent = 'Working copy'
      overview()
    } else courses()
    navigate()
    task(() => account(true))()
  }
  if (DeviceProfile.cloud) DeviceProfile.ready.then(start)
  else start()
})()
