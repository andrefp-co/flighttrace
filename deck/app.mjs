import { runtime } from './runtime.mjs?v=59'
import { configure, runway, approach, dt } from './flight.mjs?v=59'
import { panel } from './panel.mjs?v=59'
import { scenery } from './scene.mjs?v=59'
const $ = (id) => document.getElementById(id),
  keys = new Set()
const say = (text) => {
  if ($('message').textContent !== text) $('message').textContent = text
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
  for (const id of ['review', 'csv', 'ue']) $(id).disabled = frames.length < 2
}
function draw() {
  scene.update(state, +$('zoom').value)
  if (!$('glass').hidden) panel($('glass'), state, model === '787-8')
  // The recorder displays ten updates per simulated second. Camera pose and
  // instrument motion still use every animation frame.
  if (active && state.time >= lastReadout && state.time - lastReadout < 0.1) return
  lastReadout = state.time
  $('read').textContent = [
    model + '    ' + site,
    'T + ' + state.time.toFixed(2) + ' s',
    state.lat.toFixed(5) + '  ' + state.lon.toFixed(5),
    Math.round(state.alt) + ' m MSL    ' + Math.round(state.ias) + ' kt',
    state.pitch.toFixed(1) + '° pitch  ' + state.bank.toFixed(1) + '° roll',
    state.load.toFixed(2) + ' g    ' + (100 * state.damage).toFixed(1) + '% stress',
  ].join('\n')
}
async function load(restart = false) {
  if (pending || !create) return
  if (frames.length > 2 && !confirm('Discard the recorded flight and reset?')) return
  pending = true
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
    sim = configure(sdk, model, files, origin)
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
    scene.setup(ports[site], $('aerial').checked)
    record()
    draw()
    $('play').disabled = $('restart').disabled = false
    say('Trimmed · press Fly or Space')
    if (innerWidth <= 850) document.querySelector('aside').hidden = true
  } catch (e) {
    say('Load failed · ' + e.message)
  } finally {
    pending = false
    $('start').disabled = false
  }
}
function tick(t) {
  const elapsed = Math.min(0.25, (t - last) / 1000)
  last = t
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
  const g = $('glass')
  g.hidden = !g.hidden
  $('clear').textContent = g.hidden ? 'Show panel' : 'Hide panel'
  if (state) draw()
}
$('setup').onclick = () => {
  const el = document.querySelector('aside')
  el.hidden = !el.hidden
}
$('aerial').onchange = () => scene?.imagery($('aerial').checked)
$('airport').onchange = select
$('restart').onclick = () => load(true)
$('start').onclick = () => load()
window.onblur = () => {
  if (active) pause('Paused')
}
window.onkeydown = (e) => {
  if (e.target.matches('select,input:not([type=range])')) return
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
    'time_s,latitude,longitude,altitude_m,heading_deg,pitch_deg,roll_deg,airspeed_mps,speed_mps,climb_m_s,mach,alpha_deg,load_g,throttle,damage',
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
          'swort.flighttrace.review',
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
        [json ? JSON.stringify({ schema: 'swort.ue.1', model, site, stop, frames }) : csv()],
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
    const r = await fetch('deck/' + name + '.json?v=59')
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
      await scene.connect(token, id)
      $('ionStatus').textContent = '3D layer connected · ' + id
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
  await load()
  requestAnimationFrame(tick)
}
init().catch((e) => say('Startup failed · ' + e.message))
