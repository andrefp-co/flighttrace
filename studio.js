'use strict'
let activeStudio = false
const $ = (id) => document.getElementById(id)
const { rad, clamp } = Aero
const presets = [
  Aero.defaults,
  { mass: 520, span: 9.1, root: 1.51, taper: 0.75, power: 80, speed: 45 },
  { mass: 670, span: 17.6, root: 1.34, taper: 0.35, power: 70, cd0: 0.019, e: 0.9, speed: 39 },
]
const inputs = {},
  levers = {},
  held = new Set()
const channels = {
  h: 'Altitude · m',
  v: 'Airspeed · m/s',
  climb: 'Climb · m/s',
  n: 'Load · g',
  q: 'Dynamic pressure · Pa',
  lift: 'Lift · N',
  drag: 'Drag · N',
  cl: 'Lift coefficient',
  cd: 'Drag coefficient',
  thrust: 'Thrust · N',
  alpha: 'Angle of attack · °',
  bank: 'Bank · °',
  agl: 'Clearance · m',
}
let cameraCenter,
  p,
  rows = [],
  pin = null,
  index = 0,
  s,
  commands = {},
  faces,
  blueprintKey,
  view = 0,
  running = false,
  ready = false,
  dirty = true,
  hud = true
let replay = false,
  orbit = 0.49,
  elev = 0.24,
  zoom = 1,
  drag = null,
  tick = 0,
  last = 0,
  elapsed = 0
