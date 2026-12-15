'use strict'
const ft = 1 / 0.3048,
  kt = 3600 / 1852
const conversions = {
  height: ft,
  speed: kt,
  east: kt,
  north: kt,
  h: ft,
  v: kt,
  agl: ft,
  climb: ft * 60,
}
let aviation = false
// Preserve the exact SI value when toggling through a rounded display.
function setInput(key, value) {
  const el = inputs[key],
    factor = aviation ? conversions[key] : 1
  el.value = value === '' ? '' : factor ? Number((+value * factor).toFixed(2)) : value
  el.dataset.rendered = el.value
  el.dataset.si = value
}
function siInput(key) {
  const el = inputs[key]
  if (!aviation || !conversions[key] || !el.value) return el.value
  if (el.dataset.rendered === el.value) return el.dataset.si
  return String(el.valueAsNumber / conversions[key])
}
function units(next) {
  const values = Object.fromEntries(Object.keys(inputs).map((k) => [k, siInput(k)]))
  aviation = next
  $('units').textContent = next ? 'kt · ft' : 'm/s · m'
  $('units').setAttribute('aria-pressed', String(next))
  const label = (k, name) =>
    next && conversions[k]
      ? name.split(' · ')[0] +
        ' · ' +
        (conversions[k] === kt ? 'kt' : k === 'climb' ? 'ft/min' : 'ft')
      : name
  for (const [, ...list] of fields)
    for (const [k, name] of list) {
      if (!conversions[k]) continue
      const el = inputs[k]
      el.parentNode.firstChild.textContent = label(k, name)
      ;[el.min, el.max] = Aero.limits[k].map((n) => n * (next ? conversions[k] : 1))
      el.step = 'any'
      setInput(k, values[k])
    }
  for (const opt of $('channel').options) opt.textContent = label(opt.value, channels[opt.value])
  dirty = true
}
const chartLeft = 66,
  chartRight = 16
