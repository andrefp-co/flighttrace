'use strict'
const $ = (id) => document.getElementById(id)
const colors = ['#bbbbbb', '#bcbcbc', '#ffb477', '#b5b5b5', '#ff829b', '#9dd773']
const fmt = (n) => (Number.isFinite(n) ? Number(n.toFixed(3)).toString() : 'n/a')
const clamp = (n, a, b) => Math.max(a, Math.min(n, b))
function stamp(t) {
  const ds = Math.round(t * 10)
  return (
    String(Math.floor(ds / 600)).padStart(2, '0') +
    ':' +
    ((ds % 600) / 10).toFixed(1).padStart(4, '0')
  )
}
function node(tag, text, parent, cls) {
  const el = document.createElement(tag)
  el.textContent = text
  if (cls) el.className = cls
  parent.append(el)
  return el
}
function demoCSV() {
  const rows = [
    'time_s,east_m,north_m,height_m,speed_m_s,battery_v,current_a,roll_deg,pitch_deg,satellites,event',
  ]
  const events = {
    120: 'Takeoff',
    610: 'Survey begins',
    1230: 'Turn into headwind',
    1860: 'Voltage dip',
    2550: 'Return leg',
    3060: 'Touchdown',
  }
  let east = 0,
    north = 0
  for (let i = 0; i <= 3180; i++) {
    const t = i / 10,
      f = clamp((t - 12) / 294, 0, 1),
      a = 2 * Math.PI * f
    const e = 390 * Math.sin(a) + 80 * Math.sin(3 * a),
      n = 340 * (1 - Math.cos(a)) + 65 * Math.sin(4 * a)
    const speed = Math.hypot(e - east, n - north) * 10
    const air = Math.min(1, f * 14, (1 - f) * 14),
      dip = Math.exp(-(((t - 186) / 4) ** 2))
    const h = air * (66 + 13 * Math.sin(a * 2) + 4 * Math.sin(a * 7) + 0.6 * Math.sin(2 * t))
    const current = 1 + air * (6 + 0.7 * speed + 11 * dip + 0.8 * Math.sin(t))
    const volts = 16.72 - t * 0.006 - current * 0.026 - 0.65 * dip + 0.035 * Math.sin(5 * t)
    rows.push(
      [
        t,
        e,
        n,
        h,
        speed,
        volts,
        current,
        air * 21 * Math.sin(4 * a),
        air * 6 * Math.cos(a * 6),
        t > 110 && t < 114 ? null : 16 + Math.round(Math.sin(a * 3)),
      ]
        .map((x) => (x === null ? '' : x.toFixed(4)))
        .join(',') +
        ',' +
        (events[i] || '')
    )
    east = e
    north = n
  }
  return rows.join('\n')
}
let data,
  keys,
  lanes,
  stats,
  start,
  end,
  cursor,
  playing = false,
  drag = null,
  route,
  job = 0,
  worker
const { nearest, measure, reading } = Review
let intervals = [],
  routeGap,
  summary
let reference = null,
  groups,
  chosen,
  matching = [],
  lastEvent = null