const fields = [
  [
    'Airframe',
    ['mass', 'Mass · kg'],
    ['span', 'Span · m'],
    ['root', 'Root chord · m'],
    ['taper', 'Taper ratio'],
    ['sweep', 'LE sweep · °'],
  ],
  [
    'Surface geometry',
    ['dihedral', 'Dihedral · °'],
    ['thickness', 'Thickness · %'],
    ['tailSpan', 'Tail span · m'],
  ],
  [
    'Initial conditions',
    ['height', 'Altitude MSL · m'],
    ['speed', 'Airspeed · m/s'],
    ['heading', 'Heading · °'],
    ['east', 'East wind · m/s'],
    ['north', 'North wind · m/s'],
  ],
  [
    'Aerodynamics & power',
    ['power', 'Shaft power · kW'],
    ['cd0', 'Zero-lift drag'],
    ['e', 'Oswald factor'],
    ['clmax', 'Peak lift coefficient'],
  ],
]
function add(parent, tag, text) {
  const el = document.createElement(tag)
  if (text != null) el.textContent = text
  parent.append(el)
  return el
}
for (const [title, ...list] of fields) {
  const box = add($('settings'), 'details')
  box.open = title === 'Airframe' || title === 'Initial conditions'
  add(box, 'summary', title)
  for (const [k, name] of list) {
    const input = (inputs[k] = add(add(box, 'label', name), 'input'))
    input.type = 'number'
    input.step = ['cd0'].includes(k)
      ? 0.001
      : ['e', 'root', 'taper', 'tailSpan'].includes(k)
        ? 0.01
        : 1
    ;[input.min, input.max] = Aero.limits[k]
    input.oninput = () => {
      $('preset').selectedIndex = 3
      previewSettings()
      dirty = true
    }
  }
}
for (const [k, name, min, max, unit] of [
  ['throttle', 'Power', 0, 100, '%'],
  ['alpha', 'AoA', -7, 23, '°'],
  ['bank', 'Bank', -65, 65, '°'],
]) {
  const label = add($('levers'), 'label')
  add(label, 'span', name)
  const range = add(label, 'input'),
    out = add(label, 'output')
  Object.assign(range, { type: 'range', min, max, step: 0.1 })
  levers[k] = { range, out, unit }
  range.oninput = () => {
    commands[k] = +range.value / (k === 'throttle' ? 100 : 1)
    sync()
    dirty = true
  }
}
function sync() {
  for (const [k, { range, out, unit }] of Object.entries(levers)) {
    range.value = commands[k] * (k === 'throttle' ? 100 : 1)
    const formatted = (+range.value).toFixed(k === 'throttle' ? 0 : 1) + unit
    if (out.value !== formatted) out.value = formatted
  }
}
for (const [key, label] of Object.entries(channels)) $('channel').add(new Option(label, key))
function canvas(id) {
  const el = $(id),
    w = el.clientWidth,
    h = el.clientHeight,
    d = Math.min(
      id === 'scene' ? 3 : 2,
      devicePixelRatio || 1,
      Math.sqrt(8000000 / Math.max(1, w * h))
    )
  if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) {
    el.width = Math.round(w * d)
    el.height = Math.round(h * d)
  }
  const ctx = el.getContext('2d')
  ctx.setTransform(d, 0, 0, d, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return [ctx, w, h]
}
function read(build) {
  const a = Aero.check(
    Object.fromEntries(
      Object.keys(inputs).map((k) => [k, siInput(k) === '' ? NaN : Number(siInput(k))])
    )
  )
  if (p?.assembly && $('preset').selectedIndex === 3) {
    const assembly = Assembly.build(p.assembly, a)
    if (build) build.faces = assembly.faces
    const metrics = Assembly.measure(assembly)
    a.geometry = Assembly.solve(metrics, a)
    a.assembly = p.assembly
    a.mass = metrics.mass
  }
  return a
}
function populate(a) {
  for (const k in inputs) setInput(k, a[k])
  previewSettings()
}
function previewSettings() {
  try {
    const built = {}
    const a = read(built),
      d = Aero.design(a),
      t = Aero.trim(a)
    if (
      !a.assembly &&
      $('preset').selectedIndex !== 0 &&
      Object.keys(inputs).every((k) => a[k] === Aero.defaults[k])
    )
      $('preset').selectedIndex = 0
    // Inspectors may open and close on every workspace switch. Only rasterize
    // a visible plan view. Never cache by reference for editable assemblies.
    const el = $('blueprint')
    const key =
      !a.assembly && JSON.stringify([a, el.clientWidth, el.clientHeight, devicePixelRatio])
    if (el.clientWidth && el.clientHeight && (!key || key !== blueprintKey)) {
      const preview = built.faces || Airframe.mesh(a)
      const [ctx, w, h] = canvas('blueprint')
      Airframe.draw(
        ctx,
        preview,
        w / 2,
        h * 0.54,
        Math.min((w * 0.86) / (a.geometry?.span || a.span), h / 8),
        0,
        Math.PI / 2,
        0,
        0,
        { center: a.assembly ? Assembly.bounds(preview).center : null, ortho: true }
      )
      blueprintKey = key
    }
    const spec = $('spec')
    for (const [i, [label, value]] of [
      ['Area · m²', d.area],
      ['Aspect', d.ar],
      ['Peak L/D', d.ld],
    ].entries()) {
      if (!spec.children[i]) add(add(spec, 'span', label), 'b')
      flightText(spec.children[i].lastChild, value.toFixed(2))
    }
    flightText($('error'), t.ok ? '' : 'Level trim unavailable. Check speed, mass and power.')
  } catch (e) {
    $('error').textContent = e.message
  }
}
function setRunning(value) {
  const stopped = running && !value
  replay = false
  running = value
  if (stopped) window.MoveCoach?.flight()
  elapsed = 0
  held.clear()
  $('play').textContent = running ? 'Ⅱ Pause' : '▷ Fly'
  dirty = true
}
function capture(state) {
  const a = Aero.loads(p, state),
    ground = Scenery.ground(state)
  return { ...state, ...a, agl: state.h - ground }
}
function seek(i) {
  boundary = false
  setRunning(false)
  index = clamp(i, 0, rows.length - 1)
  s = rows[index]
  commands = { alpha: s.alpha, bank: s.bank, throttle: s.throttle }
  sync()
}
function launch(a, record) {
  const initial = Aero.start(a)
  if (Scenery.ground(initial) >= initial.h) throw Error('Initial altitude is below terrain.')
  $('editActive').hidden = !a.assembly
  $('settings').children[0].hidden = $('settings').children[1].hidden = !!a.assembly
  $('preset').options[3].textContent = a.assembly
    ? 'CAD assembly · ' + a.assembly.length + ' parts'
    : 'Custom aircraft'
  p = { ...a }
  faces = p.assembly ? Assembly.build(p.assembly, p).faces : Airframe.mesh(p)
  rows = record || [capture(initial)]
  cameraCenter = p.assembly ? Assembly.bounds(faces).center : null
  seek(record ? record.length - 1 : 0)
  if (ready) Designer.flightStatus()
  $('error').textContent = ''
}
function apply() {
  try {
    launch(read())
    if (view === 3 || view === 4) setView(0)
  } catch (e) {
    $('error').textContent = e.message
  }
}
function start() {
  if (!ready) return false
  const reason = Aero.stop(s, Scenery.ground(s))
  if (reason || s.t >= 1800) {
    $('alert').textContent = 'Restart or scrub to an earlier time'
    return false
  }
  boundary = false
  rows.length = index + 1
  if (view >= 3) setView(0)
  setRunning(true)
  return true
}
function advance() {
  for (const [k, a, b, rate, min, max] of [
    ['bank', 'ArrowRight', 'ArrowLeft', 30, -65, 65],
    ['alpha', 'ArrowUp', 'ArrowDown', 4, -7, 23],
    ['throttle', 'KeyW', 'KeyS', 0.35, 0, 1],
  ]) {
    commands[k] = clamp(
      commands[k] + (Number(held.has(a)) - Number(held.has(b))) * rate * Aero.dt,
      min,
      max
    )
  }
  s = Aero.step(p, s, commands)
  const reason = Aero.stop(s, Scenery.ground(s))
  if (reason === 'Terrain boundary') {
    s = rows[index]
    setRunning(false)
    $('alert').textContent = reason
    boundary = true
    return
  }
  if (reason || s.t >= 1800 || s.t - rows[index].t >= 0.09999) {
    rows.push(capture(s))
    index++
    if (reason || s.t >= 1800) setRunning(false)
  }
}
let boundary = false,
  quality = 1,
  motionQuality = 1,
  qualityVotes = 0,
  soft = false
