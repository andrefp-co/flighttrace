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
  accent: '#4c9aff',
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
// options.limits: [{ value, label, side: 'above' | 'below' }] draws a dashed threshold and
// shades the side that exceeds it. options.bands: [[t0, t1]] shades flagged time spans.
function graph(c, w, h, lines, x, y, minX, maxX, mark, factor = 1, options = {}) {
  if (!w || !h) return
  let lo = Infinity,
    hi = -Infinity
  for (const series of lines)
    for (const r of series) {
      const value = r[y] * factor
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
    Y = (v) => h - 23 - ((h - 38) * (v - lo)) / (hi - lo)
  const compact = (v) => sig(v, 5)
  c.save()
  c.fillStyle = '#141414'
  c.fillRect(0, 0, w, h)
  c.font = '11px monospace'
  c.textAlign = 'right'
  const rows = ticksFor(lo, hi, h < 118 ? 3 : 5)
  for (const v of rows.list) {
    c.fillStyle = '#ccc'
    c.fillText(rows.text(v), chartLeft - 8, Y(v) + 3, chartLeft - 11)
    c.fillStyle = '#ffffff20'
    c.fillRect(chartLeft, Y(v), width, 1)
  }
  c.fillStyle = '#aaa'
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
  lines.forEach((line, i) => {
    c.beginPath()
    c.fillStyle = c.strokeStyle = i ? palette.reference : palette.accent
    c.lineWidth = 1.6
    c.setLineDash(i ? [5, 4] : [])
    for (const r of line) c.lineTo(X(r[x]), Y(r[y] * factor))
    c.stroke()
    if (line.length === 1) {
      c.beginPath()
      c.arc(X(line[0][x]), Y(line[0][y] * factor), 3, 0, 7)
      c.fill()
    }
  })
  if (mark != null) {
    c.fillStyle = '#fff'
    c.fillRect(X(mark), 8, 1, h - 31)
  }
  c.restore()
  const el = c.canvas
  if (!el.isConnected || x !== 't') return
  const tip = $('chartTip')
  el.onpointerleave = () => (tip.hidden = true)
  el.onpointermove = (e) => {
    const t = minX + clamp((e.offsetX - chartLeft) / width, 0, 1) * (maxX - minX)
    const label = el.id === 'plot' ? $('channel').selectedOptions[0].textContent : y
    const readings = []
    for (const [i, line] of lines.entries()) {
      if (!line.length || (i && t > line.at(-1).t)) continue
      let a = 0,
        b = line.length - 1
      while (a < b) {
        const m = (a + b) >> 1
        if (line[m].t < t) a = m + 1
        else b = m
      }
      const r = a && t - line[a - 1].t < line[a].t - t ? line[a - 1] : line[a]
      readings.push((i ? 'Reference  ' : '') + compact(r.t) + ' s   ' + compact(r[y] * factor))
    }
    tip.textContent = label + '\n' + readings.join('\n')
    tip.hidden = false
    tip.style.left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 6, e.clientX + 12)) + 'px'
    tip.style.top = Math.max(4, e.clientY - tip.offsetHeight - 12) + 'px'
  }
}