function show(log, name, demo = false) {
  pause()
  $('recordingDetails').hidden = true
  $('originalCSV').onclick = null
  $('terminalEvent').onclick = null
  data = log
  drag = null
  Atlas.reset(log, demo)
  $('name').textContent = name
  $('type').textContent =
    (demo ? 'Synthetic demo' : 'Local file') +
    '  /  ' +
    data.source +
    '  /  ' +
    Object.keys(data.signals).length +
    ' channels'
  $('notice').textContent = data.notes.join(' · ')
  keys = Object.keys(data.signals)
  reference = null
  lastEvent = null
  const available = (list) => list.filter((k) => keys.includes(k))
  const overview = available([
    'Local height · m',
    'Height · m',
    'Altitude · m',
    'MSL altitude · m',
  ]).slice(0, 1)
  overview.push(
    ...available(['Ground speed · m/s', 'Battery · V', 'Roll · °', 'Pitch · °', 'Climb · m/s'])
  )
  groups = new Map([['Overview', [...new Set([...overview, ...keys])].slice(0, 3)]])
  for (const [name, list] of Object.entries({
    Power: ['Battery · V', 'Current · A', 'Charge · %'],
    Motion: ['Ground speed · m/s', 'Climb · m/s', 'Acceleration · m/s²', 'Airspeed · m/s'],
    Attitude: ['Roll · °', 'Pitch · °', 'Yaw · °'],
    Rates: ['Roll rate · °/s', 'Pitch rate · °/s', 'Yaw rate · °/s'],
    GPS: ['GPS fix', 'Satellites', 'GPS error · m', 'Horizontal error · m'],
    Status: ['Arming state', 'Nav state', 'Landed', 'Failsafe'],
  })) {
    const valid = available(list)
    if (valid.length) groups.set(name, valid)
  }
  $('preset').replaceChildren(...[...groups.keys()].map((k) => new Option(k, k)))
  const custom = new Option('Custom', 'Custom')
  custom.disabled = true
  $('preset').add(custom)
  buildLanes(groups.get('Overview'))
  route = data.path.map((p) => p.t)
  intervals = []
  routeGap = Flight.gapLimit(route, 2)
  $('eventQuery').value = ''
  listEvents()
  cursor = demo ? 186 : 0
  windowTo(0, data.duration, false)
  $('demo').textContent = demo ? 'Restart demo' : 'Demo'
}
function buildLanes(order) {
  $('lanes').replaceChildren()
  lanes = order.map((key, i) => {
    const section = node('div', '', $('lanes'), 'lane'),
      head = node('div', '', section, 'lanehead')
    node('span', '', head, 'dot').style.background = colors[i]
    const select = node('select', '', head)
    select.setAttribute('aria-label', 'Chart ' + (i + 1))
    for (const k of keys) select.add(new Option(k, k))
    select.value = key
    node('span', '', head, 'flex')
    const range = node('span', '', head, 'range'),
      value = node('strong', '', head)
    value.style.color = colors[i]
    const canvas = node('canvas', '', section)
    canvas.setAttribute('role', 'img')
    select.onchange = () => {
      const duplicate = lanes.find((l) => l.select !== select && l.select.value === select.value)
      if (duplicate) duplicate.select.value = key
      for (const lane of lanes) lane.updateKey()
      $('preset').value = 'Custom'
      renderCharts()
      paint()
    }
    const at = (e) =>
      start +
      (end - start) *
        clamp(
          (e.clientX - canvas.getBoundingClientRect().left - 52) /
            Math.max(1, canvas.clientWidth - 66),
          0,
          1
        )
    canvas.onpointerdown = (e) => {
      pause()
      canvas.setPointerCapture(e.pointerId)
      cursor = at(e)
      drag = { from: cursor, x: e.clientX }
      paint()
    }
    canvas.onpointermove = (e) => {
      if (drag) {
        cursor = at(e)
        paint()
      }
    }
    canvas.onpointercancel = () => {
      drag = null
      paint()
    }
    canvas.onpointerup = (e) => {
      if (!drag) return
      const { from, x } = drag
      drag = null
      cursor = at(e)
      if (Math.abs(e.clientX - x) > 6 && Math.abs(from - cursor) > 0.01) {
        windowTo(Math.min(from, cursor), Math.max(from, cursor))
      } else paint()
    }
    return {
      canvas,
      select,
      value,
      range,
      color: colors[i],
      updateKey: () => {
        key = select.value
      },
    }
  })
}