function trim() {
  const t = Aero.trim(p, s.h, s.v)
  if (!t.ok) {
    $('alert').textContent = 'No level trim at this speed'
    return
  }
  commands = { bank: 0, alpha: t.alpha, throttle: t.throttle }
  sync()
}
function setView(i) {
  if (typeof desk === 'function') desk(i === 3 ? 'model' : 'fly')
  if (i >= 3) setRunning(false)
  view = i
  orbit = i === 3 ? 2.48 : i === 0 ? 0.49 : 0
  elev = i === 3 ? 0.58 : 0.24
  zoom = 1
  dirty = true
  Array.from($('views').children).forEach((b, j) => b.setAttribute('aria-pressed', i === j))
}
Array.from($('views').children).forEach((b, i) => (b.onclick = () => setView(i)))
$('apply').onclick = apply
$('restore').onclick = () => {
  $('preset').selectedIndex = 0
  populate(Aero.defaults)
  apply()
}
$('preset').onchange = () => {
  populate({ ...Aero.defaults, ...presets[$('preset').selectedIndex] })
  apply()
}
$('restart').onclick = () => launch(p)
$('play').onclick = () => (running ? setRunning(false) : start())
$('trim').onclick = trim
$('turn').onclick = () => {
  const t = Aero.trim(p, s.h, s.v, commands.bank)
  if (!t.ok || t.alpha > 23) {
    $('alert').textContent = 'No trim at requested bank'
    return
  }
  commands.alpha = t.alpha
  commands.throttle = t.throttle
  sync()
}
$('batch').onclick = () => {
  if (start()) {
    for (let i = 0; i < 3000 && running; i++) advance()
    if (running && s.t > rows[index].t + 0.0001) {
      rows.push(capture(s))
      index++
    }
    setRunning(false)
    sync()
  }
}
$('pin').onclick = () => {
  pin = pin ? null : { p: { ...p }, rows: rows.slice() }
  dirty = true
}
$('time').oninput = (e) => seek(+e.target.value)
$('channel').onchange = () => (dirty = true)
$('plot').onclick = (e) =>
  seek(
    Math.round(
      clamp((e.offsetX - chartLeft) / ($('plot').clientWidth - chartLeft - chartRight), 0, 1) *
        Math.max(rows.length - 1, (pin?.rows.length || 0) - 1)
    )
  )
