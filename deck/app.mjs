import { worlds, frameAt, weatherInputs } from './cinema.mjs?v=60'
import { runtime } from './runtime.mjs?v=60'
import { configure, runway, approach, dt } from './flight.mjs?v=60'
import { panel } from './panel.mjs?v=60'
import { scenery } from './scene.mjs?v=60'
const $ = (id) => document.getElementById(id),
  keys = new Set()
const say = (text) => {
  if ($('message').textContent !== text) $('message').textContent = text
}
let externalTiles = false,
  replaying = false,
  cursor = null,
  visible = true,
  air,
  recorder
const video =
  typeof MediaRecorder !== 'undefined' &&
  typeof HTMLCanvasElement.prototype.captureStream === 'function'
function download(blob, filename) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function endReplay() {
  replaying = false
  $('replay').textContent = 'Replay'
  if (recorder?.state === 'recording') recorder.stop()
}
function scrub(time) {
  pause()
  cursor = time
  $('live').disabled = false
  draw()
}
function playReplay() {
  if (frames.length < 2) return
  if (replaying) {
    endReplay()
    return
  }
  pause('')
  cursor = cursor === null || cursor >= frames.at(-1).time ? 0 : cursor
  $('live').disabled = false
  $('replay').textContent = 'Pause'
  replaying = true
  last = performance.now()
  draw()
}
$('replay').onclick = playReplay
$('cursor').oninput = () => scrub(+$('cursor').value)
$('live').onclick = () => {
  pause('Latest position')
  cursor = null
  $('live').disabled = true
  draw()
}
function captureSurface() {
  const data = scene.canvas,
    can = document.createElement('canvas')
  can.width = data.width
  can.height = data.height
  const ctx = can.getContext('2d')
  function paint() {
    ctx.drawImage(data, 0, 0, can.width, can.height)
    if (!$('glass').hidden) ctx.drawImage($('glass'), 0, 0, can.width, can.height)
    const size = Math.max(12, can.width / 99)
    ctx.font = size + 'px sans-serif'
    ctx.fillStyle = '#101113'
    ctx.fillRect(0, can.height - 2 * size, can.width, 2 * size)
    ctx.fillStyle = '#fff'
    ctx.fillText(
      'SWORT FlightTrace  /  CesiumJS · USGS · NYC Open Data · OurAirports',
      size,
      can.height - size * 0.65,
      can.width - 2 * size
    )
  }
  return { can, paint }
}
$('snapshot').onclick = () => {
  if (!state || externalTiles) return
  const { can, paint } = captureSurface()
  paint()
  can.toBlob((blob) =>
    blob
      ? download(blob, 'FlightTrace-' + site + '-' + (cursor ?? state.time).toFixed(2) + '.png')
      : say('Snapshot unavailable')
  )
}
$('clip').onclick = () => {
  if (recorder) {
    endReplay()
    return
  }
  pause('')
  let stream, unhook
  try {
    const type = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((type) =>
      MediaRecorder.isTypeSupported(type)
    )
    if (!type) throw Error()
    const { can, paint } = captureSurface()
    stream = can.captureStream(30)
    unhook = scene.onFrame(paint)
    const media = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8000000 }),
      chunks = []
    media.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    media.onstop = () => {
      unhook()
      stream.getTracks().forEach((t) => t.stop())
      if (chunks.length)
        download(
          new Blob(chunks, { type }),
          'SWORT-replay.' + (type.includes('mp4') ? 'mp4' : 'webm')
        )
      else say('No video frames recorded')
      $('clip').textContent = 'Save video'
      recorder = null
    }
    media.onerror = () => say('Video encoder unavailable')
    playReplay()
    media.start(1000)
    recorder = media
    paint()
    $('clip').textContent = 'Stop video'
  } catch {
    unhook?.()
    stream?.getTracks().forEach((t) => t.stop())
    pause('Video recording unavailable in this browser.')
  }
}
for (const id of ['world', 'lens', 'record'])
  $(id + 'Tab').onclick = () => {
    for (const name of ['world', 'lens', 'record']) {
      $(name + 'Controls').hidden = id !== name
      $(name + 'Tab').setAttribute('aria-pressed', String(name === id))
    }
  }