function plot(list, preset = 'Custom') {
  pause()
  buildLanes(list)
  $('preset').value = preset
  renderCharts()
  paint()
}
function plotted() {
  return lanes.map((l) => l.select.value)
}
function reveal(k, t) {
  const list = plotted()
  if (!list.includes(k)) {
    if (list.length === 6) list.pop()
    plot([...list, k])
  }
  seek(t)
  const i = plotted().indexOf(k)
  lanes[i].canvas.parentElement.scrollIntoView({ block: 'nearest' })
}
function listEvents() {
  const term = $('eventQuery').value.trim().toLowerCase()
  matching = data.events.filter(
    (ev) => ev.label.toLowerCase().includes(term) || stamp(ev.t).includes(term)
  )
  $('events').replaceChildren()
  $('events').scrollTop = 0
  $('prev').disabled = $('next').disabled = !matching.length
  $('count').textContent = matching.length + ' / ' + data.events.length
  if (!matching.length)
    node('div', data.events.length ? 'No matches.' : 'No events recorded.', $('events'), 'empty')
  appendEvents(0)
}
function appendEvents(offset) {
  if (offset && !$('events').childElementCount) {
    const previous = node('button', 'Earlier events', $('events'))
    previous.onclick = () => {
      $('events').replaceChildren()
      appendEvents(offset - 100)
    }
  }
  for (const ev of matching.slice(offset, offset + 100)) {
    const row = node('div', '', $('events'), 'eventrow')
    const jump = node('button', '', row, 'jump')
    node('span', stamp(ev.t), jump)
    jump.append(document.createTextNode(ev.label))
    jump.onclick = () => goEvent(ev)
    const focus = node('button', '15 s', row, 'focus')
    focus.title = 'Show 15 seconds around this event'
    focus.setAttribute('aria-label', 'Focus 15 seconds around ' + ev.label)
    focus.onclick = () => {
      center(15, ev.t)
      goEvent(ev)
    }
    row.event = ev
    if (lastEvent === ev) row.classList.add('active')
  }
  if (offset + 100 < matching.length) {
    const more = node('button', 'Show more events', $('events'))
    more.onclick = () => {
      more.remove()
      appendEvents(offset + 100)
    }
  }
}
function goEvent(ev) {
  lastEvent = ev
  seek(ev.t)
  for (const row of $('events').children) row.classList.toggle('active', row.event === ev)
  if (innerWidth < 881) $('tools').scrollIntoView({ block: 'start' })
}
function stepEvent(dir) {
  if (!matching.length) return
  let i = matching.indexOf(lastEvent)
  if (i < 0 || matching[i].t !== cursor) {
    i =
      dir > 0
        ? matching.findIndex((ev) => ev.t > cursor)
        : matching.findLastIndex((ev) => ev.t < cursor)
    if (i < 0) i = dir > 0 ? 0 : matching.length - 1
  } else i = (i + dir + matching.length) % matching.length
  const ev = matching[i]
  if (!Array.from($('events').children).some((el) => el.event === ev)) {
    $('events').replaceChildren()
    appendEvents(Math.floor(i / 100) * 100)
  }
  goEvent(ev)
  const el = $('events').querySelector('.active')
  if (el)
    $('events').scrollTop +=
      el.getBoundingClientRect().top - $('events').getBoundingClientRect().top
}
$('eventQuery').oninput = listEvents
$('prev').onclick = () => stepEvent(-1)
$('next').onclick = () => stepEvent(1)
function seek(t) {
  pause()
  if (t < start || t > end) windowTo(0, data.duration)
  cursor = t
  paint()
}
function windowTo(a, b, remember = true) {
  if (!(b > a)) return
  if (remember && (start !== a || end !== b)) {
    intervals.push([start, end, cursor])
    if (intervals.length > 40) intervals.shift()
  }
  $('back').disabled = !intervals.length
  pause()
  start = a
  end = b
  cursor = clamp(cursor, a, b)
  $('scrub').min = start
  $('scrub').max = end
  $('interval').textContent = intervalLabel()
  stats = Object.fromEntries(keys.map((k) => [k, measure(data.signals[k], start, end)]))
  $('rows').replaceChildren()
  for (const k of keys) {
    const s = stats[k],
      row = node('tr', '', $('rows'))
    const link = (text, t, metric) => {
      const cell = node('td', '', row)
      if (!s.count) {
        cell.textContent = text
        return
      }
      const btn = node('button', text, cell)
      btn.title = t === undefined ? 'Plot ' + k : 'Show ' + k + ' at ' + stamp(t)
      btn.setAttribute(
        'aria-label',
        metric ? text + ', ' + metric + ' of ' + k + ', jump to ' + stamp(t) : btn.title
      )
      btn.onclick = () => reveal(k, t ?? cursor)
    }
    link(k)
    node('td', s.count.toLocaleString(), row)
    link(fmt(s.min), s.trough, 'minimum')
    node('td', fmt(s.mean), row)
    link(fmt(s.max), s.peak, 'maximum')
    link(s.count ? stamp(s.peak) : 'n/a', s.peak, 'peak time')
    node('td', s.count > 1 ? s.gaps : 'n/a', row)
    for (const n of [s.rateHz, s.rms, s.sigma, s.coveredSeconds]) node('td', fmt(n), row)
  }
  const metrics = $('metrics')
  metrics.replaceChildren()
  function metric(label, value, unit = '', action) {
    const box = node('div', '', metrics, 'metric')
    const content = action ? node('button', '', box) : box
    if (action) {
      content.onclick = action
      content.title = 'Jump to ' + label.toLowerCase()
    }
    node('label', label, content)
    node('small', ' ' + unit, node('div', value, content))
  }
  metric('Duration', end - start < 3 ? fmt(end - start) + ' s' : stamp(end - start))
  function best(label, options, prop = 'max') {
    const k = options.find((k) => stats[k]?.count)
    if (!k) return false
    metric(label, stats[k][prop].toFixed(2), k.split(' · ')[1], () =>
      reveal(k, prop === 'min' ? stats[k].trough : stats[k].peak)
    )
    return true
  }
  if (
    !best('Peak height', ['Local height · m', 'Height · m']) &&
    !best('Peak altitude', ['Altitude · m', 'MSL altitude · m'])
  )
    metric('Channels', keys.length)
  if (!best('Top speed', ['Ground speed · m/s']) && !best('Peak roll', ['Roll · °']))
    metric(
      'Samples',
      Object.values(stats)
        .reduce((n, s) => n + s.count, 0)
        .toLocaleString()
    )
  if (!best('Min battery', ['Battery · V'], 'min'))
    metric('Events', data.events.filter((e) => e.t >= start && e.t <= end).length)
  updateSummary()
  renderCharts()
  renderMap()
  paint()
}
function intervalLabel() {
  return end - start < 3
    ? start.toFixed(5) + ' to ' + end.toFixed(5) + ' s'
    : stamp(start) + ' to ' + stamp(end)
}

