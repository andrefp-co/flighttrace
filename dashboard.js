'use strict'
const el = (id) => document.getElementById(id)
const record = el('record'),
  method = el('method'),
  scrub = el('scrub'),
  canvas = el('chart')
const rows = alfa.records
const names = {
  learned: 'Extra Trees',
  prior: 'Clip ending only',
  picks: 'Isolation Forest',
  changes: 'Median shifts',
  fusion: 'Shifts + rarity',
}
for (const [key, name] of Object.entries(names)) {
  method.add(new Option(name + ' · ' + alfa.totals[key].hits + '/36', key))
}
for (const [i, r] of rows.entries()) {
  record.add(
    new Option(
      String(i + 1).padStart(2, '0') +
        '   ' +
        r.id
          .slice(20)
          .replace(/^[0-9]_/, '')
          .replaceAll('_', ' ') +
        ' · ' +
        r.id.slice(0, 10),
      i
    )
  )
}
for (const k of ['learned', 'prior', 'picks']) {
  const div = document.createElement('div'),
    b = document.createElement('b')
  b.textContent = alfa.totals[k].hits + ' / 36'
  div.append(b, names[k] + ' · ' + Math.round((100 * alfa.totals[k].hits) / 36) + '%')
  el('stats').append(div)
}
let r, points
function seek(t) {
  scrub.value = t
  draw()
}
function draw() {
  const w = canvas.clientWidth,
    h = 318,
    d = window.devicePixelRatio || 1
  canvas.width = w * d
  canvas.height = h * d
  const c = canvas.getContext('2d')
  c.scale(d, d)
  const t = r.trace[0],
    now = +scrub.value,
    x = (v) => 6 + ((w - 12) * v) / r.end
  let idx = 0
  while (idx < t.length - 1 && t[idx + 1] <= now) idx++
  el('out').textContent = now.toFixed(2) + ' s / ' + r.end.toFixed(2) + ' s'
  c.font = '12px monospace'
  if (r.onset != null) {
    c.fillStyle = '#d2992238'
    c.fillRect(x(r.onset - 2), 0, x(4) - 6, 291)
  }
  function line(time, color) {
    c.fillStyle = color
    c.fillRect(x(time), 0, 1, 291)
  }
  for (let j = 0; j <= 4; j++) {
    const time = (r.end * j) / 4
    line(time, '#2a2a2a')
    c.textAlign = j === 0 ? 'left' : j === 4 ? 'right' : 'center'
    c.fillStyle = '#aaa'
    c.fillText(time.toFixed(1) + 's', x(time), 310)
  }
  points.forEach((t) => line(t, '#3fb950'))
  if (r.onset != null) line(r.onset, '#d29922')
  line(now, '#fff')
  const readings = [now.toFixed(2) + ' seconds']
  r.trace.slice(1).forEach((a, j) => {
    const top = 74 * j,
      lo = a.reduce((m, v) => Math.min(m, v), Infinity),
      hi = a.reduce((m, v) => Math.max(m, v), -Infinity)
    const y = (v) => top + 65 - (40 * (v - lo)) / (hi - lo || 1)
    c.fillStyle = '#eee'
    c.textAlign = 'left'
    const signal = ['Airspeed', 'Ground speed', 'Throttle', 'Climb'][j]
    const value = j === 2 ? (a[idx] * 100).toFixed(1) + '%' : a[idx].toFixed(2) + ' m/s'
    readings.push(signal + ' ' + value)
    c.fillText(signal, 6, top + 15)
    c.textAlign = 'right'
    c.fillText(value, w - 6, top + 15)
    c.strokeStyle = ['#969696', '#f0883e', '#db61a2', '#e3b341'][j]
    c.lineWidth = 1.5
    c.beginPath()
    for (let i = 0; i < t.length; i++) c.lineTo(x(t[i]), y(a[i]))
    c.stroke()
    c.beginPath()
    c.arc(x(t[idx]), y(a[idx]), 3, 0, 2 * Math.PI)
    c.fill()
  })
  scrub.setAttribute('aria-valuetext', readings.join(', '))
}
function update() {
  r = rows[+record.value]
  method.disabled = !!r.scores
  if (r.scores) method.value = 'learned'
  points = r[method.value]
  scrub.max = r.end
  el('positions').replaceChildren()
  function mark(label, t, cls = '') {
    const b = document.createElement('button')
    b.textContent = label + '  ' + t.toFixed(2) + ' s'
    b.className = cls
    b.setAttribute(
      'aria-label',
      'Jump to ' +
        (cls === 'ref' ? 'recorded fault status' : 'model pick ' + label) +
        ' at ' +
        t.toFixed(2) +
        ' seconds'
    )
    b.onclick = () => seek(t)
    el('positions').append(b)
  }
  points.forEach((t, i) => mark('#' + (i + 1), t))
  if (r.onset != null) mark('Status', r.onset, 'ref')
  const distance = Math.min(...points.map((t) => Math.abs(t - r.onset)))
  // The verdict is written out and coloured, never colour alone.
  el('detail').dataset.state =
    r.scores || r.onset == null || !points.length ? '' : distance <= 2 ? 'ok' : 'error'
  el('detail').textContent = r.scores
    ? 'Local CSV · Full model. Picks are ranked suggestions without a reference label.'
    : r.onset == null
      ? 'No recorded failure. Rankings can appear even in ordinary flight.'
      : !points.length
        ? 'No eligible picks.'
        : (distance <= 2 ? 'Hit' : 'Miss') +
          ' · Closest pick is ' +
          distance.toFixed(2) +
          ' s from the first failure status. Each lane uses its own range. Values show the last sample at the cursor.'
  seek(points[0] ?? 0)
}
record.onchange = method.onchange = update
el('miss').onclick = () => {
  for (let i = 1; i <= rows.length; i++) {
    const k = (+record.value + i) % rows.length,
      d = rows[k]
    if (d.onset != null && d[method.value].every((t) => Math.abs(t - d.onset) > 2)) {
      record.value = k
      update()
      return
    }
  }
}
scrub.oninput = draw
canvas.onpointerdown = (e) => seek(((e.offsetX - 6) / (canvas.clientWidth - 12)) * r.end)
window.addEventListener('resize', draw)
el('file').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  try {
    if (file.size > 4000000) throw Error('CSV limit is 4 MB.')
    const local = reviewHUD(await file.text(), onsetModel)
    if (rows.length === 46) record.add(new Option('Local CSV', 46))
    rows[46] = local
    record.value = '46'
    update()
    el('error').textContent = 'Loaded locally. Scroll up to inspect the three picks.'
  } catch (err) {
    el('error').textContent = err.message
  }
}
update()