function formAir() {
  return weatherInputs({
    from: $('from').valueAsNumber,
    wind: $('wind').valueAsNumber,
    offset: $('offset').valueAsNumber,
    sky: $('sky').value,
  })
}
function preset(w) {
  weatherInputs(w)
  if (w.site !== 'city' && !Object.hasOwn(ports, w.site)) throw Error('Choose a known location')
  $('airport').value = w.site
  select()
  if (w.strip && [...$('strip').options].some((o) => o.value === w.strip))
    $('strip').value = w.strip
  for (const id of ['from', 'wind', 'offset', 'sky']) $(id).value = w[id]
  for (const id of ['sun', 'model', 'camera']) {
    if ([...$(id).options].some((o) => o.value === w[id])) $(id).value = w[id]
  }
  scene.light($('sun').value)
}
const savedKey = DeviceProfile.scope('swort.deck.scenario.v1')
function settings() {
  return {
    ...formAir(),
    site: $('airport').value,
    strip: $('strip').value,
    sun: $('sun').value,
    model: $('model').value,
    camera: $('camera').value,
  }
}
$('saveWorld').onclick = () => {
  try {
    localStorage.setItem(savedKey, JSON.stringify(settings()))
    $('world').value = 'saved'
    $('worldNote').textContent = 'Saved as My scenario on this device.'
  } catch (e) {
    $('worldNote').textContent = e.message
  }
}
$('getLink').onclick = async () => {
  try {
    const url = new URL(location.href)
    url.search = new URLSearchParams(settings()).toString()
    url.hash = ''
    try {
      await navigator.clipboard.writeText(url.href)
      $('worldNote').textContent = 'Scenario URL copied. No tokens included.'
    } catch {
      $('worldNote').textContent = url.href
    }
  } catch (e) {
    $('worldNote').textContent = e.message
  }
}
$('world').onchange = () => {
  try {
    const key = $('world').value
    if (key === 'custom') return
    const w = key === 'saved' ? JSON.parse(localStorage.getItem(savedKey)) : worlds[key]
    if (!w) throw Error('No saved scenario. Save your settings first.')
    preset(w)
    $('worldNote').textContent = 'Choose Load flight to start this scenario.'
    if (state) draw()
  } catch (e) {
    $('worldNote').textContent = e.message
  }
}
for (const id of ['wind', 'from', 'offset', 'sky', 'airport', 'strip', 'model'])
  $(id).addEventListener('change', () => {
    $('world').value = 'custom'
    $('worldNote').textContent = 'Choose Load flight to apply changes.'
  })
$('camera').onchange = () => {
  if (state) draw()
}
let sdk,
  sim,
  scene,
  create,
  files,
  ports,
  model,
  state,
  origin,
  site,
  active = false,
  pending = false,
  frames = [],
  acc = 0,
  last = 0,
  lastReadout = -1,
  stop = '',
  control