$('back').onclick = () => {
  if (!intervals.length) return
  const [a, b, t] = intervals.pop()
  cursor = t
  windowTo(a, b, false)
}

function updateSummary() {
  const meters = Review.track(data.path, start, end, routeGap)
  const current = data.signals['Current · A']
  const charge = current ? Review.charge(current, stats['Current · A']) : null
  const affected = keys
    .filter((k) => stats[k].gaps)
    .sort((a, b) => stats[b].longestGap - stats[a].longestGap)
  const checked = keys.filter((k) => stats[k].count >= 2).length
  const gaps = affected.reduce((sum, k) => sum + stats[k].gaps, 0)
  summary = { track_m: meters, charge, channels_checked: checked, channel_gaps: gaps }
  $('extent').textContent =
    start === 0 && end === data.duration ? 'Full recording' : intervalLabel()
  $('distance').textContent =
    meters === null
      ? ''
      : (meters >= 1000 ? (meters / 1000).toFixed(2) + ' km' : meters.toFixed(1) + ' m') + ' track'
  $('charge').textContent = charge
    ? 'Est. ' +
      charge.mAh.toLocaleString('en-US', { maximumFractionDigits: 1 }) +
      ' mAh over ' +
      fmt(charge.seconds) +
      ' s'
    : ''
  const sparse = keys.length - checked
  const issues = []
  if (gaps) issues.push(gaps + ' channel gap' + (gaps === 1 ? '' : 's'))
  if (sparse) issues.push(sparse + ' with <2 samples')
  $('quality').textContent = (issues.join(' · ') || 'No sampling gaps') + ' ›'
  $('quality').classList.toggle('warn', gaps > 0 || sparse > 0)
  $('scope').textContent =
    checked +
    ' of ' +
    keys.length +
    ' channels have at least two samples in this interval. ' +
    (gaps
      ? 'Select a channel to inspect its longest break.'
      : 'No long breaks found among checked samples.') +
    (sparse
      ? ' Too few samples to check ' + keys.filter((k) => stats[k].count < 2).join(', ') + '.'
      : '')
  $('gapList').replaceChildren()
  for (const k of affected) {
    const { gapStart, longestGap, gaps } = stats[k]
    const button = node(
      'button',
      k + ' · ' + gaps + ' total · longest ' + fmt(longestGap) + ' s',
      $('gapList')
    )
    button.onclick = () => {
      $('qualityDlg').close()
      const mid = gapStart + longestGap / 2
      center(Math.max(5, longestGap * 1.6), mid)
      reveal(k, mid)
    }
  }
}
$('quality').onclick = () => modal('qualityDlg')