// Shared display palette for canvases. CSS uses the same values as custom properties.
const palette = {
  accent: '#e0e0df',
  reference: '#f0883e',
  ok: '#3fb950',
  warn: '#d29922',
  error: '#f85149',
}
// Display rounding only. Exports keep full precision.
function sig(v, digits = 4) {
  if (!Number.isFinite(v)) return String(v)
  if (Math.abs(v) < 1e-12) return '0'
  const a = Math.abs(v)
  return a >= 1e6 || a < 1e-4 ? v.toExponential(digits - 1) : String(Number(v.toPrecision(digits)))
}
const prefixes = [
  [1e6, 'M'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'µ'],
  [1e-9, 'n'],
]
const scalable = new Set(['A', 'V', 'W', 'J', 'm', 's', 'm/s', 'Ω', 'F', 'H'])
// Engineering notation: 0.223014 A reads 223 mA, 0.178444 m reads 178.4 mm.
function eng(v, unit = '', digits = 4) {
  if (!Number.isFinite(v)) return String(v)
  if (!scalable.has(unit)) return sig(v, digits) + (unit && unit !== 'ratio' ? ' ' + unit : '')
  const a = Math.abs(v)
  if (a < 1e-12) return '0 ' + unit
  const [scale, prefix] = prefixes.find(([f]) => a >= f) || prefixes.at(-1)
  return Number((v / scale).toPrecision(digits)) + ' ' + prefix + unit
}
// Round axis steps of 1, 2 or 5 times a power of ten.
function ticksFor(lo, hi, count) {
  const raw = (hi - lo) / Math.max(1, count),
    power = 10 ** Math.floor(Math.log10(raw)),
    step = [1, 2, 5, 10].find((m) => m * power >= raw) * power
  const list = []
  for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step)
    list.push(Math.abs(v) < step * 1e-9 ? 0 : v)
  const decimals = Math.max(0, Math.min(8, -Math.floor(Math.log10(step) + 1e-9)))
  const big = Math.max(Math.abs(lo), Math.abs(hi))
  return {
    list,
    text: (v) => (big >= 1e6 || step < 1e-8 ? v.toExponential(2) : v.toFixed(decimals)),
  }
}
const traceColors = ['#e0e0df', '#f0883e', '#3fb950', '#db61a2', '#e3b341', '#a371f7']
// Measurement cursors per canvas id. Shift click places A, then B, then starts again.
const plotState = new Map()
const Plot = {
  state(id) {
    if (!plotState.has(id)) plotState.set(id, { a: null, b: null, hover: null, args: null })
    return plotState.get(id)
  },
  redraw(id) {
    const s = plotState.get(id)
    if (s?.args) graph(...s.args)
  },
  place(id, t, which) {
    const s = Plot.state(id)
    if (which) s[which] = t
    else if (s.a == null || s.b != null) {
      s.a = t
      s.b = null
    } else s.b = t
    Plot.redraw(id)
  },
  clear(id) {
    const s = Plot.state(id)
    s.a = s.b = null
    Plot.redraw(id)
  },
}
function nearest(rows, t) {
  let a = 0,
    b = rows.length - 1
  while (a < b) {
    const m = (a + b) >> 1
    if (rows[m].t < t) a = m + 1
    else b = m
  }
  return a && t - rows[a - 1].t < rows[a].t - t ? rows[a - 1] : rows[a]
}
// lines: row arrays that share the key y. The first is the active run, later ones are references.
// options.series: [{ key, label, color }] adds traces of other keys from the first row array.
// options.limits: [{ value, label, side: 'above' | 'below' }] draws a dashed threshold and
// shades the side that exceeds it. options.bands: [[t0, t1]] shades flagged time spans.
function graph(c, w, h, lines, x, y, minX, maxX, mark, factor = 1, options = {}) {
  if (!w || !h) return
  const el = c.canvas,
    live = el.isConnected && x === 't' && el.id
  const title =
    options.label || (el.id === 'plot' ? $('channel').selectedOptions[0].textContent : y)
  const paper = el.id === 'powerGraph'
  const traces = lines.map((rows, i) => ({
    rows,
    key: y,
    color: i ? palette.reference : paper ? '#125749' : palette.accent,
    dash: i > 0,
    label: i ? options.referenceLabel || 'Reference' : title,
  }))
  for (const [i, s] of (options.series || []).entries())
    traces.push({
      rows: lines[0],
      key: s.key,
      color: s.color || traceColors[(i + 1) % traceColors.length],
      label: s.label || s.key,
    })
  let lo = Infinity,
    hi = -Infinity
  for (const { rows, key } of traces)
    for (const r of rows) {
      const value = r[key] * factor
      if (Number.isFinite(value)) {
        lo = Math.min(lo, value)
        hi = Math.max(hi, value)
      }
    }
  if (!Number.isFinite(lo)) return
  const limits = (options.limits || []).filter((l) => Number.isFinite(l.value))
  for (const l of limits) {
    lo = Math.min(lo, l.value * factor)
    hi = Math.max(hi, l.value * factor)
  }
  // A flat trace at zero still gets a readable axis.
  const pad = Math.max(hi === lo && !hi ? 1 : 1e-10, (hi - lo) * 0.13, Math.abs(hi) * 0.001)
  lo -= pad
  hi += pad
  const width = w - chartLeft - chartRight
  const X = (t) => chartLeft + (width * (t - minX)) / (maxX - minX || 1),
    // A legend needs its own strip above the plot area, clear of the top gridline.
    top = traces.length > 1 ? 26 : 15,
    Y = (v) => h - 23 - ((h - 23 - top) * (v - lo)) / (hi - lo)
  const compact = (v) => sig(v, 5)
  c.save()
  c.fillStyle = paper ? '#ffffff' : '#141414'
  c.fillRect(0, 0, w, h)
  c.font = '11px monospace'
  c.textAlign = 'right'
  const rows = ticksFor(lo, hi, h < 118 ? 3 : 5)
  for (const v of rows.list) {
    c.fillStyle = paper ? '#343a3e' : '#ccc'
    c.fillText(rows.text(v), chartLeft - 8, Y(v) + 3, chartLeft - 11)
    c.fillStyle = paper ? '#dae0e2' : '#ffffff20'
    c.fillRect(chartLeft, Y(v), width, 1)
  }
  c.fillStyle = paper ? '#343a3e' : '#aaa'
  c.textAlign = 'center'
  const columns = ticksFor(minX, maxX, Math.min(6, Math.max(1, Math.floor(width / 90))))
  for (const t of columns.list)
    c.fillText(
      columns.text(t) + (x === 't' ? ' s' : ' m/s'),
      clamp(X(t), chartLeft + 14, w - 30),
      h - 5,
      64
    )
  c.fillStyle = palette.warn + '2e'
  for (const [a, b] of options.bands || []) c.fillRect(X(a), 8, Math.max(1, X(b) - X(a)), h - 31)
  for (const l of limits) {
    const y0 = Y(l.value * factor)
    c.fillStyle = palette.error + '1f'
    if (l.side === 'below') c.fillRect(chartLeft, y0, width, h - 23 - y0)
    else c.fillRect(chartLeft, 8, width, Math.max(0, y0 - 8))
    c.strokeStyle = palette.error
    c.lineWidth = 1
    c.setLineDash([6, 4])
    c.beginPath()
    c.moveTo(chartLeft, y0)
    c.lineTo(chartLeft + width, y0)
    c.stroke()
    c.setLineDash([])
    c.fillStyle = palette.error
    c.textAlign = 'right'
    c.fillText(l.label, chartLeft + width - 4, y0 + (l.side === 'below' ? 13 : -5))
  }
  c.lineJoin = c.lineCap = 'round'
  for (const [i, trace] of traces.entries()) {
    c.beginPath()
    c.fillStyle = c.strokeStyle = trace.color
    c.lineWidth = 1.6
    c.setLineDash(trace.dash ? [5, 4] : [])
    const points = trace.rows
    if (points.length > width * 4) {
      // Long recordings: draw the lowest and highest sample in each pixel column, which looks
      // the same as drawing every sample and costs far less.
      let column = null,
        min = 0,
        max = 0,
        last = 0
      const flush = () => {
        if (column == null) return
        c.lineTo(column, Y(min))
        if (max !== min) c.lineTo(column, Y(max))
        if (last !== max) c.lineTo(column, Y(last))
      }
      for (const r of points) {
        const v = r[trace.key] * factor
        if (!Number.isFinite(v)) continue
        const px = Math.round(X(r[x]))
        if (px !== column) {
          flush()
          column = px
          min = max = v
        } else {
          if (v < min) min = v
          if (v > max) max = v
        }
        last = v
      }
      flush()
    } else for (const r of points) c.lineTo(X(r[x]), Y(r[trace.key] * factor))
    c.stroke()
    if (!i && traces.length === 1 && points.length > 1 && x === 't') {
      // A soft fill under a lone trace makes its shape readable at a glance.
      c.lineTo(X(points.at(-1)[x]), h - 23)
      c.lineTo(X(points[0][x]), h - 23)
      const fade = c.createLinearGradient(0, 8, 0, h - 23)
      fade.addColorStop(0, trace.color + '30')
      fade.addColorStop(1, trace.color + '00')
      c.fillStyle = fade
      c.fill()
      c.fillStyle = trace.color
    }
    if (trace.rows.length === 1) {
      c.beginPath()
      c.arc(X(trace.rows[0][x]), Y(trace.rows[0][trace.key] * factor), 3, 0, 7)
      c.fill()
    }
  }
  c.setLineDash([])
  if (traces.length > 1) {
    // Legend: one swatch and name per trace, left to right above the plot area.
    c.textAlign = 'left'
    let left = chartLeft + 8
    for (const trace of traces) {
      const name = trace.label.length > 22 ? trace.label.slice(0, 21) + '…' : trace.label
      c.fillStyle = trace.color
      c.fillRect(left, 5, 12, 3)
      c.fillStyle = '#ddd'
      c.fillText(name, left + 17, 11)
      left += 30 + c.measureText(name).width
      if (left > w - 120) break
    }
  }
  if (mark != null) {
    c.fillStyle = paper ? '#222222' : '#fff'
    c.fillRect(X(mark), 8, 1, h - 31)
  }
  const state = live ? Plot.state(el.id) : null
  if (state) {
    state.args = [c, w, h, lines, x, y, minX, maxX, mark, factor, options]
    const inside = (t) => t != null && t >= minX && t <= maxX
    if (inside(state.hover)) {
      // Hover: a hairline and a dot on each trace at the sample the tooltip reads.
      c.fillStyle = paper ? '#657575' : '#ffffff40'
      c.fillRect(Math.round(X(state.hover)), 8, 1, h - 31)
      for (const trace of traces) {
        if (!trace.rows.length || (trace.dash && state.hover > trace.rows.at(-1).t)) continue
        const r = nearest(trace.rows, state.hover),
          v = r[trace.key] * factor
        if (!Number.isFinite(v)) continue
        c.beginPath()
        c.arc(X(r.t), Y(v), 3.5, 0, 7)
        c.fillStyle = paper ? '#ffffff' : '#141414'
        c.fill()
        c.lineWidth = 1.6
        c.strokeStyle = trace.color
        c.stroke()
      }
    }
    for (const [name, t] of [
      ['A', state.a],
      ['B', state.b],
    ]) {
      if (!inside(t)) continue
      c.fillStyle = palette.warn
      c.fillRect(X(t), 14, 1, h - 37)
      c.fillRect(X(t) - 7, 14, 14, 13)
      c.fillStyle = '#111'
      c.textAlign = 'center'
      c.fillText(name, X(t), 24)
    }
    if (inside(state.a) && inside(state.b) && traces[0].rows.length) {
      const first = traces[0],
        ra = nearest(first.rows, state.a),
        rb = nearest(first.rows, state.b),
        dt = rb.t - ra.t
      const text = [
        'Δt ' + eng(dt, 's'),
        'Δ ' + sig((rb[first.key] - ra[first.key]) * factor, 5),
        dt ? '1/Δt ' + sig(1 / Math.abs(dt)) + ' Hz' : '',
      ]
        .filter(Boolean)
        .join('    ')
      c.textAlign = 'right'
      const box = c.measureText(text).width + 16
      c.fillStyle = '#000c'
      c.fillRect(w - chartRight - box, h - 46, box, 18)
      c.fillStyle = palette.warn
      c.fillText(text, w - chartRight - 8, h - 33)
    }
  }
  c.restore()
  if (!live) return
  const tip = $('chartTip')
  const timeAt = (e) => minX + clamp((e.offsetX - chartLeft) / width, 0, 1) * (maxX - minX)
  if (!el.dataset.cursors) {
    el.dataset.cursors = 'true'
    el.addEventListener('click', (e) => {
      const s = Plot.state(el.id)
      if (e.shiftKey && s.hover != null) Plot.place(el.id, s.hover)
    })
  }
  // One repaint per frame at most, however fast the pointer events arrive.
  const repaint = () => {
    if (state.frame) return
    state.frame = requestAnimationFrame(() => {
      state.frame = 0
      Plot.redraw(el.id)
    })
  }
  el.onpointerleave = () => {
    tip.hidden = true
    state.hover = null
    repaint()
  }
  el.onpointermove = (e) => {
    const t = timeAt(e)
    state.hover = t
    repaint()
    const readings = []
    for (const trace of traces) {
      const line = trace.rows
      if (!line.length || (trace.dash && t > line.at(-1).t)) continue
      const r = nearest(line, t)
      readings.push(
        (traces.length > 1 ? trace.label + '  ' : '') +
          compact(r.t) +
          ' s   ' +
          compact(r[trace.key] * factor)
      )
    }
    tip.textContent = (traces.length > 1 ? '' : title + '\n') + readings.join('\n')
    tip.hidden = false
    tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 6, e.clientX + 12)) + 'px'
    tip.style.top = Math.max(4, e.clientY - tip.offsetHeight - 12) + 'px'
  }
}