function pause(msg) {
  active = false
  endReplay()
  keys.clear()
  $('play').textContent = 'Fly'
  if (msg !== undefined) say(msg)
}
function select() {
  const p = ports[$('airport').value]
  $('strip').replaceChildren()
  $('strip').hidden = !p
  if (p)
    for (const strip of p.strips)
      for (const end of strip.slice(0, 2)) $('strip').add(new Option('Runway ' + end[0], end[0]))
  $('detail').textContent = p
    ? p.name + ' · ' + p.elevation + ' m MSL'
    : 'Harbor arrival · 2,642 city footprints'
}
function record() {
  if (frames.length >= 36000) {
    stop = 'Recording full'
    return
  }
  frames.push({ ...state })
  $('cursor').max = state.time
  $('duration').textContent = state.time.toFixed(1) + ' s'
  $('clip').disabled = frames.length < 2 || !video || externalTiles
  for (const id of ['review', 'csv', 'ue', 'cursor', 'replay']) $(id).disabled = frames.length < 2
}
function draw() {
  const shown = cursor === null ? state : frameAt(frames, cursor)
  const camera = $('camera').value
  $('glass').hidden = !visible || camera !== 'cockpit'
  $('hud').hidden = !visible || camera === 'cockpit'
  $('clear').textContent = visible ? 'Hide panel' : 'Show panel'
  scene.update(shown, +$('zoom').value, camera)
  $('cursor').value = shown.time
  $('time').textContent = shown.time.toFixed(1) + ' s'
  if (!$('glass').hidden) panel($('glass'), shown, model === '787-8')
  // The recorder displays ten updates per simulated second. Camera pose and
  // instrument motion still use every animation frame.
  if (active && shown.time >= lastReadout && shown.time - lastReadout < 0.1) return
  lastReadout = shown.time
  $('hud').textContent =
    (cursor === null ? model.toUpperCase() : 'REPLAY') +
    '   /   ' +
    Math.round(shown.ias) +
    ' kt   /   ' +
    Math.round(shown.alt) +
    ' m   /   ' +
    shown.load.toFixed(2) +
    ' g'
  $('read').textContent = [
    model + '    ' + site,
    'T + ' + shown.time.toFixed(2) + ' s',
    shown.lat.toFixed(5) + '  ' + shown.lon.toFixed(5),
    Math.round(shown.alt) + ' m MSL    ' + Math.round(shown.ias) + ' kt',
    shown.pitch.toFixed(1) + '° pitch  ' + shown.bank.toFixed(1) + '° roll',
    shown.oat.toFixed(1) + ' °C   ' + Math.hypot(shown.windN, shown.windE).toFixed(1) + ' m/s wind',
    shown.load.toFixed(2) + ' g    ' + (100 * shown.damage).toFixed(1) + '% stress',
  ].join('\n')
}
async function load(restart = false) {
  if (pending || !create) return
  let nextAir
  try {
    nextAir = restart ? air : formAir()
  } catch (e) {
    $('worldNote').textContent = e.message
    return
  }
  if (frames.length > 1 && !confirm('Discard the recorded flight and reset?')) return
  pending = true
  for (const key of [
    'world',
    'model',
    'airport',
    'strip',
    'from',
    'wind',
    'offset',
    'sky',
    'saveWorld',
    'getLink',
  ])
    $(key).disabled = true
  air = nextAir
  pause('Trimming aircraft…')
  $('play').disabled = $('restart').disabled = $('start').disabled = true
  try {
    if (!restart) {
      model = $('model').value
      site = $('airport').value
      const jet = model === '787-8',
        p = ports[site],
        end = $('strip').value
      if (p) {
        const strip = p.strips.find((s) => s[0][0] === end || s[1][0] === end)
        origin = approach(runway(strip, strip[1][0] === end), p.elevation, jet)
      } else
        origin = { lat: 40.679, lon: -74.016, heading: 10, alt: jet ? 1500 : 730, elevation: 0 }
    }
    sdk?.destroy()
    sdk = await create()
    sim = configure(sdk, model, files, origin, air)
    control = {
      pitch: 0,
      roll: 0,
      yaw: 0,
      power: sim.base.power,
      gear: model === '787-8' ? 0 : 1,
      flaps: 0,
    }
    $('power').value = control.power
    $('power').oninput()
    $('gear').checked = !!control.gear
    $('gear').disabled = model !== '787-8'
    $('flaps').value = 0
    stop = ''
    acc = 0
    frames = []
    state = { ...sim.sample(), damage: 0 }
    cursor = null
    $('live').disabled = true
    scene.setup(ports[site], $('aerial').checked, air.sky, model === '787-8')
    $('snapshot').disabled = externalTiles
    $('worldNote').textContent = 'Loaded ' + site + ' · ' + air.wind + ' m/s from ' + air.from + '°'
    record()
    draw()
    $('play').disabled = $('restart').disabled = false
    say('Trimmed · press Fly or Space')
    if (innerWidth <= 850 && !document.querySelector('aside').hidden) $('setup').click()
  } catch (e) {
    say('Load failed · ' + (e.message || 'Try a different runway or atmosphere.'))
  } finally {
    pending = false
    for (const key of [
      'world',
      'model',
      'airport',
      'strip',
      'from',
      'wind',
      'offset',
      'sky',
      'saveWorld',
      'getLink',
    ])
      $(key).disabled = false
    $('start').disabled = false
  }
}
function tick(t) {
  const elapsed = Math.max(0, Math.min(0.25, (t - last) / 1000))
  last = t
  if (replaying) {
    cursor = Math.min(frames.at(-1).time, cursor + elapsed * Number($('rate').value))
    draw()
    if (cursor >= frames.at(-1).time) {
      endReplay()
      say('Replay complete')
    }
  }
  if (active) {
    try {
      acc += elapsed
      const axis = (a, b) => +keys.has(a) - keys.has(b)
      while (acc >= dt && !stop) {
        acc -= dt
        for (const [name, a, b, max] of [
          ['pitch', 'ArrowUp', 'ArrowDown', 0.75],
          ['roll', 'ArrowRight', 'ArrowLeft', 0.7],
          ['yaw', 'KeyD', 'KeyA', 0.4],
        ])
          control[name] += (axis(a, b) * max - control[name]) * dt * 5
        control.power = Math.max(0, Math.min(1, control.power + axis('KeyW', 'KeyS') * dt * 0.35))
        control.flaps = +$('flaps').value
        control.gear = +$('gear').checked
        state = Envelope.assess(
          { ...sim.step(control), damage: state.damage },
          model === '787-8' ? 'transport' : 'trainer',
          dt
        )
        stop = state.failure || (state.alt <= origin.elevation + 3 ? 'Surface reached' : '')
        if (stop || state.time - frames.at(-1).time >= 0.09999) record()
      }
      $('power').value = control.power
      $('powerValue').textContent = Math.round(control.power * 100) + '%'
      if (stop) {
        pause(stop + ' · run ended')
        $('play').disabled = true
      } else say(state.warning || '')
      draw()
    } catch (e) {
      pause(e.message)
      $('play').disabled = true
    }
  }
  requestAnimationFrame(tick)
}
$('play').onclick = () => {
  if (active) return pause('Paused')
  if (!sim || stop) return
  endReplay()
  cursor = null
  $('live').disabled = true
  active = true
  last = performance.now()
  say('')
  $('play').textContent = 'Pause'
}
$('power').oninput = () => {
  if (control) control.power = +$('power').value
  $('powerValue').textContent = Math.round(100 * +$('power').value) + '%'
}
$('clear').onclick = () => {
  visible = !visible
  if (state) draw()
}
$('setup').onclick = () => {
  const el = document.querySelector('aside')
  el.hidden = !el.hidden
  $('setup').setAttribute('aria-expanded', String(!el.hidden))
}
$('aerial').onchange = () => scene?.imagery($('aerial').checked)
$('airport').onchange = select
$('restart').onclick = () => load(true)
$('start').onclick = () => load()
window.onblur = () => {
  if (active || replaying) pause('Paused')
}
window.onkeydown = (e) => {
  if (
    e.target.matches('select,input,textarea') ||
    (e.code === 'Space' && e.target.matches('button,a'))
  )
    return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) $('play').click()
  } else if (/^(Arrow(Left|Right|Up|Down)|Key[AWSD])$/.test(e.code)) {
    keys.add(e.code)
    e.preventDefault()
  }
}
window.onkeyup = (e) => keys.delete(e.code)
for (const el of document.querySelectorAll('[data-key]')) {
  el.onpointerdown = (e) => {
    el.setPointerCapture(e.pointerId)
    keys.add(el.dataset.key)
  }
  el.onlostpointercapture = () => keys.delete(el.dataset.key)
}
function csv() {
  return [
    'time_s,latitude,longitude,altitude_m,heading_deg,pitch_deg,roll_deg,airspeed_mps,speed_mps,climb_m_s,mach,alpha_deg,load_g,throttle,damage,wind_north_m_s,wind_east_m_s,outside_air_deg_c',
    ...frames.map((s) =>
      [
        s.time,
        s.lat,
        s.lon,
        s.alt,
        s.heading,
        s.pitch,
        s.bank,
        s.speed,
        s.ground,
        s.climb,
        s.mach,
        s.alpha,
        s.load,
        s.power,
        s.damage,
        s.windN,
        s.windE,
        s.oat,
      ]
        .map((v) => Number(v.toFixed(7)))
        .join(',')
    ),
  ].join('\n')
}
for (const id of ['ue', 'csv', 'review'])
  $(id).onclick = () => {
    pause('Paused')
    if (id === 'review') {
      try {
        sessionStorage.setItem(
          DeviceProfile.scope('swort.flighttrace.review'),
          JSON.stringify({ name: 'JSBSim ' + model + ' / ' + site, csv: csv() })
        )
        location.assign('analyzer.html#run')
      } catch {
        say('Session storage unavailable · use CSV')
      }
      return
    }
    const a = document.createElement('a')
    const json = id === 'ue'
    a.download = json ? 'FlightTrace.json' : 'JSBSim-' + model + '.csv'
    a.href = URL.createObjectURL(
      new Blob(
        [json ? JSON.stringify({ schema: 'swort.ue.1', model, site, stop, air, frames }) : csv()],
        { type: json ? 'application/json' : 'text/csv' }
      )
    )
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
new ResizeObserver(() => {
  scene?.resolution()
  if (state && !active) draw()
}).observe($('globe'))
async function init() {
  const fetchData = async (name) => {
    const r = await fetch('deck/' + name + '.json?v=60')
    if (!r.ok) throw Error('Missing ' + name)
    return r.json()
  }
  if (!window.Cesium) throw Error('CesiumJS did not load. Check network access and reload.')
  const [factory, data, airports, city] = await Promise.all([
    runtime(),
    fetchData('models'),
    fetchData('ports'),
    fetchData('manhattan'),
  ])
  scene = scenery(window.Cesium, city)
  $('sun').disabled = $('quality').disabled = false
  $('zoom').onchange = () => {
    if (state) draw()
  }
  $('sun').onchange = () => scene.light($('sun').value)
  $('quality').onchange = () => scene.resolution($('quality').value)
  scene.light($('sun').value)
  scene.resolution($('quality').value)
  $('deckAO').disabled = !scene.supportsAO
  $('deckAO').onchange = () => scene.occlusion($('deckAO').checked)
  $('buildings').disabled = false
  $('buildings').onclick = async () => {
    const token = $('ion').value.trim()
    const id = $('cityId').valueAsNumber
    if (!Number.isSafeInteger(id) || id < 1)
      return ($('ionStatus').textContent = 'Enter a positive ion asset ID.')
    if (!token) return ($('ionStatus').textContent = 'Enter a public read token.')
    $('ion').value = ''
    $('buildings').disabled = true
    $('ionStatus').textContent = 'Connecting…'
    try {
      endReplay()
      await scene.connect(token, id)
      externalTiles = true
      endReplay()
      $('snapshot').disabled = $('clip').disabled = true
      $('snapshot').title = $('clip').title = 'Recording is off for third-party ion layers.'
      $('ionStatus').textContent =
        '3D layer connected · ' + id + '. Capture disabled for external assets.'
    } catch {
      $('buildings').disabled = false
      $('ionStatus').textContent = 'Connection failed. Check asset access and network.'
    }
  }
  files = data
  ports = airports
  create = factory
  const params = new URLSearchParams(location.search)
  for (const id of Object.keys(ports)) $('airport').add(new Option(id + ' · ' + ports[id].name, id))
  if (Object.hasOwn(ports, params.get('airport'))) $('airport').value = params.get('airport')
  if (params.get('model') === '787-8') $('model').value = '787-8'
  select()
  for (const [key, w] of Object.entries(worlds)) $('world').add(new Option(w.label, key))
  $('world').add(new Option('Custom', 'custom'))
  $('world').add(new Option('My scenario', 'saved'))
  if (params.has('site')) {
    try {
      const w = Object.fromEntries(params)
      for (const id of ['wind', 'from', 'offset']) w[id] = Number(w[id])
      preset(w)
      $('world').value = 'custom'
    } catch {
      $('worldNote').textContent = 'Invalid scenario link. Using defaults.'
    }
  } else if (Object.hasOwn(worlds, params.get('world'))) {
    $('world').value = params.get('world')
    preset(worlds[params.get('world')])
  } else if ($('airport').value !== 'city') $('world').value = 'custom'
  if ([...$('camera').options].some((o) => o.value === params.get('camera')))
    $('camera').value = params.get('camera')
  await load()
  requestAnimationFrame(tick)
}
init().catch((e) => say('Startup failed · ' + e.message))