$('help').onclick = () => {
  setRunning(false)
  $('guide').showModal()
}
$('export').onclick = () => {
  setRunning(false)
  $('files').showModal()
}
$('hud').onclick = () => {
  hud = !hud
  $('hud').setAttribute('aria-pressed', hud)
  dirty = true
}
$('full').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen()
const display = $('display')
const flightTouches = new Map()
function flightDistance() {
  const [a, b] = flightTouches.values()
  return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))
}
display.onpointerdown = (e) => {
  if (flightTouches.size >= 2 || ![0, 2, 3].includes(view)) return
  flightTouches.set(e.pointerId, [e.clientX, e.clientY])
  drag = flightTouches.size === 2 ? [flightDistance(), zoom] : [e.clientX, e.clientY, orbit, elev]
  display.setPointerCapture(e.pointerId)
}
display.onpointermove = (e) => {
  if (!drag || !flightTouches.has(e.pointerId)) return
  flightTouches.set(e.pointerId, [e.clientX, e.clientY])
  if (flightTouches.size === 2) {
    zoom = clamp((drag[1] * flightDistance()) / drag[0], 0.55, view === 2 ? 18 : 1.85)
  } else if (view === 0 || view === 3) {
    orbit = drag[2] + (e.clientX - drag[0]) * 0.009
    elev = clamp(drag[3] + (e.clientY - drag[1]) * 0.005, 0.02, view === 3 ? 1.57 : 0.67)
  }
  dirty = true
}
display.onlostpointercapture =
  display.onpointercancel =
  display.onpointerup =
    (e) => {
      if (!flightTouches.delete(e.pointerId)) return
      const [remaining] = flightTouches.values()
      drag = remaining ? [...remaining, orbit, elev] : null
    }
