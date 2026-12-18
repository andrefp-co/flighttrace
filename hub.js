'use strict'
;(() => {
  const $ = (id) => document.getElementById(id)
  const el = (parent, tag, label = '') => {
    const node = document.createElement(tag)
    node.textContent = label
    parent.append(node)
    return node
  }
  const notify = (text, bad = false) => {
    $('notice').textContent = text
    $('notice').hidden = !text
    $('notice').toggleAttribute('data-error', bad)
  }
  const task = (fn) => async (e) => {
    const target = e?.currentTarget
    if (target?.disabled) return
    if (target) target.disabled = true
    notify('')
    try {
      await fn(e)
    } catch (err) {
      notify(err.message, true)
    } finally {
      if (target) target.disabled = false
    }
  }
  const action = (parent, label, fn) => {
    const b = el(parent, 'button', label)
    b.onclick = task(fn)
    return b
  }
  const academy = DeviceProfile.scope('swort.academy.v1')
  let current,
    example,
    session,
    raw,
    dirty = false,
    install
  const project = () => current || example
  const title = () => project()?.workspace?.name || 'Untitled'
  function file(name, content) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  function check(data) {
    if (data?.version !== 'SWORT-1' || !Array.isArray(data.rows) || !data.rows.length || !data.p)
      throw Error('Choose a FlightTrace SWORT-1 project with a recorded run.')
    return data
  }
  function verify() {
    if (raw !== localStorage.getItem(Revisions.key))
      throw Error('The project changed in another tab. Refresh before continuing.')
    return check(project())
  }
  let data,
    cursor = null
  function series(p) {
    if (!p) return null
    const { rows, workspace } = p
    try {
      const bus = { ...workspace.bus, boards_w: 0, cut_w: 0, branch_loss_w: 0 }
      Compute.validate(bus)
      const { data } = Compute.circuit(bus, rows, Compute.firmware)
      if (data.every((d) => d.online && Number.isFinite(d.current))) {
        return {
          label: 'Base accessory load',
          unit: 'A',
          limit: bus.limit,
          points: data.map((d, i) => ({ t: rows[i].t, h: d.current })),
        }
      }
    } catch {}
    return { label: 'Altitude', unit: 'm', points: rows }
  }
  $('trace').onpointermove = (e) => {
    const r = e.target.getBoundingClientRect()
    cursor = Math.min(1, Math.max(0, (e.clientX - r.left - 56) / (r.width - 75)))
    chart()
  }
  $('trace').onpointerleave = () => {
    cursor = null
    chart()
  }
  function chart() {
    if ($('home').hidden) return
    const rows = data?.points
    if (!rows?.length) return
    const c = $('trace'),
      w = c.clientWidth,
      h = c.clientHeight
    if (!w) return
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    c.width = w * scale
    c.height = h * scale
    const ctx = c.getContext('2d')
    ctx.scale(scale, scale)
    const t0 = rows[0].t,
      dt = rows.at(-1).t - t0
    const min = rows.reduce((x, r) => Math.min(r.h, x), Infinity),
      max = rows.reduce((x, r) => Math.max(r.h, x), -Infinity)
    const { label, unit, limit } = data
    const pad = Math.max(unit === 'A' ? 0.01 : 0.5, (max - min) * 0.12)
    const lo = min - pad,
      hi = max + pad
    ctx.font = '11px Mono,monospace'
    ctx.fillStyle = '#a8aeb6'
    ctx.strokeStyle = '#34373c'
    ctx.lineWidth = 1
    const x = (n) => 56 + (w - 75) * n,
      y = (n) => 13 + (h - 42) * n
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath()
      ctx.moveTo(x(i / 4), y(0))
      ctx.lineTo(x(i / 4), y(1))
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.fillText(((dt * i) / 4).toFixed(1), x(i / 4), h - 9)
      if (i % 2) continue
      ctx.beginPath()
      ctx.moveTo(x(0), y(i / 4))
      ctx.lineTo(x(1), y(i / 4))
      ctx.stroke()
      ctx.textAlign = 'right'
      ctx.fillText(
        (hi - ((hi - lo) * i) / 4).toFixed(unit === 'A' ? 2 : hi - lo < 5 ? 1 : 0),
        47,
        y(i / 4) + 4
      )
    }
    ctx.beginPath()
    for (const r of rows) ctx.lineTo(x((r.t - t0) / (dt || 1)), y((hi - r.h) / (hi - lo)))
    ctx.lineWidth = 1.8
    ctx.strokeStyle = '#85d4b1'
    ctx.stroke()
    if (Number.isFinite(limit) && limit > lo && limit < hi) {
      const line = y((hi - limit) / (hi - lo))
      ctx.beginPath()
      ctx.moveTo(x(0), line)
      ctx.lineTo(x(1), line)
      ctx.setLineDash([4, 4])
      ctx.strokeStyle = '#e4ad57'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.setLineDash([])
      ctx.textAlign = 'right'
      ctx.fillStyle = '#e4ad57'
      ctx.fillText(limit.toFixed(2) + ' A limit', x(1), line - 5)
    }
    $('traceLabel').textContent = label + ' · ' + unit
    if (cursor !== null) {
      const t = t0 + cursor * dt
      const r = rows.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a))
      ctx.beginPath()
      ctx.moveTo(x(cursor), y(0))
      ctx.lineTo(x(cursor), y(1))
      ctx.strokeStyle = '#eee'
      ctx.lineWidth = 1
      ctx.stroke()
      $('run').textContent = r.t.toFixed(1) + ' s / ' + r.h.toFixed(3) + ' ' + unit
    } else $('run').textContent = rows.length + ' samples · ' + dt.toFixed(1) + ' s'
    $('trace').setAttribute(
      'aria-label',
      label +
        ' ' +
        min.toFixed(3) +
        ' to ' +
        max.toFixed(3) +
        ' ' +
        unit +
        ' over ' +
        dt.toFixed(1) +
        ' seconds'
    )
  }
  function courses() {
    let solved = 0
    try {
      solved = Object.values(JSON.parse(localStorage.getItem(academy))?.solved || {}).filter(
        Boolean
      ).length
    } catch {}
    $('courseName').textContent =
      solved === 18
        ? 'Review completed lessons'
        : solved
          ? 'Continue learning'
          : 'Start with the fundamentals'
    $('courseStats').textContent = solved + ' / 18 exercises · 6 courses'
    $('progress').value = solved
    if (solved) $('startLearn').textContent = solved + ' / 18 exercises completed'
  }
  function overview() {
    const p = project(),
      ws = p?.workspace
    if (current) $('startDetail').textContent = 'Resume ' + title()
    $('reviewTitle').textContent =
      title() + (current ? ' · Saved working copy' : ' · Example project')
    $('name').textContent = title()
    $('working').textContent = title() + (current ? '' : ' · Example')
    $('where').textContent = current ? 'Local · this browser' : 'Example project'
    $('subtitle').textContent = current
      ? [
          ws?.design?.parts?.length + ' CAD parts',
          ws?.multilayer?.parts?.length + ' PCB parts',
          p.pin ? 'Reference run' : '',
          ws?.processInputs ? 'Mixer attached' : '',
        ]
          .filter((t) => t && !t.startsWith('undefined'))
          .join('  /  ') || 'Saved on this device'
      : 'Inspect a simulated voltage margin study and change the electrical loads.'
    $('resume').href = current ? 'index.html' : 'index.html#bus-study'
    $('resume').textContent = current ? 'Resume project' : 'Open bus study'
    $('board').textContent = ws?.multilayer
      ? title() +
        ' · ' +
        ws.multilayer.parts.length +
        ' placed components. Check all layers in the editor.'
      : 'No saved multilayer board in this copy. Start in the PCB editor.'
    data = series(p)
    chart()
    courses()
    if (!dirty) fillMixer(ws?.processInputs || ProcessLab.defaults)
  }
  function row(parent, name, detail) {
    const item = el(parent, 'div')
    item.className = 'row'
    const info = el(item, 'div')
    el(info, 'strong', name)
    el(info, 'span', detail)
    return item
  }
  const stamp = (t, bytes) =>
    new Date(t).toLocaleString() + (bytes ? ' · ' + (bytes / 1024).toFixed(1) + ' KiB' : '')
  async function open(id) {
    verify()
    await Revisions.stage(id)
    location.assign('index.html')
  }
  async function history() {
    const entries = await Revisions.store('readonly', (s) => s.getAll())
    const list = $('versions')
    list.replaceChildren()
    for (const entry of entries.reverse()) {
      const item = row(list, entry.name, stamp(entry.time, new Blob([entry.json]).size))
      action(item, 'Restore', () => open(entry.id))
      action(item, 'Download', () => file('revision-' + entry.id + '.json', entry.json))
      action(item, 'Remove', async () => {
        if (confirm('Delete this local revision?')) {
          await Revisions.store('readwrite', (s) => s.delete(entry.id))
          await history()
        }
      })
    }
  }
  $('save').onclick = task(async () => {
    await Revisions.add($('label').value.trim() || title(), JSON.stringify(verify()))
    $('label').value = ''
    await history()
    notify('Revision saved on this device.')
  })
  $('export').onclick = task(() => file('FlightTrace-project.json', JSON.stringify(verify())))
  $('import').onclick = () => $('file').click()
  $('file').onchange = task(async () => {
    const f = $('file').files[0]
    $('file').value = ''
    if (!f) return
    if (f.size > 12e6) throw Error('Choose a project under 12 MB.')
    const json = await f.text(),
      p = check(JSON.parse(json))
    await open(await Revisions.add('Imported · ' + (p.workspace?.name || f.name), json))
  })
  $('ask').onsubmit = (e) => {
    e.preventDefault()
    task(async () => {
      const dest = $('advice')
      dest.hidden = false
      dest.textContent = 'Checking project…'
      const result = await EngineeringGuide.plan(
        $('request').value,
        project(),
        $('localAI').checked
      )
      if (result.url === 'hub.html#review' && project()) {
        try {
          const report = await new Promise((resolve, reject) => {
            if (rendered.report) {
              resolve(rendered.report)
              return
            }
            const wait = setTimeout(() => finish(null), 27000)
            const finish = (data) => {
              clearTimeout(wait)
              rendered.resolve = null
              if (data) resolve(data)
              else reject(Error('Review unavailable'))
            }
            rendered.resolve = finish
            checkProject()
          })
          const issue = report.findings.find((f) => f.level !== 'Result')
          if (issue) {
            result.title = issue.level + ' · ' + issue.area + ' · ' + issue.title
            result.reason = issue.evidence + ' ' + issue.next + ' Simulation review only.'
            result.source = 'Project checks'
          }
        } catch {}
      }
      dest.replaceChildren()
      el(dest, 'strong', result.title)
      el(dest, 'p', result.reason)
      const link = el(
        dest,
        'a',
        result.url === 'hub.html#review' ? 'See all findings' : 'Open tool'
      )
      const url = new URL(result.url, location.href)
      if (
        url.origin !== location.origin ||
        !/^(index|validate|hub|learn|deck|analyzer)\.html$/.test(url.pathname.split('/').at(-1))
      )
        throw Error('Choose a built-in study.')
      link.href = url.href
      el(dest, 'small', ' · ' + result.source)
    })({ currentTarget: $('ask').querySelector('.primary') })
  }
  for (const b of $('examples').children)
    b.onclick = () => {
      $('request').value = b.textContent
      $('ask').requestSubmit()
    }
  const fields = []
  for (const [i, label] of [
    'A · flow (kg/s)',
    'A · inlet (°C)',
    'A · cp (kJ/kg·K)',
    'A · solute (wt %)',
    'B · flow (kg/s)',
    'B · inlet (°C)',
    'B · cp (kJ/kg·K)',
    'B · solute (wt %)',
    'Heat input (kW)',
    'Outlet target (°C)',
  ].entries()) {
    const holder = el(document.querySelector('.feeds'), 'label', label)
    const input = el(holder, 'input')
    input.type = 'number'
    input.step = 'any'
    input.required = true
    input.id = 'feed' + i
    fields.push(input)
  }
  const values = () => fields.map((f) => f.valueAsNumber)
  function mix() {
    $('balance').replaceChildren()
    try {
      const r = ProcessLab.solve(values())
      const list = el($('balance'), 'dl')
      for (const [label, v, u] of [
        ['Outlet flow', r.rate, 'kg/s'],
        ['Solute mass flow', r.solute, 'kg/s'],
        ['Solute fraction', r.concentration, 'wt %'],
        ['Outlet temperature', r.temperature, '°C'],
        ['Total heat for target', r.requiredKW, 'kW'],
        ['Additional heat needed', r.additionalKW, 'kW'],
        ['Energy residual', r.residualW, 'W'],
      ]) {
        el(list, 'dt', label)
        el(list, 'dd', v.toFixed(3) + ' ' + u)
      }
      $('attach').disabled = $('download').disabled = false
    } catch (err) {
      $('balance').textContent = err.message
      $('attach').disabled = $('download').disabled = true
    }
  }
  function fillMixer(inputs) {
    fields.forEach((f, i) => (f.value = inputs[i]))
    mix()
  }
  $('presetFeed').onchange = () => {
    const key = $('presetFeed').value
    if (key)
      fillMixer(key === 'water' ? [0.4, 15, 4.18, 0, 0.1, 65, 4.18, 0, 0, 30] : ProcessLab.defaults)
    $('mixNote').textContent =
      key === 'water'
        ? 'Liquid water at constant heat capacity of 4.18 kJ/kg·K. No phase change.'
        : key === 'solution'
          ? 'Example solution with assumed properties. No reactions or phase change.'
          : 'Enter measured properties for both inlet streams.'
    dirty = true
  }
  $('mixer').oninput = (e) => {
    if (e.target !== $('presetFeed')) {
      $('presetFeed').value = ''
      $('mixNote').textContent = 'Custom inputs. Check heat capacity at operating conditions.'
    }
    dirty = true
    mix()
  }
  $('mixer').onsubmit = (e) => e.preventDefault()
  $('download').onclick = task(() =>
    file(
      'mixer.json',
      JSON.stringify(
        {
          model: 'adiabatic walls with external duty, fixed cp, nonreacting',
          inputs: fields.map((f) => [f.parentElement.textContent, f.valueAsNumber]),
          results: ProcessLab.solve(values()),
        },
        null,
        2
      )
    )
  )
  $('attach').onclick = task(async () => {
    const p = structuredClone(verify())
    ProcessLab.solve(values())
    p.workspace.processInputs = values()
    await Revisions.add('Mixer · ' + title(), JSON.stringify(p))
    dirty = false
    location.hash = 'projects'
    notify('Saved a new revision. Choose Restore to make it your working copy.')
  })
  async function api(path, body, method = body ? 'POST' : 'GET') {
    const response = await fetch('/api/' + path, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
      headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': session.csrf } : {},
      body: body ? JSON.stringify(body) : undefined,
    })
    const result = await response.json()
    if (!response.ok) throw Error(result.error || 'Could not complete this request.')
    return result
  }
  const hosted =
    (location.protocol === 'https:' && location.hostname === 'swort.org') ||
    (['localhost', '127.0.0.1'].includes(location.hostname) && location.port === '8787')
  async function account() {
    if (hosted)
      try {
        session = await api('session')
      } catch {
        session = null
      }
    const user = session?.user
    $('remote').replaceChildren()
    const local = DeviceProfile.current
    const name = user ? '@' + user.login : local?.name
    $('account').textContent = name || 'Sign in'
    $('account').toggleAttribute('data-signed', !!name)
    $('launchFlag').textContent = name ? 'WELCOME  /  ' + name : 'SWORT   /   ENGINEERING SYSTEMS'
    $('profileBtn').textContent = local ? 'Device profile' : 'Sign in'
    $('profileBtn').hidden = !!user && !local
    $('cloudSign').hidden = !!user || !session?.configured
    accountReady = true
    panels()
    $('login').hidden = !!user || !session?.configured
    for (const id of ['logout', 'upload', 'sync']) $(id).hidden = !user
    $('status').textContent = !session?.configured
      ? (local ? 'Local profile · ' + local.name + '. ' : 'Guest workspace. ') +
        'Projects stay in this browser. Cloud sync is unavailable on this site.'
      : !user
        ? 'Sign in to save projects online and sync learning progress.'
        : 'Signed in as ' +
          user.login +
          ' · ' +
          (user.plan === 'team' ? 'Business' : user.plan) +
          ' · ' +
          session.limits.projects +
          ' project limit'
    if (!user) return
    const { projects } = await api('projects')
    for (const pr of projects) {
      const item = row($('remote'), pr.name, 'Revision ' + pr.revision + ' · ' + stamp(pr.updated))
      const path = 'projects/' + encodeURIComponent(pr.id)
      action(item, 'History', async () => {
        const old = item.querySelector('.history')
        if (old) {
          old.remove()
          return
        }
        const { revisions } = await api(path + '/revisions')
        const panel = el(item, 'div')
        panel.className = 'history'
        for (const r of revisions) {
          const rev = row(panel, 'r' + r.revision + ' · ' + r.name, stamp(r.updated, r.bytes))
          action(rev, 'Restore locally', async () => {
            const data = await api(path + '/revisions/' + r.revision)
            await open(
              await Revisions.add(r.name + ' · r' + r.revision, JSON.stringify(check(data.project)))
            )
          })
        }
      })
      action(item, 'Add revision', async () => {
        if (confirm('Append the complete working copy of ' + title() + ' to ' + pr.name + '?'))
          await upload(pr.id, pr.revision)
      })
      action(item, 'Delete', async () => {
        if (confirm('Delete ' + pr.name + ' and all of its cloud revisions permanently?')) {
          await api(path, { base: pr.revision }, 'DELETE')
          await account()
        }
      })
    }
  }
  async function upload(id, base) {
    const p = verify()
    if (new Blob([JSON.stringify(p)]).size > session.limits.maxBytes)
      throw Error('This project exceeds the upload limit. Keep a local revision.')
    await api('projects/' + encodeURIComponent(id) + '/revisions', {
      name: title(),
      base,
      project: p,
    })
    await account()
    notify('Saved your cloud revision.')
  }
  $('upload').onclick = task(() => upload(crypto.randomUUID(), 0))
  $('logout').onclick = task(async () => {
    await api('logout', {})
    await account()
  })
  $('sync').onclick = task(async () => {
    const local = localStorage.getItem(academy)
    const { progress } = await api('progress', {
      progress: JSON.parse(local) || { solved: {}, misses: {} },
    })
    if (localStorage.getItem(academy) !== local)
      throw Error('Progress changed while syncing. Please sync again.')
    localStorage.setItem(academy, JSON.stringify(progress))
    courses()
    notify('Course progress merged with this account.')
  })
  let accountReady = false,
    rendered = {},
    creating = false
  function checkProject() {
    if (rendered.review === project()) return
    rendered.review = project()
    ProjectReview.render($('reviewBoard'), project(), (data) => {
      if (!data) rendered.review = null
      rendered.report = data
      rendered.resolve?.(data)
    })
  }
  function panels() {
    if (!project()) return
    const route = location.hash.slice(1)
    if (route === 'review') checkProject()
    if (route === 'explore' && rendered.explore !== project()) {
      ExploreProjects.render($('discoverPanel'), project())
      rendered.explore = project()
    }
    if (
      route === 'fabricate' &&
      accountReady &&
      (!rendered.quote ||
        rendered.quote.project !== project() ||
        rendered.quote.session !== session)
    ) {
      SwortQuotes.render($('quotePanel'), current || null, session || null)
      rendered.quote = { project: project(), session }
    }
  }
  function mode(create) {
    creating = create
    $('accessTitle').textContent = create ? 'Create a profile' : 'Sign in'
    $('accessAbout').textContent = create
      ? 'Save projects and course progress in this browser.'
      : 'Use a profile created in this browser.'
    $('enterLocal').textContent = create ? 'Create local profile' : 'Sign in locally'
    $('switchMode').textContent = create
      ? 'Already have a profile? Sign in'
      : 'Create a local profile'
    $('pass').autocomplete = create ? 'new-password' : 'current-password'
    $('accessError').textContent = ''
  }
  function reloadStart() {
    window.history.replaceState(null, '', '#start')
    location.reload()
  }
  $('account').onclick = $('profileBtn').onclick = (e) => {
    if (session?.user && e.currentTarget === $('account')) {
      location.hash = 'projects'
      return
    }
    const local = DeviceProfile.current
    $('activeProfile').hidden = !local
    $('localFields').hidden = !!local
    if (local) {
      $('accessTitle').textContent = local.name
      $('deviceInfo').textContent =
        'Local profile on this browser. Signing out closes this tab’s profile session and keeps your local data.'
    } else {
      let first = false
      try {
        first = !Object.keys(localStorage).some((k) => k.startsWith('swort.profile.v1.'))
      } catch {}
      mode(first && !session?.configured)
    }
    $('access').showModal()
    if (!local) $('alias').focus()
  }
  $('access').onclose = () => {
    $('pass').value = ''
  }
  $('switchMode').onclick = () => mode(!creating)
  $('closeAccess').onclick = $('manageProfile').onclick = () => $('access').close()
  $('exitLocal').onclick = () => {
    DeviceProfile.leave()
    reloadStart()
  }
  $('profileForm').onsubmit = async (e) => {
    e.preventDefault()
    if (DeviceProfile.current || $('enterLocal').disabled) return
    for (const id of ['enterLocal', 'switchMode', 'closeAccess']) $(id).disabled = true
    $('accessError').textContent = 'Checking local profile…'
    try {
      await DeviceProfile.enter($('alias').value, $('pass').value, creating)
      reloadStart()
    } catch (err) {
      $('accessError').textContent = err.message
      $('pass').value = ''
      $('pass').focus()
    } finally {
      for (const id of ['enterLocal', 'switchMode', 'closeAccess']) $(id).disabled = false
    }
  }
  $('access').oncancel = (e) => {
    if ($('enterLocal').disabled) e.preventDefault()
  }
  for (const a of [$('launchStudio'), $('launchLearn')])
    a.onclick = (e) => {
      if (
        e.button ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        e.altKey ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return
      e.preventDefault()
      if (document.body.classList.contains('depart')) return
      document.body.classList.add('depart')
      setTimeout(() => location.assign(a.href), 240)
    }
  // Open the same run the user inspected. The editor always gives existing saves priority.
  document.addEventListener(
    'click',
    (e) => {
      const link = e.target.closest('a[href]')
      if (current || !link || !link.getAttribute('href').startsWith('index.html')) return
      const url = new URL(link.href)
      if (url.hash === '#bus-study' || url.searchParams.has('study')) return
      url.searchParams.set('example', 'teton')
      link.href = url.href
    },
    true
  )
  function navigate() {
    const id =
      [...document.querySelectorAll('main > section')].find((n) => n.id === location.hash.slice(1))
        ?.id || 'start'
    document.body.classList.toggle('launching', id === 'start')
    document.title =
      id === 'start'
        ? 'FlightTrace | SWORT Engineering'
        : ($(id).querySelector('h1')?.textContent || 'Projects') + ' | FlightTrace'
    for (const section of document.querySelectorAll('main > section'))
      section.hidden = section.id !== id
    for (const a of document.querySelectorAll('nav a')) {
      if (a.getAttribute('href') === '#' + id) {
        a.setAttribute('aria-current', 'page')
        if (innerWidth <= 990) a.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      } else a.removeAttribute('aria-current')
    }
    window.scrollTo(0, 0)
    if (id === 'projects') task(history)()
    if (id === 'home') chart()
    panels()
  }
  addEventListener('hashchange', () => {
    notify('')
    navigate()
  })
  addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
  addEventListener('storage', (e) => {
    if (e.key === academy) courses()
    if (e.key === Revisions.key)
      notify('Working copy changed in another tab. Reload before saving.', true)
  })
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    install = e
    $('install').hidden = false
  })
  $('install').onclick = task(async () => {
    await install.prompt()
    install = null
    $('install').hidden = true
  })
  if (
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' ||
      location.hostname === 'localhost' ||
      location.hostname === '127.0.0.1')
  )
    navigator.serviceWorker.register('desktop-worker.js?v=60').catch(() => {})
  new ResizeObserver(chart).observe($('trace'))
  navigate()
  task(account)()
  task(async () => {
    try {
      raw = localStorage.getItem(Revisions.key)
    } catch {
      notify('Storage unavailable. Open the example or enable site storage to save.')
    }
    if (raw) current = check(JSON.parse(raw))
    else example = check(await (await fetch('teton-project.json')).json())
    overview()
    panels()
    document.fonts.ready.then(chart)
  })()
})()
