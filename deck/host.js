'use strict'
// This first-party controller owns storage. No project contents, OAuth state,
// private keys, arbitrary URL parameters or credentialed requests enter the renderer.
;(() => {
  const frame = document.getElementById('sceneFrame')
  const notice = document.getElementById('loading')
  let key
  const safeSetting = (field, value) => {
    if (typeof value !== 'string' || value.length > 24) return false
    switch (field) {
      case 'world':
        return /^(harbor|east|alpine|sunset|cold)$/.test(value)
      case 'model':
        return /^(c172p|787-8)$/.test(value)
      case 'sky':
        return /^(clear|scattered|broken)$/.test(value)
      case 'camera':
        return /^(follow|cockpit|side|orbit|overhead)$/.test(value)
      case 'sun':
        return /^(morning|noon|afternoon|evening)$/.test(value)
      case 'airport':
      case 'site':
        return /^(city|[A-Z0-9-]{2,9})$/.test(value)
      case 'strip':
        return /^[A-Z0-9-]{0,8}$/.test(value)
      case 'wind':
        return Number.isFinite(+value) && +value >= 0 && +value <= 15
      case 'offset':
        return Number.isFinite(+value) && +value >= -30 && +value <= 30
      case 'from':
        return Number.isFinite(+value) && +value >= 0 && +value <= 360
      default:
        return false
    }
  }
  function settings(value) {
    const item = {}
    for (const k of ['site', 'strip', 'model', 'sky', 'wind', 'offset', 'from', 'sun', 'camera']) {
      if (
        !value ||
        !['number', 'string'].includes(typeof value[k]) ||
        !safeSetting(k, String(value[k]))
      )
        throw Error('Invalid scenario')
      item[k] = ['wind', 'offset', 'from'].includes(k) ? Number(value[k]) : String(value[k])
    }
    return item
  }
  function runCSV(csv) {
    const header =
      'time_s,latitude,longitude,altitude_m,heading_deg,pitch_deg,roll_deg,airspeed_mps,speed_mps,climb_m_s,mach,alpha_deg,load_g,throttle,damage,wind_north_m_s,wind_east_m_s,outside_air_deg_c'
    if (typeof csv !== 'string' || csv.length > 5_000_000 || !csv.startsWith(header + '\n'))
      return false
    const lines = csv.split('\n')
    if (lines.length > 36001) return false
    for (let j = 1; j < lines.length; j++) {
      const row = lines[j]
      if (row.length > 600 || !/^[-+.,e0-9]+$/i.test(row)) return false
      const values = row.split(',')
      if (values.length !== 18 || !values.every((item) => item && Number.isFinite(Number(item))))
        return false
    }
    return true
  }
  async function action(type, value) {
    if (DeviceProfile.locked) throw Error('Profile locked')
    if (type === 'restore') {
      const json = DeviceProfile.storage().getItem(key)
      return json ? settings(JSON.parse(json)) : null
    }
    if (!navigator.userActivation?.isActive) throw Error('Select this action again to continue.')
    switch (type) {
      case 'save':
        DeviceProfile.storage().setItem(key, JSON.stringify(settings(value)))
        return
      case 'reset':
        return confirm('Discard the recorded flight and reset?')
      case 'share': {
        const url = new URL('deck.html', location.href)
        url.search = new URLSearchParams(settings(value)).toString()
        try {
          await navigator.clipboard.writeText(url.href)
          return 'Scenario URL copied. No tokens included.'
        } catch {
          return url.href
        }
      }
      case 'review':
        if (!runCSV(value)) throw Error('Use CSV for large or incomplete recordings.')
        sessionStorage.setItem(
          DeviceProfile.scope('swort.flighttrace.review'),
          JSON.stringify({ name: 'JSBSim replay', csv: value })
        )
        location.assign('analyzer.html#run')
        return
      case 'hub':
        location.assign('hub.html')
        return
      case 'handbook':
        location.assign('docs/FLIGHT-DECK.md')
        return
      default:
        throw Error('Unknown action')
    }
  }
  async function load(file) {
    const response = await fetch(file + '?v=63', {
      credentials: 'omit',
      mode: 'same-origin',
      redirect: 'error',
    })
    if (!response.ok) throw Error('Missing ' + file)
    return response
  }
  async function image(file) {
    const blob = await (await load(file)).blob()
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result)
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
  }
  const group = async (names, read) =>
    Object.fromEntries(await Promise.all(names.map(async (name) => [name, await read(name)])))
  async function launch() {
    await DeviceProfile.ready
    if (DeviceProfile.locked) throw Error('Profile locked')
    key = DeviceProfile.scope('swort.deck.scenario.v1')
    const [boot, modules, assets, fonts, logos, style] = await Promise.all([
      load('deck/isolate.js').then((r) => r.text()),
      group(
        ['envelope', 'cinema', 'daylight', 'flight', 'runtime', 'panel', 'scene', 'app'],
        async (name) =>
          (await load(name === 'envelope' ? 'envelope.js' : 'deck/' + name + '.mjs')).text()
      ),
      group(['ports', 'models', 'manhattan', 'metro', 'ortho'], async (name) =>
        (await load('deck/' + name + '.json')).json()
      ),
      group(['IBM Plex Sans', 'IBM Plex Mono'], (name) =>
        image(name.endsWith('Mono') ? 'brand/plex-mono.woff2' : 'brand/plex-sans.woff2')
      ),
      Promise.all([image('brand/emblem.webp'), image('brand/wordmark-light-72h.png')]),
      Promise.all(['brand.css', 'deck/flight.css'].map(async (file) => (await load(file)).text())),
    ])
    const controls = document.getElementById('deckControls')
    controls.content.querySelectorAll('img').forEach((img, i) => (img.src = logos[i]))
    const search = new URLSearchParams(
      [...new URLSearchParams(location.search)].filter(([k, v]) => safeSetting(k, v))
    ).toString()
    const channel = new MessageChannel()
    channel.port1.onmessage = async ({ data }) => {
      if (!Number.isSafeInteger(data?.id)) return
      const { id, type, value } = data
      try {
        channel.port1.postMessage({ id, value: await action(type, value) })
      } catch (e) {
        channel.port1.postMessage({ id, error: e.message.slice(0, 145) })
      }
    }
    frame.addEventListener(
      'load',
      () => {
        // This one-time transfer targets a sandboxed, opaque origin. The
        // MessagePort grants access only to the commands verified above.
        frame.contentWindow.postMessage({ modules, assets, fonts, search }, '*', [channel.port2])
        notice.hidden = true
        frame.hidden = false
        frame.focus()
      },
      { once: true }
    )
    const css = style.join('\n').replace(/@font-face\s*\{[^}]+\}/g, '')
    frame.srcdoc =
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">' +
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'wasm-unsafe-eval' blob: 'sha256-4dXm5mvVaBG3DeAU1Ej2lU7a101mSKtggm8CZlkE5K4=' 'sha384-W0LzTQiWiURlw8LASwpRL4/0B+MXygEt8/AY25JrJMhqldeMm3EhD6XY+1K0LglH' https://cdn.jsdelivr.net/npm/cesium@1.131.0/Build/Cesium/Workers/; style-src 'unsafe-inline' https://cdn.jsdelivr.net/npm/cesium@1.131.0/Build/Cesium/Widgets/; worker-src blob:; connect-src data: blob: https://cdn.jsdelivr.net/npm/cesium@1.131.0/Build/Cesium/ https://cdn.jsdelivr.net/npm/@0x62/jsbsim-wasm@1.2.4-beta.4/dist/ https://basemap.nationalmap.gov https://*.cesium.com; font-src data:; img-src data: blob: https://cdn.jsdelivr.net/npm/cesium@1.131.0/Build/Cesium/ https://basemap.nationalmap.gov https://*.cesium.com\">" +
      '<link rel="stylesheet" crossorigin="anonymous" href="https://cdn.jsdelivr.net/npm/cesium@1.131.0/Build/Cesium/Widgets/widgets.css" integrity="sha384-ghEeMdcWWzRv/BPeUcX835vcKDGrxvROXisl/Btpv3GeekBUXTSPVcFJpI1Tcrgp">' +
      '<style>' +
      css +
      '</style><script>' +
      boot +
      '</script></head><body>' +
      controls.innerHTML +
      '</body></html>'
  }
  launch().catch((err) => {
    notice.textContent = 'Unable to open the isolated deck. ' + err.message
  })
})()
