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
function graph(c, w, h, lines, x, y, minX, maxX, mark, factor = 1) {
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
  const pad = Math.max(1e-10, (hi - lo) * 0.13, Math.abs(hi) * 0.001)
  lo -= pad
  hi += pad
  const width = w - chartLeft - chartRight
  const X = (t) => chartLeft + (width * (t - minX)) / (maxX - minX || 1),
    Y = (v) => h - 23 - ((h - 38) * (v - lo)) / (hi - lo)
  const compact = (v) =>
    Math.abs(v) < 1e-10
      ? '0'
      : Math.abs(v) >= 1e6 || (Math.abs(v) > 0 && Math.abs(v) < 0.0001)
        ? v.toExponential(2)
        : Number(v.toPrecision(6)).toString()
  c.save()
  c.fillStyle = '#141414'
  c.fillRect(0, 0, w, h)
  c.font = '11px monospace'
  c.textAlign = 'right'
  const count = h < 118 ? 2 : 4
  for (let j = 0; j <= count; j++) {
    const v = lo + ((hi - lo) * j) / count
    c.fillStyle = '#ccc'
    c.fillText(compact(v), chartLeft - 8, Y(v) + 3, chartLeft - 11)
    c.fillStyle = '#ffffff20'
    c.fillRect(chartLeft, Y(v), width, 1)
  }
  c.fillStyle = '#aaa'
  c.textAlign = 'center'
  const ticks = Math.min(5, Math.max(1, Math.floor(width / 75)))
  for (let j = 0; j <= ticks; j++) {
    const t = minX + ((maxX - minX) * j) / ticks
    c.fillText(compact(t) + (x === 't' ? 's' : ' m/s'), Math.min(w - 28, X(t)), h - 5, 56)
  }
  lines.forEach((line, i) => {
    c.beginPath()
    c.strokeStyle = i ? '#999' : '#fff'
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
    c.fillStyle = '#ddd'
    c.fillRect(X(mark), 8, 1, h - 27)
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
