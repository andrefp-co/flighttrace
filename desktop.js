'use strict'
window.BrowserDesk = (() => {
  const dlg = $('desktop'),
    origins = { freecad: 'https://freecad.virtastic.app', kicad: 'https://demo.pcbjam.com' }
  let view = '',
    frames = {},
    id = '',
    favorites = [],
    plane = 'XY',
    offset = 0,
    ready = false,
    busy = false,
    prev = '',
    seq = 0,
    source = null,
    launching = false
  const pending = new Map()
  const status = (text) => {
    $('dtStatus').textContent = text
  }
  const key = () => crypto.randomUUID()
  function save() {
    if (id || favorites.length) return { id, plane, offset, favorites }
  }
  function restore(data) {
    const next = /^[a-f0-9-]{36}$/.test(data?.id) ? data.id : ''
    if (id !== next && frames.freecad) {
      frames.freecad.remove()
      delete frames.freecad
      ready = false
      prev = ''
      source = null
    }
    id = next
    favorites = Array.isArray(data?.favorites)
      ? data.favorites.filter((s) => typeof s === 'string' && s.length < 350).slice(0, 100)
      : []
    plane = ['XY', 'XZ', 'YZ'].includes(data?.plane) ? data.plane : 'XY'
    offset = Number.isFinite(data?.offset) ? data.offset : 0
  }
  async function database(mode, data, target) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open('swort.browser.documents', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('files')
      r.onerror = () => reject(r.error)
      r.onsuccess = () => {
        const db = r.result,
          t = db.transaction('files', mode),
          s = t.objectStore('files')
        const req = mode === 'readonly' ? s.get(target) : s.put(data, target)
        t.oncomplete = () => {
          db.close()
          resolve(req.result)
        }
        t.onabort = () => {
          db.close()
          reject(t.error)
        }
      }
    })
  }
  function ask(fcweb, data) {
    return new Promise((resolve, reject) => {
      const n = ++seq
      const timer = setTimeout(() => {
        pending.delete(n)
        reject(Error('FreeCAD did not respond. Finish any open command and retry.'))
      }, 45000)
      pending.set(n, (result) => {
        clearTimeout(timer)
        if (result.ok) resolve(result.data ?? result.value)
        else reject(Error(String(result.error).trim().split('\n').at(-1).slice(0, 170)))
      })
      frames.freecad.contentWindow.postMessage({ fcweb, id: n, ...data }, origins.freecad)
    })
  }
  let fcStatus = 'Starting FreeCAD · first load about 115 MB'
  function fc(text) {
    fcStatus = text
    if (view === 'freecad') status(text)
  }
  async function sync() {
    if (!ready || busy || !id) return
    const target = id
    busy = true
    let saved = false
    try {
      fc('Saving the active FreeCAD document…')
      const data = await ask('export', { format: 'fcstd' })
      if (target !== id) return
      if (
        !(data instanceof ArrayBuffer) ||
        data.byteLength > 60000000 ||
        new DataView(data).getUint16(0) !== 0x504b
      )
        throw Error('Invalid or oversized document')
      await database('readwrite', data, target)
      if (target !== id) return
      saved = true
      const stl = await ask('export', { format: 'stl' })
      if (target !== id) return
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', stl))).join('.')
      if (target !== id) return
      if (hash !== prev) {
        Designer.syncFree(id, DocumentBridge.stl(stl, plane, offset))
        prev = hash
      }
      if (!window.flushWorkspace())
        throw Error('Studio autosave unavailable. Back up your project.')
      fc('Saved on this device · assembly synced ' + new Date().toLocaleTimeString())
    } catch (e) {
      if (target === id)
        fc((saved ? 'Document saved · assembly paused · ' : 'Sync paused · ') + e.message)
    } finally {
      busy = false
    }
  }
  async function startDocument() {
    const target = id
    try {
      const data = await database('readonly', null, target)
      if (target !== id) return
      if (data) await ask('open', { data, name: 'FlightTrace' })
      else if (source) {
        const r = await fetch('data/feature.xml?v=39')
        if (!r.ok) throw Error('Missing profile template')
        const bytes = DocumentBridge.make(source, await r.text())
        await ask('open', { data: bytes, name: 'FlightTrace' })
        await ask('set', {
          object: 'Extrusion',
          property: 'LengthFwd',
          value: Math.abs(source.depth),
        })
        await ask('set', { object: 'Extrusion', property: 'Visibility', value: true })
      }
      if (target !== id) return
      ready = true
      if (source || data) await sync()
      else fc('Create or open a document · the active document saves locally every 20 seconds.')
    } catch (e) {
      fc('Could not open the project · ' + e.message)
    }
  }
  window.addEventListener('message', (e) => {
    if (
      !frames.freecad ||
      e.source !== frames.freecad.contentWindow ||
      e.origin !== origins.freecad
    )
      return
    const m = e.data
    if (m?.fcweb === 'ready' && !ready) startDocument()
    if (m?.fcweb === 'result') {
      pending.get(m.id)?.(m)
      pending.delete(m.id)
    }
  })
  setInterval(() => {
    if (dlg.open && view === 'freecad' && !document.hidden) sync()
  }, 20000)
  $('dtSave').onclick = sync
  function gate(title, body, action, label) {
    $('dtGate').hidden = false
    $('dtHeading').textContent = title
    $('dtInfo').textContent = body
    $('dtRetry').hidden = !action
    $('dtRetry').textContent = label || 'Retry'
    $('dtRetry').onclick = action
  }
  async function isolate(kind) {
    if (launching) return
    launching = true
    try {
      if (!window.flushWorkspace())
        throw Error('Save this project first. Browser storage is unavailable or has changed.')
      const reg = await navigator.serviceWorker.register('./desktop-worker.js?v=39')
      await navigator.serviceWorker.ready
      if (!navigator.serviceWorker.controller)
        await new Promise((resolve, reject) => {
          navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })
          setTimeout(() => reject(Error('Reload FlightTrace to finish browser setup.')), 7500)
        })
      const u = new URL(location.href)
      u.searchParams.set('desk', kind)
      if (u.href === location.href) location.reload()
      else location.replace(u.href)
    } catch (e) {
      launching = false
      gate('Browser setup', e.message, () => isolate(kind))
    }
  }
  function open(kind, afterReload = false) {
    if (view === 'freecad' && kind !== view) sync()
    view = kind
    if (!dlg.open) dlg.showModal()
    $('dtGate').hidden = true
    const library = kind === 'library'
    for (const [k, f] of Object.entries(frames)) f.hidden = k !== kind
    for (const [k, button] of Object.entries({
      freecad: 'dtFree',
      kicad: 'dtKi',
      library: 'dtLib',
    }))
      $(button).setAttribute('aria-pressed', k === kind)
    $('dtLibrary').hidden = !library
    $('dtSave').hidden = kind !== 'freecad'
    $('dtExternal').hidden = library
    $('dtTitle').textContent = $('projectName').value
    if (library) {
      catalog()
      return
    }
    $('dtExternal').href = origins[kind] + '/'
    status(
      kind === 'freecad'
        ? fcStatus
        : 'PCBJam · Temporary session. Download the project ZIP in KiCad before leaving or reloading. No automatic board sync.'
    )
    if (frames[kind]) return
    if (
      !navigator.serviceWorker ||
      !window.isSecureContext ||
      (typeof WebAssembly.Suspending !== 'function' && kind === 'freecad') ||
      (kind === 'kicad' && !('credentialless' in HTMLIFrameElement.prototype))
    ) {
      gate(
        'Desktop browser required',
        'Use current Chrome or Edge on Windows. If embedded mode is unavailable, open the editor separately.'
      )
      return
    }
    if (!crossOriginIsolated) {
      if (afterReload)
        gate(
          'Shared memory unavailable',
          'This browser could not isolate the workspace. Allow service workers and reopen it.',
          () => isolate(kind)
        )
      else {
        gate(
          'Preparing browser workspace',
          'Saving the current revision before enabling shared memory.'
        )
        isolate(kind)
      }
      return
    }
    if (kind === 'freecad' && !id) {
      const state = Designer.save(),
        part = state?.parts[state.selected]
      const q = part?.profile
      const can = q && (!q.edge || q.edge === 'sharp') && !state.drawing
      gate(
        'FreeCAD Web',
        'Virtastic runs FreeCAD in this tab. The active document is saved on this device and its visible mesh becomes a linked assembly part. ' +
          (can
            ? 'Start with a copy of ' +
              part.name +
              ' in local sketch coordinates. Your original stays unchanged.'
            : 'Start a new document or open an existing FCStd inside FreeCAD.'),
        () => {
          id = key()
          source = can ? structuredClone(q) : null
          plane = source?.plane || 'XY'
          offset = source?.offset || 0
          window.flushWorkspace()
          open(kind)
        },
        can ? 'Open selected sketch in FreeCAD' : 'Start FreeCAD'
      )
      return
    }
    const f = document.createElement('iframe')
    f.title = kind === 'freecad' ? 'FreeCAD Web by Virtastic' : 'KiCad Web by PCBJam'
    f.allow = 'cross-origin-isolated; fullscreen'
    if (kind === 'kicad') f.credentialless = true
    f.referrerPolicy = 'no-referrer'
    f.src = origins[kind] + '/'
    frames[kind] = f
    $('dtStage').append(f)
  }
  // The embedded PCB editor has no dirty flag or parent document API.
  window.addEventListener('beforeunload', (e) => {
    if (frames.kicad || busy || (dlg.open && view === 'freecad' && ready)) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  $('dtBack').onclick = () => dlg.close()
  dlg.onclose = () => {
    if (view === 'freecad') sync()
    view = ''
    const url = new URL(location.href)
    url.searchParams.delete('desk')
    history.replaceState(history.state, '', url)
  }
  function boot() {
    for (const [kind, ids] of Object.entries({
      freecad: ['dtFree', 'browserCAD'],
      kicad: ['dtKi', 'pcBrowser', 'browserPCB'],
      library: ['dtLib', 'pcCatalog', 'partsIndex'],
    }))
      for (const btn of ids) $(btn).onclick = () => open(kind)
    const url = new URL(location.href),
      kind = url.searchParams.get('desk')
    if (kind === 'freecad' || kind === 'kicad') {
      if (crossOriginIsolated) open(kind, true)
      else if (sessionStorage.getItem('ft.worker.attempt') !== '1') {
        sessionStorage.setItem('ft.worker.attempt', '1')
        open(kind)
      } else open(kind, true)
      if (crossOriginIsolated) sessionStorage.removeItem('ft.worker.attempt')
    }
  }
  const libraries = {}
  const list = $('dtList'),
    details = $('dtDetails'),
    kind = $('dtKind'),
    query = $('dtSearch')
  function add(root, tag, text, click) {
    const el = document.createElement(tag)
    el.textContent = text
    if (click) el.onclick = click
    root.append(el)
    return el
  }
  function bookmarks() {
    const box = $('dtFavorites')
    box.replaceChildren()
    if (!favorites.length) add(box, 'p', 'Choose a part to keep its reference with this project.')
    for (const fav of favorites) {
      const [type, ...name] = fav.split('/')
      if (!['symbols', 'footprints', 'materials'].includes(type)) continue
      add(box, 'button', name.join('/') + ' · ' + type, () => lookup(type, name.join('/')))
    }
  }
  function lookup(type, name) {
    kind.value = type
    query.value = name
    catalog()
  }
  function show(row) {
    const type = kind.value,
      name = row[0],
      fav = type + '/' + name
    details.replaceChildren()
    add(details, 'small', name.split(':')[0])
    add(details, 'h2', name.slice(name.indexOf(':') + 1))
    add(
      details,
      'button',
      favorites.includes(fav) ? 'Remove reference' : '+ Save reference',
      () => {
        if (favorites.includes(fav)) favorites = favorites.filter((s) => s !== fav)
        else if (favorites.length < 100) favorites.push(fav)
        else return status('Limit of 100 saved references.')
        bookmarks()
        show(row)
        status(
          window.flushWorkspace()
            ? 'Saved to project'
            : 'Changes in memory only. Check project storage.'
        )
      }
    )
    if (type === 'materials') {
      add(details, 'h3', 'Density')
      add(details, 'p', row[1].toLocaleString() + ' kg/m³')
      add(
        details,
        'p',
        'FreeCAD standard material card. Verify the material grade and condition for your design.'
      )
      return
    }
    if (type === 'symbols') {
      let item = row,
        foot = row[1]
      for (let i = 0; i < 8 && item[3] && !item[2].length; i++) {
        const base = libraries.symbols.find((r) => r[0] === item[3])
        if (!base) break
        item = base
        foot ||= item[1]
      }
      if (foot) add(details, 'button', foot + ' ↗', () => lookup('footprints', foot))
      else add(details, 'p', 'No default footprint listed.')
      const pins = item[2]
      add(details, 'h3', pins.length + ' pin records')
      const table = add(details, 'table', '')
      for (const r of [['Pin', 'Name', 'Electrical type'], ...pins.slice(0, 3000)]) {
        const tr = add(table, 'tr', '')
        for (const text of r) add(tr, 'td', text)
      }
      return
    }
    const pads = row[1]
    add(details, 'h3', pads.length + ' pads · local coordinates in mm')
    if (!pads.length) return
    const canvas = add(details, 'canvas', '')
    canvas.width = 1100
    canvas.height = 600
    const c = canvas.getContext('2d')
    let w = 0,
      h = 0
    for (const [, , x, y, a, b] of pads) {
      w = Math.max(w, Math.abs(x) + Math.max(a, b) / 2)
      h = Math.max(h, Math.abs(y) + Math.max(a, b) / 2)
    }
    c.translate(550, 300)
    const scale = Math.min(515 / w, 272 / h)
    c.scale(scale, scale)
    for (const [pin, shape, x, y, a, b, ang] of pads) {
      c.save()
      c.translate(x, y)
      c.rotate((-ang * Math.PI) / 180)
      c.fillStyle = pin === '1' ? '#eda74a' : '#d5d5d0'
      c.beginPath()
      if (['circle', 'oval'].includes(shape)) c.ellipse(0, 0, a / 2, b / 2, 0, 0, 2 * Math.PI)
      else c.rect(-a / 2, -b / 2, a, b)
      c.fill()
      if (pin && Math.min(a, b) * scale > 12) {
        c.fillStyle = '#171717'
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.font = Math.min(a, b) * 0.5 + 'px monospace'
        c.fillText(pin, 0, 0, a * 0.94)
      }
      c.restore()
    }
    add(
      details,
      'p',
      'Pad centers and nominal sizes. Pin 1 is amber. Custom pad profiles, mask and drill geometry are omitted.'
    )
  }
  function filter() {
    const rows = libraries[kind.value]
    if (!rows) return
    const words = query.value.toLowerCase().trim().split(/\s+/)
    const matches = rows.filter((r) => words.every((w) => r[0].toLowerCase().includes(w)))
    const exact = matches.find((r) => r[0].toLowerCase() === query.value.toLowerCase())
    if (exact) matches.unshift(...matches.splice(matches.indexOf(exact), 1))
    list.replaceChildren()
    list.scrollTop = 0
    $('dtCount').textContent =
      matches.length.toLocaleString() + ' matches' + (matches.length > 160 ? ' · first 160' : '')
    for (const row of matches.slice(0, 160)) {
      const el = add(list, 'button', row[0], () => {
        for (const b of list.children) b.setAttribute('aria-pressed', b === el)
        show(row)
      })
      el.setAttribute('aria-pressed', row === matches[0])
    }
    if (matches.length) show(matches[0])
    else details.textContent = 'No matching reference. Try a shorter search.'
  }
  async function catalog() {
    const type = kind.value
    bookmarks()
    status('Loading library…')
    try {
      if (!libraries[type]) {
        list.replaceChildren()
        details.replaceChildren()
        const r = await fetch('data/' + type + '.gz?v=39')
        if (!r.ok) throw Error('Cannot load library')
        const data = await r.arrayBuffer()
        const json =
          new Uint8Array(data)[0] === 31
            ? new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')))
            : new Response(data)
        libraries[type] = await json.json()
      }
      if (view !== 'library' || kind.value !== type) return
      status(
        type === 'materials'
          ? 'FreeCAD · standard density references'
          : 'KiCad 10 library data · KiCad Library Team · CC BY-SA 4.0 with exception'
      )
      filter()
      query.focus()
    } catch (e) {
      status(e.message)
    }
  }
  kind.onchange = () => {
    query.value = ''
    catalog()
  }
  query.oninput = filter
  return { save, restore, boot }
})()
