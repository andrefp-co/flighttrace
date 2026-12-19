'use strict'
window.BrowserDesk = (() => {
  const dlg = $('desktop'),
    origins = { freecad: 'https://freecad.virtastic.app', kicad: 'https://demo.pcbjam.com' }
  let view = '',
    frames = {},
    id = '',
    approved = '',
    favorites = [],
    plane = 'XY',
    offset = 0,
    ready = false,
    busy = false,
    prev = '',
    seq = 0,
    source = null,
    launching = false
  // Studio can be installed from a direct link, without first visiting the Hub.
  // Wait for an actual install or a launch as an app before preparing the shell.
  if ('serviceWorker' in navigator && window.isSecureContext) {
    async function saveInstalledStudio() {
      try {
        const workers = navigator.serviceWorker
        const url = new URL('desktop-worker.js?v=66', location.href).href
        const registration = await workers.register(url)
        await workers.ready
        if (registration.active?.scriptURL === url) {
          const channel = new MessageChannel()
          channel.port1.onmessage = () => channel.port1.close()
          registration.active.postMessage({ type: 'save-shell' }, [channel.port2])
        }
      } catch {
        // Offline launches keep their previous files. Recheck in Get the app.
      }
    }
    addEventListener('appinstalled', saveInstalledStudio)
    if (navigator.standalone || matchMedia('(display-mode: standalone)').matches)
      saveInstalledStudio()
  }
  const pending = new Map()
  const status = (text) => {
    $('dtStatus').textContent = text
  }
  const key = () => crypto.randomUUID()
  function save() {
    if (id || favorites.length) return { id, plane, offset, favorites }
  }
  function restore(data) {
    resetLink()
    const next = /^[a-f0-9-]{36}$/.test(data?.id) ? data.id : ''
    if (id !== next) {
      approved = ''
      source = null
    }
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
  // Legacy unscoped files have no reliable owner. Leave that store intact,
  // but never reconnect to it from a project. Cloud FCStd buffers stay in RAM.
  const privateDocuments = new Map()
  async function database(mode, data, target) {
    if (DeviceProfile.locked || !target || target !== approved)
      throw Error('Document disconnected.')
    if (DeviceProfile.cloud) {
      if (mode === 'readonly') return privateDocuments.get(target)
      privateDocuments.set(target, data)
      return
    }
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DeviceProfile.scope('swort.browser.documents.v2'), 1)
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
      if (!approved || id !== approved || DeviceProfile.locked)
        return reject(Error('Document disconnected.'))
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
    if (!ready || busy || !id || DeviceProfile.locked || approved !== id) return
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
      fc(
        (DeviceProfile.cloud
          ? 'FCStd in memory only · assembly synced '
          : 'Saved on this device · assembly synced ') + new Date().toLocaleTimeString()
      )
    } catch (e) {
      if (target === id)
        fc((saved ? 'Document saved · assembly paused · ' : 'Sync paused · ') + e.message)
    } finally {
      busy = false
    }
  }
  async function startDocument() {
    if (!approved || approved !== id || DeviceProfile.locked) return
    const target = id
    try {
      const data = await database('readonly', null, target)
      if (target !== id) return
      if (data) await ask('open', { data, name: 'FlightTrace' })
      else if (source) {
        const r = await fetch('data/feature.xml?v=66')
        if (!r.ok) throw Error('Missing profile template')
        const text = await r.text()
        if (target !== id) return
        const bytes = DocumentBridge.make(source, text)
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
      else
        fc(
          DeviceProfile.cloud
            ? 'Open a document · export FCStd before leaving this page.'
            : 'Create or open a document · the active document saves locally every 20 seconds.'
        )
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
      const reg = await navigator.serviceWorker.register('./desktop-worker.js?v=66')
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
      board: 'dtLink',
    }))
      $(button).setAttribute('aria-pressed', k === kind)
    $('dtLibrary').hidden = !library
    $('dtSave').hidden = kind !== 'freecad'
    $('dtExternal').hidden = library || kind === 'board'
    $('blDesk').hidden = kind !== 'board'
    $('dtTitle').textContent = $('projectName').value
    if (kind === 'board') {
      status(
        'Fit checks use board contours and package bounds · thermal estimates use independent RC models · set measured mass in CAD'
      )
      if (!board) {
        board = Designer.linkedPCB()
        if (board)
          notice(
            board.projectId ? 'Following PCB B' + board.projectId : 'Saved assembly · snapshot'
          )
        else {
          try {
            board = ProjectBoards.review()
            notice('Project PCB B' + board.projectId + ' · preview')
          } catch {
            notice('Choose a board source or finish the PCB build.')
          }
        }
      }
      try {
        renderLink()
      } catch {
        resetLink()
        renderLink()
        notice('Invalid saved preview. Reopen the source PCB.')
      }
      return
    }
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
    if (kind === 'freecad' && (!id || approved !== id)) {
      const state = Designer.save(),
        part = state?.parts[state.selected]
      const q = part?.profile
      const target = id
      const can =
        !target &&
        q &&
        (!q.feature || q.feature === 'extrude') &&
        (!q.edge || q.edge === 'sharp') &&
        !state.drawing
      gate(
        'FreeCAD Web',
        'The external editor at freecad.virtastic.app receives the active document. Only share files you are allowed to send. ' +
          (DeviceProfile.cloud
            ? 'Native files stay in memory. Download FCStd before leaving. '
            : 'The active file saves on this device. ') +
          (target
            ? 'Send the linked document if available, or start a new one.'
            : can
              ? 'Start with a copy of ' +
                part.name +
                ' in local sketch coordinates. Your original stays unchanged.'
              : 'Start a new document or open an existing FCStd inside FreeCAD.'),
        () => {
          if (target !== id || DeviceProfile.locked) return
          if (!id) {
            id = key()
            source = can ? structuredClone(q) : null
            plane = source?.plane || 'XY'
            offset = source?.offset || 0
            window.flushWorkspace()
          }
          approved = id
          open(kind)
        },
        target
          ? 'Allow and open in FreeCAD'
          : can
            ? 'Open selected sketch in FreeCAD'
            : 'Start FreeCAD'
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
    if (DeviceProfile.locked) return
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
    $('toolPanel').addEventListener('click', () => $('toolPanel').hidePopover())
    $('toolPanel').addEventListener('beforetoggle', (e) => {
      if (e.newState === 'open') {
        const rect = $('toolMenu').getBoundingClientRect()
        $('toolPanel').style.left = Math.min(innerWidth - 228, Math.max(4, rect.left - 80)) + 'px'
        $('toolPanel').style.top = rect.bottom + 4 + 'px'
      }
    })
    for (const [kind, ids] of Object.entries({
      freecad: ['dtFree', 'browserCAD'],
      kicad: ['dtKi', 'pcBrowser', 'browserPCB'],
      library: ['dtLib', 'pcCatalog', 'partsIndex'],
      board: ['mainBoard', 'dtLink', 'pcLink', 'linkedInspect'],
    }))
      for (const btn of ids) $(btn).onclick = () => open(kind)
    const url = new URL(location.href),
      kind = url.searchParams.get('desk')
    if (kind === 'freecad' || kind === 'kicad' || kind === 'board') {
      if (kind === 'board' || crossOriginIsolated) open(kind, true)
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
  let baseline = null,
    applying = false,
    board = null,
    handle = null,
    watch = null,
    epoch = 0,
    stamp = '',
    chosen = 0,
    waiting = false
  const notice = (text) => {
    $('blNotice').textContent = text
  }
  function stopLink() {
    epoch++
    watch = handle = null
    stamp = ''
    waiting = false
    $('blStop').hidden = true
  }
  function resetLink() {
    stopLink()
    baseline = null
    board = null
    chosen = 0
    notice('Choose a file or try the sample board.')
  }
  function commit(next) {
    if (board === Designer.linkedPCB()) {
      Designer.linkPCB(next, false)
      board = baseline = next
      notice(
        window.flushWorkspace()
          ? 'CAD synced · saved locally'
          : 'CAD changed · export JSON before leaving'
      )
    } else {
      board = next
      notice('Preview · mount to save these settings')
    }
    renderLink()
  }
  function initializeModels() {
    BoardReview.init(inspect)
  }
  if (!globalThis.FTModules) initializeModels()
  function inspect() {
    $('brName').textContent = board?.components[chosen]?.ref || ''
    paintLayout()
    BoardReview.show(board, chosen, commit, inspect, notice)
  }
  function paintLayout() {
    const c = $('blView'),
      ctx = c.getContext('2d'),
      details = $('blDetails'),
      b = board
    details.replaceChildren()
    ctx.clearRect(0, 0, c.width, c.height)
    if (!b) return
    const s = Math.min((c.width - 100) / b.w, (c.height - 100) / b.h)
    ctx.save()
    try {
      ctx.translate((c.width - b.w * s) / 2, (c.height - b.h * s) / 2)
      ctx.scale(s, s)
      ctx.fillStyle = '#1f312b'
      ctx.beginPath()
      for (const loop of BoardLink.rings(b)) {
        ctx.moveTo(...loop[0])
        for (let k = 1; k < loop.length; k++) ctx.lineTo(...loop[k])
        ctx.closePath()
      }
      ctx.fill('evenodd')
      ctx.strokeStyle = '#9aaea7'
      ctx.lineWidth = 2 / s
      ctx.stroke()
      for (const [x, y, a, d, width, layer] of b.tracks) {
        ctx.beginPath()
        ctx.moveTo(x, y)
        ctx.lineTo(a, d)
        ctx.lineWidth = width
        ctx.strokeStyle = layer === 'F.Cu' ? '#e19074' : '#ae91ca'
        ctx.stroke()
      }
      for (const [i, f] of b.components.entries()) {
        for (const pad of f.pads) {
          ctx.save()
          ctx.translate(pad.x, pad.y)
          ctx.rotate((-pad.angle * Math.PI) / 180)
          ctx.fillStyle = i === chosen ? '#fff' : '#d2b881'
          if (pad.round) {
            ctx.beginPath()
            ctx.arc(0, 0, pad.width / 2, 0, Math.PI * 2)
            ctx.fill()
          } else ctx.fillRect(-pad.width / 2, -pad.height / 2, pad.width, pad.height)
          if (pad.drill > 0) {
            ctx.fillStyle = '#101514'
            ctx.beginPath()
            ctx.arc(0, 0, pad.drill / 2, 0, Math.PI * 2)
            ctx.fill()
          }
          ctx.restore()
        }
        if (i === chosen || b.components.length < 65) {
          ctx.fillStyle = i === chosen ? '#fff' : '#bec9c4'
          ctx.font = 'bold ' + 22 / s + 'px monospace'
          ctx.fillText(f.ref, f.x, f.y - 28 / s)
        }
      }
    } finally {
      ctx.restore()
    }
    const f = b.components[chosen]
    if (!f) return
    add(details, 'h3', f.ref + ' · ' + f.value)
    add(details, 'p', f.footprint)
    add(
      details,
      'p',
      (f.back ? 'Back' : 'Front') +
        ' · ' +
        f.angle +
        '° · XY ' +
        f.x.toFixed(3) +
        ', ' +
        f.y.toFixed(3) +
        ' mm'
    )
    for (const p of f.pads)
      add(details, 'div', 'Pin ' + p.pin + '   /   ' + (p.net || 'Unassigned'))
  }
  $('blView').onclick = (e) => {
    if (!board) return
    const c = e.currentTarget,
      rect = c.getBoundingClientRect()
    const s =
      Math.min(rect.width / c.width, rect.height / c.height) *
      Math.min((c.width - 100) / board.w, (c.height - 100) / board.h)
    const x = (e.clientX - rect.left - rect.width / 2) / s + board.w / 2,
      y = (e.clientY - rect.top - rect.height / 2) / s + board.h / 2
    let best = Infinity,
      which = -1
    board.components.forEach((f, i) => {
      for (const p of f.pads) {
        const d = Math.hypot(x - p.x, y - p.y)
        if (d < best && d < Math.max(9 / s, Math.hypot(p.width, p.height) / 2)) {
          which = i
          best = d
        }
      }
    })
    if (which >= 0) {
      chosen = which
      $('blFind').value = ''
      browse()
      inspect()
      $('blList').children[which]?.scrollIntoView({ block: 'nearest' })
    }
  }
  function browse() {
    const list = $('blList'),
      q = $('blFind').value.trim().toLowerCase()
    list.replaceChildren()
    if (!board) return
    for (const [i, f] of board.components.entries()) {
      if (
        q &&
        ![f.ref, f.value, f.footprint, ...f.pads.map((p) => p.net)].some((x) =>
          String(x).toLowerCase().includes(q)
        )
      )
        continue
      const el = add(list, 'button', f.ref + '   ' + f.value, () => {
        chosen = i
        browse()
        inspect()
      })
      el.setAttribute('aria-pressed', chosen === i)
    }
  }
  const differences = document.createElement('details')
  differences.id = 'blChanges'
  $('brName').before(differences)
  function renderChanges() {
    const current = Designer.linkedPCB()
    const remote = board?.source
    differences.hidden = !board || (!remote && (!current || current === board))
    differences.replaceChildren()
    if (differences.hidden) return
    add(differences, 'summary', current === board ? 'Source snapshot' : 'Review changes')
    if (remote) {
      add(
        differences,
        'p',
        BoardLink.pinned(remote)
          ? 'Git commit ' + remote.commit
          : 'Branch preview · commit required'
      )
      add(differences, 'p', 'SHA-256 ' + remote.digest)
    }
    if (current !== board) {
      differences.open = true
      const lines = BoardLink.changes(current, board)
      for (const line of lines.slice(0, 50)) add(differences, 'div', line)
      if (lines.length > 50)
        add(differences, 'button', 'Show all ' + lines.length + ' lines', (e) => {
          e.currentTarget.replaceWith(document.createTextNode(lines.slice(50).join(' · ')))
        })
    }
  }
  function renderLink() {
    const b = board
    const unpinned = b?.source && !BoardLink.pinned(b.source)
    $('blApply').disabled = !b || applying
    $('blApply').textContent = unpinned
      ? 'Link commit'
      : Designer.linkedPCB() && b !== Designer.linkedPCB()
        ? 'Approve update'
        : 'Mount in CAD'
    renderChanges()
    $('blStats').textContent = b
      ? [b.w, b.h, b.thickness].map((n) => +n.toFixed(3)).join(' × ') +
        ' mm   /   ' +
        b.components.length +
        ' footprints   /   ' +
        b.tracks.length +
        ' straight segments' +
        (b.outline
          ? ' · ' + ((b.cutouts?.length || 0) + (b.holes?.length || 0)) + ' cutouts'
          : ' · Outline unchecked')
      : 'KiCad PCB or project ZIP'
    $('blView').hidden = !b
    $('blEmpty').hidden = !!b
    browse()
    inspect()
  }
  function mountLink(manual) {
    if (board.source && !BoardLink.pinned(board.source))
      throw Error('A GitHub commit link is required.')
    Designer.linkPCB(board, manual)
    baseline = board
    if (!window.flushWorkspace())
      throw Error('CAD updated in memory only. Export JSON before leaving.')
    watch = handle?.commit ? null : handle
    $('blStop').hidden = !watch
    notice(
      (watch ? 'Watching ' + watch.name + ' · ' : 'Snapshot · ') +
        (DeviceProfile.cloud ? 'Saved in this tab ' : 'Saved locally ') +
        new Date().toLocaleTimeString()
    )
  }
  async function preview(file, token, h = null, auto = false) {
    const b = await BoardLink.read(file)
    if (token !== epoch) return
    const mounted = Designer.linkedPCB() || null
    if (auto && mounted !== baseline) throw Error('CAD changed. Review the board before relinking.')
    if (h?.remote) {
      b.source = { path: h.path, commit: h.commit, digest: h.digest }
      const old = mounted?.source
      if (h.commit && old?.commit === h.commit && old.path === h.path && old.digest !== h.digest)
        throw Error('The pinned file digest changed. Check the source independently.')
    }
    const next = Packaging.retain(mounted, b)
    // Validate before changing the preview. A parse or package failure must
    // leave both the last good preview and the mounted model intact.
    Packaging.analyze(next)
    baseline = mounted
    board = next
    handle = h
    stamp = file.lastModified + ':' + file.size
    chosen = 0
    $('blFind').value = ''
    renderLink()
    if (h?.remote && !h.commit) {
      watch = h
      $('blStop').hidden = false
      notice('Watching branch · preview only. Link a commit permalink to mount.')
    } else if (auto) {
      notice('File changed · inspect the preview and approve to update CAD.')
      if (!dlg.open) $('alert').textContent = 'Board Link · changed file awaiting review'
    } else
      notice(
        file.name +
          (h && !h.remote ? ' · mount to watch for changes.' : ' · review before mounting.')
      )
  }
  async function choose(getFile) {
    stopLink()
    $('blApply').disabled = true
    const token = epoch
    try {
      const [f, h] = await getFile()
      if (epoch === token) await preview(f, token, h)
    } catch (e) {
      if (epoch === token)
        notice(e.name === 'AbortError' ? 'Selection cancelled. Watch stopped.' : e.message)
    } finally {
      if (epoch === token) $('blApply').disabled = !board
    }
  }
  $('blFile').onchange = (e) => {
    const f = e.target.files[0]
    if (f) choose(() => [f])
    e.target.value = ''
  }
  $('blPick').onclick = () => $('blFile').click()
  $('blWatch').hidden = !window.showOpenFilePicker
  $('blWatch').onclick = () =>
    choose(async () => {
      const [h] = await window.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: 'KiCad PCB or ZIP',
            accept: { 'application/octet-stream': ['.kicad_pcb', '.zip'] },
          },
        ],
      })
      return [await h.getFile(), h]
    })
  $('blDemo').onclick = () =>
    choose(async () => {
      const r = await fetch('docs/native/rlc-kicad.zip')
      if (!r.ok) throw Error('Sample unavailable')
      return [new File([await r.blob()], 'RLC.zip')]
    })
  $('blStop').onclick = () => {
    stopLink()
    board = baseline = Designer.linkedPCB() || null
    chosen = 0
    renderLink()
    notice('Watch stopped. The CAD snapshot stays in your project.')
  }
  $('brLive').onclick = () => {
    try {
      const b = ProjectBoards.review()
      if (board === Designer.linkedPCB() && board?.projectId === b.projectId) {
        notice('Following PCB B' + b.projectId + ' · CAD linked')
        return
      }
      stopLink()
      board = b.projectId === board?.projectId ? Packaging.retain(board, b) : b
      chosen = 0
      $('blFind').value = ''
      renderLink()
      notice('Following PCB B' + b.projectId + ' · mount once to sync CAD')
    } catch (e) {
      notice(e.message)
    }
  }
  window.addEventListener('boardbuilt', (e) => {
    const mounted = Designer.linkedPCB()
    const linked = mounted?.projectId === e.detail
    if (!linked && board?.projectId !== e.detail) return
    try {
      const b = Packaging.retain(linked ? mounted : board, ProjectBoards.review())
      if (linked) Designer.linkPCB(b, false)
      if (!board || board.projectId === e.detail) {
        chosen = Math.max(
          0,
          b.components.findIndex((f) => f.ref === board?.components[chosen]?.ref)
        )
        board = b
        if (view === 'board') renderLink()
        notice(linked ? 'Project PCB · CAD updated' : 'Project PCB · preview updated')
      }
    } catch (e) {
      notice('Sync paused · ' + e.message)
    }
  })
  $('brRemote').onclick = async () => {
    const entered = prompt(
      'Paste a public GitHub .kicad_pcb link. Branches are preview only. Use a permalink with a full 40-character commit ID to mount in CAD.'
    )
    if (!entered) return
    try {
      const url = new URL(entered)
      if (url.hostname === 'github.com' && /^\/[^/]+\/[^/]+\/blob\//.test(url.pathname)) {
        url.hostname = 'raw.githubusercontent.com'
        url.pathname = url.pathname.replace('/blob/', '/')
      }
      if (
        url.origin !== 'https://raw.githubusercontent.com' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !/^\/[^/]+\/[^/]+\/[^/]+\/.+\.kicad_pcb$/i.test(url.pathname)
      )
        throw Error('Use a public GitHub PCB URL without query parameters.')
      let previous = '',
        rev = 0
      const ref = url.pathname.split('/')[3]
      const h = {
        name: url.pathname.split('/').pop(),
        path: url.pathname,
        commit: /^[0-9a-f]{40}$/i.test(ref) ? ref.toLowerCase() : '',
        remote: true,
        async getFile() {
          const r = await fetch(url, {
            cache: 'no-store',
            credentials: 'omit',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            signal: AbortSignal.timeout(20000),
          })
          if (!r.ok) throw Error('GitHub HTTP ' + r.status)
          const buf = await BoardLink.limitedBytes(r)
          const hash = Array.from(
            new Uint8Array(await crypto.subtle.digest('SHA-256', buf)),
            (byte) => byte.toString(16).padStart(2, '0')
          ).join('')
          h.digest = hash
          if (hash !== previous) {
            rev++
            previous = hash
          }
          return new File([buf], h.name, { lastModified: rev })
        },
      }
      notice('Reading public board…')
      choose(async () => [await h.getFile(), h])
    } catch (e) {
      notice(e.message)
    }
  }
  $('blFind').oninput = browse
  $('blApply').onclick = async () => {
    if (applying || !board) return
    if (board.source && !BoardLink.pinned(board.source)) return $('brRemote').click()
    applying = true
    $('blApply').disabled = true
    try {
      const mounted = Designer.linkedPCB()
      const proposal = board
      if (!board.projectId && board !== mounted && baseline !== (mounted || null))
        throw Error('The mounted board changed. Reopen the source file.')
      if (mounted && mounted !== board) {
        await Revisions.add('Before PCB update · ' + $('projectName').value, saveProject())
        if (proposal !== board || mounted !== Designer.linkedPCB() || DeviceProfile.locked)
          throw Error('The board changed during review. Check the preview again.')
      }
      mountLink(true)
      dlg.close()
      if ($('pcBrowser').closest('dialog')?.open) $('pcBrowser').closest('dialog').close()
      $('modelTab').click()
      Designer.focusPCB()
    } catch (e) {
      notice(e.message)
    } finally {
      applying = false
      $('blApply').disabled = !board
    }
  }
  setInterval(async () => {
    if (!watch || waiting || applying || document.hidden || DeviceProfile.locked) return
    if (watch.remote && Date.now() < (watch.next || 0)) return
    if (watch.remote) watch.next = Date.now() + 60000
    const token = epoch
    waiting = true
    try {
      const f = await watch.getFile()
      if (token === epoch && stamp !== f.lastModified + ':' + f.size)
        await preview(f, token, watch, true)
    } catch (e) {
      if (token === epoch) {
        stopLink()
        notice('Watch paused · ' + e.message)
      }
    } finally {
      if (token === epoch) waiting = false
    }
  }, 3000)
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
        const r = await fetch('data/' + type + '.gz?v=66')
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
  return { save, restore, boot, initializeModels }
})()