function layer(canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    dpr = Math.min(2, window.devicePixelRatio || 1)
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  const cache = document.createElement('canvas')
  cache.width = canvas.width
  cache.height = canvas.height
  const c = cache.getContext('2d')
  c.scale(dpr, dpr)
  c.font = '11px monospace'
  c.lineJoin = 'round'
  const ctx = canvas.getContext('2d')
  function restore() {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    // A chart hidden for printing has no area to draw.
    if (cache.width && cache.height) ctx.drawImage(cache, 0, 0)
    ctx.scale(dpr, dpr)
    return ctx
  }
  return { w, h, c, restore }
}
function line(c, x, y, X, Y, color, width = 1) {
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(X, Y)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
function dot(c, x, y, r, color) {
  c.beginPath()
  c.arc(x, y, r, 0, 2 * Math.PI)
  c.fillStyle = color
  c.fill()
}
function renderCharts() {
  for (const lane of lanes) {
    const { canvas, select, color } = lane,
      k = select.value,
      s = data.signals[k]
    const { w, h, c, restore } = layer(canvas),
      bottom = h - 24
    const { lo, hi, min, max, count } = stats[k],
      pad = (max - min) * 0.09 || 1
    const X = (t) => 52 + ((t - start) / (end - start)) * (w - 66),
      Y = (v) => 10 + ((max + pad - v) / (max - min + 2 * pad)) * (bottom - 10)
    Object.assign(lane, { restore, X, Y, s, bottom })
    lane.range.textContent = count ? fmt(min) + ' to ' + fmt(max) : ''
    c.fillStyle = '#a3a3a3'
    if (!count) {
      c.fillText('No samples in interval', 52, 40)
      continue
    }
    for (let i = 0; i <= 2; i++) {
      const v = min - pad + ((max - min + 2 * pad) * i) / 2,
        y = Y(v)
      line(c, 50, y, w - 14, y, '#333333')
      c.textAlign = 'right'
      c.fillText(Number(v.toPrecision(4)).toString(), 45, y + 4, 43)
    }
    const ticks = w < 430 ? 3 : 6
    for (let i = 0; i <= ticks; i++) {
      const t = start + (i * (end - start)) / ticks,
        x = X(t)
      line(c, x, 10, x, bottom, '#2f2f2f')
      c.textAlign = i === ticks ? 'right' : i ? 'center' : 'left'
      c.fillText(end - start < 3 ? '+' + (t - start).toFixed(3) : stamp(t), x, h - 6)
    }
    c.fillStyle = '#ffbd8155'
    for (const ev of data.events)
      if (ev.t >= start && ev.t <= end) c.fillRect(X(ev.t), 10, 1, bottom - 10)
    // Preserve each pixel's extreme samples in chronological order.
    c.beginPath()
    for (let i = lo; i < hi; ) {
      let j = i + 1,
        low = i,
        high = i
      const x = Math.floor(X(s.t[i]))
      while (j < hi && Math.floor(X(s.t[j])) === x && s.t[j] - s.t[j - 1] <= s.gap) {
        if (s.v[j] < s.v[low]) low = j
        if (s.v[j] > s.v[high]) high = j
        j++
      }
      if (i === lo || s.t[i] - s.t[i - 1] > s.gap) c.moveTo(X(s.t[i]), Y(s.v[i]))
      for (const n of [i, Math.min(low, high), Math.max(low, high), j - 1])
        c.lineTo(X(s.t[n]), Y(s.v[n]))
      i = j
    }
    c.strokeStyle = color
    c.lineWidth = 1.65
    c.stroke()
    if (count < 120) for (let i = lo; i < hi; i++) dot(c, X(s.t[i]), Y(s.v[i]), 2, color)
  }
}
let drawRoute
function renderMap() {
  Atlas.render()
  if (data.geoPath?.length) {
    drawRoute = () => {}
    return
  }
  const { w, h, c, restore } = layer($('map')),
    pts = data.path
  $('scale').textContent = 'N ↑'
  for (let x = (w / 2) % 28; x < w; x += 28) line(c, x, 0, x, h, '#272727')
  for (let y = (h / 2) % 28; y < h; y += 28) line(c, 0, y, w, y, '#272727')
  $('map').onclick = null
  $('map').classList.toggle('seekable', !!pts.length)
  if (!pts.length) {
    c.fillStyle = '#b5b5b5'
    c.textAlign = 'center'
    c.fillText('No valid horizontal positions', w / 2, h / 2)
    $('coords').textContent = 'Track unavailable'
    drawRoute = restore
    return
  }
  let left = Infinity,
    right = -Infinity,
    top = -Infinity,
    low = Infinity
  for (const p of pts) {
    left = Math.min(left, p.e)
    right = Math.max(right, p.e)
    top = Math.max(top, p.n)
    low = Math.min(low, p.n)
  }
  const scale = Math.min((w - 62) / Math.max(right - left, 1), (h - 62) / Math.max(top - low, 1))
  const X = (p) => w / 2 + (p.e - (left + right) / 2) * scale,
    Y = (p) => h / 2 - (p.n - (top + low) / 2) * scale
  $('scale').textContent = 'Tap path to seek · N ↑'
  $('map').onclick = (event) => {
    let best = 24 ** 2,
      time = null
    for (const p of pts) {
      const dist = (X(p) - event.offsetX) ** 2 + (Y(p) - event.offsetY) ** 2
      if (dist < best) {
        best = dist
        time = p.t
      }
    }
    if (time !== null) seek(time)
  }
  const gap = routeGap
  for (const active of [false, true]) {
    c.beginPath()
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      if (active && (p.t < start || p.t > end)) continue
      if (!i || p.t - pts[i - 1].t > gap || (active && pts[i - 1].t < start)) c.moveTo(X(p), Y(p))
      else c.lineTo(X(p), Y(p))
    }
    c.strokeStyle = active ? colors[0] : '#515151'
    c.lineWidth = 2
    c.stroke()
  }
  dot(c, X(pts[0]), Y(pts[0]), 5, 'white')
  const meters = 10 ** Math.floor(Math.log10(85 / scale)),
    dist = meters * ([5, 2, 1].find((a) => a * meters * scale <= 86) || 1)
  line(c, 14, h - 14, 14 + dist * scale, h - 14, '#bebebe', 2)
  c.fillStyle = '#bebebe'
  c.fillText(fmt(dist) + ' m', 14, h - 20)
  drawRoute = () => {
    const ctx = restore(),
      p = pts[nearest(route, cursor)]
    const j = Review.lower(route, cursor)
    const missing =
      j > 0 && j < route.length && route[j] !== cursor && route[j] - route[j - 1] > gap
    if (missing || Math.abs(p.t - cursor) > gap) {
      $('coords').textContent = 'No position near cursor'
      return
    }
    dot(ctx, X(p), Y(p), 15, '#ffb47733')
    dot(ctx, X(p), Y(p), 7, '#191919')
    dot(ctx, X(p), Y(p), 5, colors[2])
    $('coords').textContent = 'E ' + p.e.toFixed(1) + ' m   ·   N ' + p.n.toFixed(1) + ' m'
  }
}
function delta(n) {
  return (n > 0 ? '+' : '') + fmt(n)
}
function paint() {
  if ($('pin').classList.contains('on') !== (reference !== null))
    $('pin').textContent = reference === null ? 'Pin reference' : 'Clear pin'
  $('pin').classList.toggle('on', reference !== null)
  $('comparison').textContent =
    reference === null
      ? 'Drag to zoom · Tap to seek'
      : stamp(reference) + '  Δ ' + delta(cursor - reference) + ' s'

  $('scrub').value = cursor
  $('scrub').setAttribute('aria-valuetext', fmt(cursor) + ' seconds')
  $('time').textContent = end - start < 3 ? cursor.toFixed(4) + ' s' : stamp(cursor)
  for (const { restore, s, value, range, color, X, Y, bottom, select, canvas } of lanes) {
    const c = restore(),
      x = X(cursor)
    line(c, x, 5, x, bottom, '#cecece')
    if (drag) (c.fillStyle = '#b3b3b332'), c.fillRect(X(drag.from), 5, x - X(drag.from), bottom - 5)
    const point = reading(s, cursor, start, end)
    const ref = reference === null ? null : reading(s, reference)
    const st = stats[select.value]
    range.textContent =
      reference === null
        ? st.count
          ? fmt(st.min) + ' to ' + fmt(st.max)
          : ''
        : ref && point
          ? 'Δ ' + delta(point.v - ref.v)
          : 'Δ n/a'
    range.classList.toggle('delta', reference !== null)
    value.textContent = point ? fmt(point.v) : 'n/a'
    canvas.setAttribute(
      'aria-label',
      select.value + ' at ' + stamp(cursor) + ' = ' + value.textContent
    )
    if (reference !== null && reference >= start && reference <= end) {
      c.setLineDash([4, 4])
      line(c, X(reference), 5, X(reference), bottom, '#ffbe77')
      c.setLineDash([])
    }
    if (point) dot(c, X(point.t), Y(point.v), 4, color)
  }
  drawRoute()
  Atlas.paint(cursor)
}
let frame
function pause() {
  cancelAnimationFrame(frame)
  playing = false
  $('play').setAttribute('aria-label', 'Play')
}
$('play').onclick = () => {
  if (playing) return pause()
  if (cursor >= end) cursor = start
  playing = true
  $('play').setAttribute('aria-label', 'Pause')
  let then = performance.now()
  function step(now) {
    cursor = Math.min(end, cursor + (Math.max(0, now - then) * parseFloat($('speed').value)) / 1000)
    then = now
    paint()
    if (cursor >= end) pause()
    else frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
}
$('scrub').oninput = (e) => seek(+e.target.value)
$('reset').onclick = () => windowTo(0, data.duration)
function zoom(f) {
  center((end - start) * f)
}
function center(seconds, at = cursor) {
  const width = Math.min(data.duration, Math.max(0.01, seconds))
  const a = clamp(at - width / 2, 0, data.duration - width)
  windowTo(a, Math.min(data.duration, a + width))
}
$('plus').onclick = () => zoom(0.5)
$('minus').onclick = () => zoom(2)
window.onkeydown = (e) => {
  if (
    document.querySelector('dialog[open]') ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.matches('input,select,textarea')
  )
    return
  if (e.key.toLowerCase() === 'p') $('pin').click()
  if (e.key.toLowerCase() === 'f') $('reset').click()
  if (e.target !== document.body) return
  if (e.code === 'Space') {
    e.preventDefault()
    $('play').click()
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    seek(clamp(cursor + ((e.key === 'ArrowRight' ? 1 : -1) * (end - start)) / 100, start, end))
}
window.onresize = () => {
  if (data) {
    renderCharts()
    renderMap()
    paint()
  }
}
function download(parts, ext, type, filename) {
  const url = URL.createObjectURL(new Blob(parts, { type })),
    a = document.createElement('a')
  a.href = url
  a.download = filename || 'flighttrace-' + start.toFixed(2) + '-' + end.toFixed(2) + '.' + ext
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
$('save').onclick = () => {
  const parts = ['time_s,channel,value\r\n']
  let chunk = ''
  for (const { select } of lanes) {
    const key = select.value,
      { lo, hi } = stats[key],
      s = data.signals[key]
    if (lanes.find((l) => l.select.value === key).select !== select) continue
    for (let i = lo; i < hi; i++) {
      chunk += s.t[i].toFixed(6) + ',"' + key + '",' + s.v[i] + '\r\n'
      if (chunk.length > 1000000) {
        parts.push(chunk)
        chunk = ''
      }
    }
  }
  download([...parts, chunk], 'csv', 'text/csv')
}
$('report').onclick = () =>
  download(
    [
      JSON.stringify(
        {
          source: $('type').textContent,
          interval_seconds: [start, end],
          notes: data.notes,
          comparison:
            reference === null
              ? undefined
              : {
                  reference_s: reference,
                  cursor_s: cursor,
                  channels: plotted().map((key) => {
                    const a = reading(data.signals[key], reference),
                      b = reading(data.signals[key], cursor, start, end)
                    return { key, reference: a, current: b, delta: a && b ? b.v - a.v : null }
                  }),
                },
          summary,
          statistics: stats,
          events: data.events.filter((e) => e.t >= start && e.t <= end),
        },
        (key, v) => (key === 'lo' || key === 'hi' ? undefined : v),
        2
      ),
    ],
    'json',
    'application/json'
  )
function demo() {
  worker?.terminate()
  job++
  const log = Flight.csv(demoCSV())
  // Illustrative placement near Kitty Hawk. These are not measured GNSS fixes.
  log.geoPath = log.path.map((p) => ({
    t: p.t,
    lat: 36.013 + p.n / 111195,
    lon: -75.674 + p.e / (111195 * Math.cos((36.013 * Math.PI) / 180)),
  }))
  show(log, 'Kitty Hawk survey', true)
}
function loadFile(file, transfer = null) {
  if (!file || document.querySelector('dialog[open]')) return
  const id = ++job
  worker?.terminate()
  pause()
  const binary = /\.(ulg|ulog|bin)$/i.test(file.name)
  const fail = (msg) => {
    if (id === job && transfer) return transferError(msg)
    if (id === job) $('notice').textContent = 'Log not loaded. ' + msg + ' Previous view retained.'
  }
  if (!binary && !/\.(csv|tsv)$/i.test(file.name))
    return fail('Choose CSV, PX4 ULog or ArduPilot BIN.')
  if (file.size > (binary ? 128 : 48) * 1024 * 1024)
    return fail('Limit is 128 MiB for binary logs or 48 MiB for CSV.')
  $('notice').textContent = 'Reading locally…'
  function done(result) {
    if (id !== job) return
    worker?.terminate()
    if (result.error) fail(result.error)
    else {
      for (const dlg of document.querySelectorAll('dialog[open]')) if (dlg.id !== 'lab') dlg.close()
      if (transfer) {
        if (DeviceProfile.locked) return
        document.querySelector('main').inert = false
        document.querySelector('main').removeAttribute('aria-busy')
        showTransfer(result, transfer)
      } else show(result, file.name)
    }
  }
  if (location.protocol === 'file:' || !window.Worker) {
    file
      .arrayBuffer()
      .then((buf) => done(binary ? Flight.binary(buf) : Flight.csv(new TextDecoder().decode(buf))))
      .catch((e) => fail(e.message))
  } else {
    worker = new Worker('reader.js?v=67')
    worker.onmessage = (e) => done(e.data)
    worker.onerror = () => {
      if (id === job) worker.terminate()
      fail('Reader unavailable. Try reloading the page.')
    }
    worker.postMessage({ file, binary })
  }
}
$('demo').onclick = demo
$('open').onclick = () => $('file').click()
$('file').onchange = (e) => {
  loadFile(e.target.files[0])
  e.target.value = ''
}
window.ondragover = (e) => {
  e.preventDefault()
  document.body.classList.add('drop')
}
window.ondragleave = () => document.body.classList.remove('drop')
window.ondrop = (e) => {
  e.preventDefault()
  window.ondragleave()
  loadFile(e.dataTransfer.files[0])
}

function modal(id) {
  pause()
  $(id).showModal()
}
for (const button of document.querySelectorAll('[data-close]')) {
  button.onclick = () => button.closest('dialog').close()
}
$('help').onclick = () => modal('guide')
$('preset').onchange = () => plot(groups.get($('preset').value), $('preset').value)
$('pin').onclick = () => {
  pause()
  reference = reference === null ? cursor : null
  paint()
}
$('channels').onclick = () => {
  chosen = new Set(plotted())
  $('query').value = ''
  refreshChoices()
  modal('picker')
  $('query').focus()
}
function refreshChoices() {
  const q = $('query').value.toLowerCase().trim()
  $('choices').replaceChildren()
  const matches = keys.filter((k) => k.toLowerCase().includes(q))
  if (!matches.length) node('p', 'No matching channels.', $('choices'))
  for (const k of matches) {
    const label = node('label', '', $('choices'))
    const toggle = node('input', '', label)
    toggle.type = 'checkbox'
    toggle.checked = chosen.has(k)
    label.append(document.createTextNode(k))
    node('small', stats[k].count.toLocaleString() + ' samples', label)
    toggle.onchange = () => {
      if (toggle.checked) chosen.add(k)
      else chosen.delete(k)
      updateChoices()
    }
  }
  updateChoices()
}
function updateChoices() {
  $('selected').textContent = chosen.size + ' of 6 selected'
  $('apply').disabled = !chosen.size
  for (const box of $('choices').querySelectorAll('input'))
    box.disabled = !box.checked && chosen.size >= 6
}
$('query').oninput = refreshChoices
$('apply').onclick = () => {
  $('picker').close()
  plot([...chosen])
}
$('rangeBtn').onclick = () => {
  $('bounds').textContent = 'Elapsed seconds from 0 to ' + data.duration + '.'
  $('from').value = start
  $('to').value = end
  $('to').setCustomValidity('')
  modal('windowDlg')
}
$('from').oninput = $('to').oninput = () => $('to').setCustomValidity('')
$('windowForm').onsubmit = (e) => {
  e.preventDefault()
  const a = $('from').valueAsNumber,
    b = $('to').valueAsNumber
  if (!(a >= 0 && b > a && a < data.duration && b <= data.duration)) {
    $('to').setCustomValidity('Enter a later end time within the recording.')
    $('to').reportValidity()
    return
  }
  $('windowDlg').close()
  windowTo(a, Math.min(b, data.duration))
}
for (const b of document.querySelectorAll('[data-width]')) {
  b.onclick = () => {
    $('windowDlg').close()
    center(Number(b.dataset.width))
  }
}
$('export').onclick = () => {
  const count = plotted().reduce((n, k) => n + stats[k].count, 0)
  $('summary').textContent = intervalLabel() + ' · ' + count.toLocaleString() + ' chart samples'
  $('fields').textContent = plotted().join(' / ')
  $('save').disabled = !count
  modal('exports')
}
$('print').onclick = () => {
  $('exports').close()
  window.print()
}
window.onbeforeprint = window.onafterprint = window.onresize
function transferError(message) {
  const main = document.querySelector('main')
  main.inert = false
  main.removeAttribute('aria-busy')
  demo()
  $('notice').textContent =
    'Recording could not open. ' +
    message +
    ' Showing the demo. Return to World or open the original CSV.'
}
function showTransfer(log, run) {
  show(log, run.name + ' · Simulated flight')
  $('type').textContent =
    'FlightTrace simulation / ' + Object.keys(log.signals).length + ' channels'
  const stop = log.events.findLast((e) =>
    /failure|surface|recorder full|atmosphere (?:speed limit|ceiling)|trainer limit/i.test(e.label)
  )
  const rows = Object.values(log.signals).reduce((best, s) => Math.max(best, s.t.length), 0)
  $('recordingDetails').hidden = false
  $('recordingRange').textContent =
    rows.toLocaleString() +
    ' samples · ' +
    stamp(0) +
    ' to ' +
    stamp(log.duration) +
    (run.file ? ' · Temporary copy, 2 h from transfer' : ' · This tab')
  $('terminalEvent').hidden = !stop
  if (stop) {
    $('terminalEvent').textContent = stop.label + ' · ' + stamp(stop.t)
    $('terminalEvent').onclick = () => goEvent(stop)
  }
  $('originalCSV').onclick = () =>
    download([run.file || run.csv], 'csv', 'text/csv', 'flighttrace-full-run.csv')
}
async function initialLog() {
  if (location.hash.startsWith('#recording=')) {
    // Initialize chart handlers under a disabled workspace. Never show a
    // successful handoff until the complete transfer has been decoded.
    const main = document.querySelector('main')
    main.inert = true
    main.setAttribute('aria-busy', 'true')
    demo()
    $('notice').textContent = 'Opening World recording on this device…'
    const requested = job
    try {
      const run = await FlightRecording.loadCSV(location.hash.slice('#recording='.length))
      if (requested === job && !DeviceProfile.locked) loadFile(run.file, run)
    } catch {
      if (requested === job && !DeviceProfile.locked)
        transferError('The temporary copy is unavailable in this tab.')
    }
    return
  }
  if (location.hash !== '#run') return demo()
  try {
    const run = JSON.parse(sessionStorage.getItem(DeviceProfile.scope('swort.flighttrace.review')))
    if (!run?.csv) throw Error('Run unavailable in this tab')
    const recording = Flight.csv(run.csv)
    showTransfer(recording, run)
  } catch (err) {
    demo()
    $('notice').textContent =
      err.message + '. Showing the example. Return to Flight to send your run again.'
  }
}
DeviceProfile.ready.then(() => {
  if (!DeviceProfile.locked) initialLog()
})