let active = 'ordered'
function compare() {
  const key = el('split').value
  el('bars').replaceChildren()
  for (const [id, label] of Object.entries({
    global: 'Global summaries',
    sorted: 'Sorted bins',
    ordered: 'Ordered bins',
  })) {
    const score = nasa[id][key].macroF1
    const b = document.createElement('button'),
      v = document.createElement('strong'),
      bar = document.createElement('i')
    b.setAttribute('aria-pressed', id === active)
    bar.style.width = 100 * score + '%'
    v.textContent = score.toFixed(3)
    b.setAttribute('aria-label', label + ', macro F1 ' + v.textContent + ', show confusion matrix')
    b.append(label, v, bar)
    b.onclick = () => {
      active = id
      compare()
      el('bars').children[['global', 'sorted', 'ordered'].indexOf(id)].focus()
    }
    el('bars').append(b)
  }
  const m = nasa[active][key],
    labels = ['Normal', 'Speed ↑', 'Path ↑', 'Late flap']
  el('metrics').textContent =
    'Accuracy ' +
    (100 * m.accuracy).toFixed(2) +
    '% · Balanced ' +
    (100 * m.balanced).toFixed(2) +
    '%'
  const matrix = el('matrix')
  matrix.replaceChildren()
  function heading(row, value) {
    const th = document.createElement('th')
    th.textContent = value
    row.append(th)
  }
  const top = matrix.insertRow()
  for (const label of ['', ...labels]) heading(top, label)
  m.matrix.forEach((counts, i) => {
    const tr = matrix.insertRow(),
      total = counts.reduce((a, b) => a + b)
    heading(tr, labels[i])
    counts.forEach((n, j) => {
      const td = tr.insertCell()
      td.textContent = n.toLocaleString('en-US')
      // Correct cells tint blue, confusions tint red, both scaled by the row share.
      td.style.background =
        'rgba(' + (i === j ? '76,154,255' : '248,81,73') + ',' + (0.03 + (0.5 * n) / total) + ')'
      td.title = ((100 * n) / total).toFixed(2) + '% of row'
    })
  })
  el('warning').textContent =
    key === 'stress'
      ? 'Group 657 has 2,237 Speed High labels. This model recovers ' +
        m.matrix[1][1] +
        ' of them. The cause of the shift is unresolved.'
      : 'The diagonal shows correct classifications. Other cells show errors. Shading is relative to the actual class. Sorted bins remove the order of eight 20-second averages within each signal.'
}
el('split').onchange = compare
compare()