display.ondblclick = () => setView(view)
display.onwheel = (e) => {
  if (view === 4) return
  e.preventDefault()
  zoom = clamp(zoom * Math.exp(-e.deltaY * 0.001), 0.55, view === 2 ? 18 : 1.85)
  dirty = true
}
window.onkeydown = (e) => {
  if (
    $('sim').hidden ||
    document.querySelector('dialog[open]') ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.matches('input[type=number],input[type=text],#projectName,select,textarea')
  )
    return
  if (
    ['Space', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyS', 'KeyT'].includes(
      e.code
    )
  ) {
    e.preventDefault()
    if (e.code === 'Space') {
      if (!e.repeat) replay ? setRunning(false) : $('play').click()
    } else if (e.code === 'KeyT') trim()
    else held.add(e.code)
  }
}
window.onkeyup = (e) => held.delete(e.code)
window.onblur = () => {
  held.clear()
  if (running || replay) setRunning(false)
}
window.onresize = () => {
  dirty = true
  previewSettings()
}
function time(t) {
  const n = Math.floor(t * 10 + 0.00001)
  return (
    String(Math.floor(n / 600)).padStart(2, '0') +
    ':' +
    ((n % 600) / 10).toFixed(1).padStart(4, '0')
  )
}
function heading(a) {
  return (((a / rad) % 360) + 360) % 360
}
function instrument(c, w, h) {
  c.save()
  c.shadowColor = '#000'
  c.shadowBlur = 4
  c.strokeStyle = 'white'
  c.fillStyle = 'white'
  c.textAlign = 'center'
  c.lineWidth = 1
  const cx = w / 2,
    cy = h * 0.45,
    hdg = heading(s.psi + orbit)
  // Keep the compass clear of the terrain credit, coordinates and speed tapes.
  const compact = w < 860,
    labelY = h < 250 && w > 640 ? 24 : compact ? 56 : 40,
    shortTapes = h < 286
  c.font = '12px monospace'
  c.beginPath()
  for (let i = Math.floor(hdg) - 30; i < hdg + 30; i++) {
    if (i % 5) continue
    const x = cx + (i - hdg) * Math.min(7, Math.max(4, w / 90))
    if (compact && Math.abs(x - cx) > Math.max(36, cx - 90)) continue
    c.moveTo(x, labelY + 16)
    c.lineTo(x, labelY + (i % 10 === 0 ? 6 : 11))
    if (i % 10 === 0) c.fillText(String((360 + i) % 360).padStart(3, '0'), x, labelY)
  }
  c.stroke()
  c.fillText('▼', cx, labelY + 30)
  for (const [left, value, unit, gap] of aviation
    ? [
        [true, s.v * kt, 'TAS kt', 10],
        [false, s.h * ft, 'MSL ft', 200],
      ]
    : [
        [true, s.v, 'TAS m/s', 5],
        [false, s.h, 'MSL m', 100],
      ]) {
    const x = left ? 49 : w - 49
    c.font = '11px monospace'
    c.fillText(unit, x, shortTapes ? cy - 25 : cy - 79)
    for (let i = -2; i <= 2; i++) {
      const v = (Math.floor(value / gap) + i) * gap,
        y = cy + ((value - v) * 29) / gap
      if (shortTapes || Math.abs(y - cy) < 17 || Math.abs(y - cy) > 68) continue
      c.fillText(v, x, y + 4)
      c.fillRect(x + (left ? 20 : -29), y, 9, 1)
    }
    c.fillStyle = '#111e'
    c.fillRect(x - 34, cy - 14, 68, 28)
    c.strokeRect(x - 34, cy - 14, 68, 28)
    c.fillStyle = 'white'
    c.font = 'bold 16px monospace'
    c.fillText(value.toFixed(left ? 1 : 0), x, cy + 6)
  }
  if (view === 1) {
    c.translate(cx, h / 2)
    c.rotate(-s.bank * rad)
    c.beginPath()
    c.arc(0, 0, 7, 0, Math.PI * 2)
    c.moveTo(-28, 0)
    c.lineTo(-7, 0)
    c.moveTo(7, 0)
    c.lineTo(28, 0)
    c.stroke()
  }
  c.restore()
}
$('replay').onclick = () => {
  if (replay) {
    setRunning(false)
    return
  }
  if (rows.length < 2) return
  if (view >= 3) setView(0)
  seek(index === rows.length - 1 ? 0 : index)
  replay = true
}
// Recorded rows are 0.1 s apart. Replay draws a state blended between two of them so the
// picture moves every frame. The stored rows are never changed.
function between(a, b, f) {
  const out = { ...a }
  for (const k in a)
    if (typeof a[k] === 'number' && typeof b[k] === 'number') out[k] = a[k] + (b[k] - a[k]) * f
  const turn = Math.atan2(Math.sin(b.psi - a.psi), Math.cos(b.psi - a.psi))
  out.psi = a.psi + turn * f
  return out
}
function render() {
  const recorded = s
  if (replay && index < rows.length - 1)
    s = between(s, rows[index + 1], clamp(elapsed / (rows[index + 1].t - s.t || 1), 0, 1))
  try {
    paint()
  } finally {
    s = recorded
  }
}
// Only update readouts that changed. Updating text unconditionally invalidates
// flex layout even when a frame changes only the camera.
function flightText(node, text) {
  if (node.textContent !== text) node.textContent = text
}
function paint() {
  if ($('replay').disabled !== rows.length < 2) $('replay').disabled = rows.length < 2
  flightText($('replay'), replay ? 'Stop' : 'Replay')
  const [c, w, h] = canvas('display'),
    a = Aero.loads(p, s)
  const [lon, lat] = Scenery.geo(s)
  flightText(
    $('coords'),
    view >= 3 ? '' : lat.toFixed(4) + '° N   ' + Math.abs(lon).toFixed(4) + '° W'
  )
  const layer =
    [
      'TETON RANGE',
      'FLIGHT PATH',
      'GROUND TRACK',
      'CONCEPT SURFACE',
      'LEVEL FLIGHT  /  LIFT TO DRAG',
    ][view] + (view <= 2 && Scenery.available() ? ' · USDA / USGS' : '')
  flightText($('tag'), view <= 2 && Scenery.outside(s) ? 'REGIONAL RELIEF · NOAA ETOPO1' : layer)
  const magnify = w < 700 ? 'Pinch to zoom' : 'Scroll to zoom'
  if (view !== 4)
    flightText(
      $('hint'),
      [
        'Drag to orbit  ·  ' + magnify,
        'T  Level trim   /   W S  Power',
        'North up  ·  ' + magnify,
        'Preview  /  Drag to orbit  ·  ' + magnify,
        '',
      ][view]
    )
  drawFlight(c, w, h)
  flightText(
    $('alert'),
    boundary
      ? 'Terrain boundary'
      : Aero.stop(s, Scenery.ground(s)) ||
          (s.t >= 1800
            ? '30 minute limit'
            : a.stall
              ? 'Beyond peak lift'
              : s.v < 15 || s.v > 120 || Math.abs(s.gamma) > 70 * rad
                ? 'Outside nominal range · approximate motion'
                : '')
  )
  const state = running ? 'Running' : replay ? 'Replay' : rows.length < 2 ? 'Ready' : 'Paused'
  const clock = $('clock')
  if (clock.dataset.phase !== state) clock.dataset.phase = state
  const stamp = time(s.t)
  if (clock.value !== stamp) clock.value = stamp
  const slider = $('time')
  if (+slider.max !== rows.length - 1) slider.max = rows.length - 1
  if (+slider.value !== index) slider.value = index
  if (slider.getAttribute('aria-valuetext') !== stamp) slider.setAttribute('aria-valuetext', stamp)
  flightText($('pin'), pin ? 'Unpin' : 'Pin run')
  flightText($('ref'), pin ? 'Reference' : '')
  const nums = aviation
    ? [
        ['TAS · kt', s.v * kt],
        ['MSL · ft', s.h * ft],
        ['AGL · ft', (s.h - Scenery.ground(s)) * ft],
        ['Climb · ft/min', a.climb * ft * 60],
        ['Heading · °', heading(s.psi)],
        ['Load · g', a.n],
      ]
    : [
        ['TAS · m/s', s.v],
        ['MSL · m', s.h],
        ['AGL · m', s.h - Scenery.ground(s)],
        ['Climb · m/s', a.climb],
        ['Heading · °', heading(s.psi)],
        ['Load · g', a.n],
      ]
  nums.forEach(([label, v], i) => {
    const el = $('numbers')
    if (!el.children[i]) add(add(el, 'span', label), 'b')
    flightText(el.children[i].firstChild, label)
    flightText(el.children[i].lastChild, v.toFixed(i === 3 || i === 5 ? 2 : 1))
  })
  const [ctx, pw, ph] = canvas('plot')
  if ($('reviewRun').disabled !== rows.length < 2) $('reviewRun').disabled = rows.length < 2
  const key = $('channel').value
  graph(
    ctx,
    pw,
    ph,
    pin ? [rows, pin.rows] : [rows],
    't',
    key,
    0,
    Math.max(1, rows.at(-1).t, pin?.rows.at(-1).t || 0),
    s.t,
    aviation ? conversions[key] || 1 : 1
  )
}
function loop(now) {
  if (replay) {
    const frameStart = s
    elapsed += Math.min(0.2, (now - last) / 1000) * parseFloat($('rate').value)
    while (index < rows.length - 1 && elapsed >= rows[index + 1].t - s.t) {
      elapsed -= rows[index + 1].t - s.t
      s = rows[++index]
    }
    if (s !== frameStart) {
      commands = { alpha: s.alpha, bank: s.bank, throttle: s.throttle }
      sync()
    }
    if (index === rows.length - 1) setRunning(false)
    dirty = true
  } else if (running) {
    elapsed += Math.min(0.2, (now - last) / 1000) * parseFloat($('rate').value)
    while (running && elapsed >= Aero.dt) {
      elapsed -= Aero.dt
      advance()
    }
    sync()
    dirty = true
  }
  if (ready && !$('sim').hidden) {
    if (dirty) {
      // While the picture moves, trade terrain resolution for frame rate, aiming near 60 fps.
      const moving = replay || running || now - tick < 200
      quality = moving && view !== 2 && view !== 4 ? motionQuality : 1
      const began = performance.now()
      render()
      const cost = performance.now() - began
      if (quality < 1 || moving) {
        // Require sustained load before reallocating large terrain buffers.
        qualityVotes =
          cost > 17 ? Math.min(0, qualityVotes) - 1 : cost < 10 ? Math.max(0, qualityVotes) + 1 : 0
        if (qualityVotes <= -3 || qualityVotes >= 14) {
          motionQuality = clamp(motionQuality + (qualityVotes < 0 ? -0.125 : 0.125), 0.5, 1)
          qualityVotes = 0
        }
      }
      soft = quality < 1
      dirty = false
      tick = now
    } else if (soft && now - tick > 160) {
      // The picture has stopped. Draw it once more at full resolution.
      quality = 1
      soft = false
      render()
      tick = now
    }
  }
  last = now
  requestAnimationFrame(loop)
}
function pack(run) {
  return {
    p: run.p,
    // Preserve the file format while avoiding ten temporary [key, value] pairs per sample.
    rows: run.rows.map(({ x, y, h, v, gamma, psi, alpha, bank, throttle, t }) => ({
      x,
      y,
      h,
      v,
      gamma,
      psi,
      alpha,
      bank,
      throttle,
      t,
    })),
  }
}
function unpack(run) {
  const params = {
    ...Aero.defaults,
    ...Object.fromEntries(
      Object.keys(inputs)
        .filter((k) => Object.hasOwn(run.p, k))
        .map((k) => [k, run.p[k]])
    ),
  }
  if (run.p.assembly) {
    params.assembly = Assembly.check(run.p.assembly)
    params.geometry = Assembly.solve(
      Assembly.measure(Assembly.build(params.assembly, params)),
      params
    )
  }
  Aero.start(params)
  if (!Array.isArray(run.rows) || !run.rows.length || run.rows.length > 20000)
    throw Error('Invalid run length')
  const clean = pack(run).rows
  let prior = -1
  for (const r of clean) {
    if (
      Object.keys(r).length !== 10 ||
      !Object.values(r).every(Number.isFinite) ||
      r.t <= prior ||
      r.t < 0 ||
      r.t > 1801 ||
      Math.abs(r.bank) > 65 ||
      r.throttle < 0 ||
      r.throttle > 1 ||
      Math.abs(r.alpha) > 25 ||
      Math.abs(r.gamma) > Math.PI ||
      Math.abs(r.x) > 500000 ||
      Math.abs(r.y) > 500000 ||
      Math.abs(r.psi) > 2000 ||
      r.v < 0 ||
      r.v > 190 ||
      r.h > 11010 ||
      r.h < 0 ||
      !Number.isFinite(Scenery.ground(r))
    )
      throw Error('Invalid project data')
    prior = r.t
    Object.assign(r, Aero.loads(params, r), { agl: r.h - Scenery.ground(r) })
  }
  return { p: params, rows: clean }
}
$('open').onclick = () => {
  setRunning(false)
  $('file').click()
}
$('file').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    if (file.size > 64000000) throw Error('Project too large')
    const data = JSON.parse(await file.text())
    await Promise.all([Scenery.detail(), globalThis.StudioModules?.prepare(data)])
    restoreRun(data)
  } catch (err) {
    alert(err.message)
  }
}
function restoreRun(data, internal = false) {
  if (internal !== true) data = DeviceProfile.portable(data)
  if (!data || typeof data !== 'object' || data.version !== 'SWORT-1')
    throw Error('Expected a FlightTrace project file')
  // Everything that can be rejected is built before anything on screen changes.
  const run = unpack(data),
    base = data.pin ? unpack(data.pin) : null
  const saved = validateProject(data.workspace)
  // If applying still fails part way, put the previous project back so a new flight is never
  // left paired with the old workspace and then saved.
  const before = {
    p,
    rows,
    pin,
    preset: $('preset').selectedIndex,
    state: JSON.parse(JSON.stringify(projectState())),
  }
  try {
    // setView(0) temporarily selects Flight. Resolve any closing editor
    // against the original workspace before the restore changes that view.
    if (activeStudio) Documents.syncClosed()
    launch(run.p, run.rows)
    pin = base
    $('preset').selectedIndex = 3
    populate(saved.draft || p)
    setView(0)
    restoreProject(saved)
    if (activeStudio) window.dispatchEvent(new Event('hashchange'))
    window.MoveCoach?.reset()
    window.MoveCoach?.flight()
  } catch (error) {
    try {
      if (before.p) launch(before.p, before.rows)
      pin = before.pin
      $('preset').selectedIndex = before.preset
      restoreProject(validateProject(before.state))
    } catch (again) {
      console.warn('Could not put the previous project back', again)
    }
    throw error
  }
}
function option(label, name, type, make) {
  add($('formats'), 'button', label).onclick = () => {
    const url = URL.createObjectURL(new Blob([make()], { type }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'swort-' + name
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}
function saveProject(internal = false) {
  const snapshot = {
    version: 'SWORT-1',
    workspace: projectState(true),
    ...pack({ p, rows }),
    pin: pin && pack(pin),
  }
  return JSON.stringify(internal === true ? snapshot : DeviceProfile.portable(snapshot))
}
option(
  'Project   /   Settings, replay and reference',
  'project.json',
  'application/json',
  saveProject
)
function telemetryText() {
  return [
    'time_s,lat,lon,altitude_m,agl_m,airspeed_mps,speed_mps,climb_m_s,roll_deg,pitch_deg,yaw_deg,alpha_deg,throttle,load_g,rho_kg_m3,q_pa,cl,cd,lift_n,drag_n,thrust_n',
    ...rows.map((r) => {
      const [lon, lat] = Scenery.geo(r),
        u = r.v * Math.cos(r.gamma)
      return [
        r.t,
        lat,
        lon,
        r.h,
        r.agl,
        r.v,
        Math.hypot(u * Math.sin(r.psi) + p.east, u * Math.cos(r.psi) + p.north),
        r.climb,
        r.bank,
        r.gamma / rad + r.alpha,
        heading(r.psi),
        r.alpha,
        r.throttle,
        r.n,
        r.rho,
        r.q,
        r.cl,
        r.cd,
        r.lift,
        r.drag,
        r.thrust,
      ]
        .map((n) => n.toFixed(7))
        .join(',')
    }),
  ].join('\n')
}
option('Telemetry   /   CSV for MATLAB or Log analysis', 'flight.csv', 'text/csv', telemetryText)
option(
  'Flight path   /   Google Earth KML',
  'track.kml',
  'application/vnd.google-earth.kml+xml',
  () =>
    '<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><name>SWORT simulation</name>' +
    (rows.length === 1 ? '<Point>' : '<LineString>') +
    '<altitudeMode>absolute</altitudeMode><coordinates>' +
    rows.map((r) => Scenery.geo(r).join(',')).join(' ') +
    '</coordinates>' +
    (rows.length === 1 ? '</Point>' : '</LineString>') +
    '</Placemark></kml>'
)
option('Aircraft surface   /   Wavefront OBJ', 'concept.obj', 'text/plain', () =>
  Airframe.obj(faces)
)
option('Performance   /   Speed sweep CSV', 'performance.csv', 'text/csv', () =>
  [
    'tas_mps,drag_n,lift_drag,required_propulsive_kw,excess_power_climb_mps,alpha_deg,area_m2',
    ...Aero.polar(p).map((r) => Object.values(r).join(',')),
  ].join('\n')
)
function drawFlight(c, w, h, print = false) {
  if (view === 4) {
    const curve = Aero.polar(p),
      best = curve.reduce((a, b) => (a.ld > b.ld ? a : b))
    const lines = [curve]
    if (pin) lines.push(Aero.polar(pin.p))
    c.save()
    c.translate(10, 50)
    graph(c, w - 20, h - 115, lines, 'v', 'ld', 15, 110, best.v)
    c.restore()
    $('hint').textContent =
      'Peak L/D ' +
      best.ld.toFixed(2) +
      ' at ' +
      best.v +
      ' m/s · ' +
      p.height +
      ' m MSL' +
      (pin ? ' · Dashed reference' : '')
  } else if (view === 2) Scenery.plan(c, w, h, s, rows.slice(0, index + 1), zoom)
  else {
    Scenery.landscape(
      c,
      w,
      h,
      s,
      s.psi + orbit,
      view === 1 ? Math.tan(clamp(Math.asin(Math.sin(s.gamma)), -1.36, 1.36)) : -elev * 0.32,
      print ? 1 : quality
    )
    if (view === 0)
      Airframe.draw(
        c,
        faces,
        w / 2,
        h * 0.59,
        Math.min((w * 0.55) / (p.geometry?.span || p.span), h * 0.128) * zoom,
        orbit,
        elev,
        s.bank * rad,
        s.gamma + s.alpha * rad,
        { aerial: Scenery.available(), phase: s.t * 44, center: cameraCenter }
      )
    if (hud && !print) instrument(c, w, h)
  }
}
