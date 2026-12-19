'use strict'
globalThis.SwortQuotes = (() => {
  const rounded = (n) => Math.round(n * 10000) / 10000
  function summary(project) {
    const board = project?.workspace?.multilayer
    const points = board?.outline
    if (
      !Array.isArray(points) ||
      points.length < 3 ||
      points.length > 200 ||
      !points.every(
        (p) =>
          Array.isArray(p) &&
          p.length === 2 &&
          p.every((v) => Number.isFinite(v) && Math.abs(v) <= 1000)
      ) ||
      ![2, 4, 6, 8].includes(board.layers) ||
      !Number.isFinite(board.thickness) ||
      board.thickness < 0.4 ||
      board.thickness > 4 ||
      !Array.isArray(board.parts)
    )
      return null
    const span = (axis) => {
      const a = points.map((p) => p[axis])
      return rounded(Math.max(...a) - Math.min(...a))
    }
    const width = span(0),
      height = span(1)
    if (!width || !height) return null
    return {
      width,
      height,
      layers: board.layers,
      thickness: rounded(board.thickness),
      placements: board.parts.length,
    }
  }
  const size = (b) =>
    b.width +
    ' × ' +
    b.height +
    ' mm outline, ' +
    b.layers +
    ' copper layers, ' +
    b.thickness +
    ' mm thick'
  function describe(b) {
    return [
      'SWORT / Request for quotation',
      'Customer reference: ' + b.reference,
      'Service: ' + b.service,
      'Boards: ' + b.quantity,
      'Finish: ' + b.finish,
      'Parts: ' + b.sourcing,
      b.board ? 'Board: ' + size(b.board) : 'No layout attached.',
      b.board && b.service === 'PCB assembly'
        ? 'Layout placements per board: ' + b.board.placements + ' (population unconfirmed)'
        : null,
      b.notes ? 'Notes: ' + b.notes : null,
      'Please confirm pricing and lead time. No order is authorized. No design files are included.',
    ]
      .filter(Boolean)
      .join('\n')
  }
  const make = (parent, tag, text = '', cls = '') => {
    const el = document.createElement(tag)
    if (cls) el.className = cls
    if (text) el.textContent = text
    parent.append(el)
    return el
  }
  function draw(dest, b, model) {
    const svg = (parent, tag, attrs) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [key, val] of Object.entries(attrs)) el.setAttribute(key, val)
      parent.append(el)
      return el
    }
    const x = Math.min(...model.outline.map((p) => p[0])),
      y = Math.min(...model.outline.map((p) => p[1]))
    const scale = Math.min(188 / b.width, 122 / b.height)
    const xy = (u, v) => [120 + (u - x - b.width / 2) * scale, 76 - (v - y - b.height / 2) * scale]
    const pic = svg(dest, 'svg', {
      viewBox: '0 0 240 152',
      role: 'img',
      'aria-label': 'Layout outline and component centers, on this device only',
    })
    svg(pic, 'polygon', {
      points: model.outline.map((p) => xy(...p).join(',')).join(' '),
      fill: '#1d312c',
      stroke: '#96c4b2',
      'stroke-width': 1.1,
    })
    for (const h of (Array.isArray(model.holes) ? model.holes : []).slice(0, 256)) {
      if (![h?.x, h?.y, h?.diameter].every(Number.isFinite) || h.diameter <= 0) continue
      const [cx, cy] = xy(h.x, h.y)
      svg(pic, 'circle', {
        cx,
        cy,
        r: (h.diameter * scale) / 2,
        fill: '#121316',
        stroke: '#96c4b2',
        'stroke-width': 0.7,
      })
    }
    const markers = model.parts
      .slice(0, 2000)
      .filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y))
      .map((p) => 'M' + xy(p.x, p.y).join(' ') + 'h0.1')
      .join('')
    svg(pic, 'path', {
      d: markers,
      stroke: '#e5ebdf',
      'stroke-width': 2.3,
      'stroke-linecap': 'round',
    })
  }
  const orderRoutes = {
    pcb: ['Inspect layout', 'index.html#layout'],
    feed: ['Check feeds', 'index.html#pcb'],
    bus: ['Open power system', 'index.html#electrical'],
    monitor: ['Edit monitor', 'index.html#firmware'],
  }
  // A bus replay concerns the project. The multilayer board can have no modeled
  // load at all. Never describe it as a circuit simulation of the routed PCB.
  function orderChecks(report) {
    const items = report.findings.filter((item) => Object.hasOwn(orderRoutes, item.action))
    const layout = items.find((item) => item.id === 'pcb')
    if (!layout) throw Error('No layout result.')
    return {
      layout,
      issues: items
        .filter((item) => item.level === 'Blocker')
        .sort((a, b) => Number(b.id === 'pcb') - Number(a.id === 'pcb')),
      pending: items.filter((item) => item.level !== 'Blocker' && item.level !== 'Result'),
      results: items.filter((item) => item.level === 'Result'),
    }
  }
  const artifacts = ['layout.json', 'components.csv', 'connections.csv']
  const standard = (text) =>
    text
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
      .replace(/\n$/, '')
  function compareFiles(reference, files) {
    return artifacts.map((name) => {
      if (!Object.hasOwn(files, name)) return { name, state: 'Missing' }
      if (typeof reference?.[name] !== 'string' || typeof files[name] !== 'string')
        throw Error('Cannot compare selected files.')
      const expected = standard(reference[name]),
        actual = standard(files[name])
      if (expected === actual) return { name, state: 'Match' }
      const a = actual.split('\n'),
        b = expected.split('\n')
      let i = 0
      while (i < a.length && i < b.length && a[i] === b[i]) i++
      return { name, state: 'Different', line: i + 1 }
    })
  }
  function comparePanel(panel, reference) {
    const box = make(panel, 'details')
    const labelText = 'Compare exported files'
    const headline = make(box, 'summary', labelText)
    make(
      box,
      'p',
      'From the extracted KiCad ZIP, select layout.json, components.csv and connections.csv together. This checks exported text, including row order. It cannot verify Gerbers, drills or edits in KiCad.'
    )
    const label = make(box, 'label')
    make(label, 'span', 'Local export files')
    const picker = make(label, 'input')
    picker.type = 'file'
    picker.multiple = true
    picker.accept = '.csv,.json'
    const message = make(box, 'p', 'Choose all three files from the same export.')
    message.setAttribute('role', 'status')
    let run = 0
    picker.onchange = async () => {
      const id = ++run
      const list = Array.from(picker.files)
      headline.textContent = labelText
      delete headline.dataset.mismatch
      if (
        list.length > 3 ||
        new Set(list.map((f) => f.name)).size !== list.length ||
        list.some((f) => !artifacts.includes(f.name) || f.size > 4 * 1024 * 1024)
      ) {
        message.textContent = 'Select up to one of each named file, 4 MiB maximum per file.'
        return
      }
      message.textContent = 'Comparing locally…'
      try {
        const selected = Object.fromEntries(
          await Promise.all(list.map(async (file) => [file.name, await file.text()]))
        )
        if (id !== run) return
        const result = compareFiles(reference, selected)
        const matches = result.every((f) => f.state === 'Match')
        const mismatch = result.some((f) => f.state === 'Different')
        if (mismatch) headline.dataset.mismatch = 'yes'
        headline.textContent =
          labelText +
          (matches
            ? ' · 3 match'
            : mismatch
              ? ' · Fix export differences'
              : ' · Incomplete selection')
        message.textContent = matches
          ? 'All three files match this working copy. Independently inspect final plots and drills.'
          : result
              .map((f) => f.name + ' · ' + f.state + (f.line ? ' at line ' + f.line : ''))
              .join(' / ') +
            (mismatch
              ? '. Resolve differences before manufacturing.'
              : '. Select all three files together.')
      } catch {
        if (id === run)
          message.textContent = 'Could not compare the files. Reopen the exported copies.'
      }
    }
  }
  function preflight(container, project, board) {
    const panel = make(container, 'div', '', 'qReview')
    const top = make(panel, 'div', '', 'qTitle')
    make(top, 'h3', 'Before ordering')
    const status = make(top, 'span', 'Checking saved design…')
    status.setAttribute('role', 'status')
    const body = make(panel, 'div')
    const link = (area, [label, href]) => {
      make(area, 'a', label).href = href
    }
    if (!board?.placements) {
      status.textContent = 'Layout not checked'
      make(
        body,
        'p',
        !project?.workspace?.multilayer
          ? 'No saved board. Save a populated PCB layout to check its routing, assignments and project limits here.'
          : 'The layout needs a valid outline, stackup and placed parts before checks can run.'
      )
      link(body, orderRoutes.pcb)
      return
    }
    let worker,
      timer,
      closed = false
    const stop = () => {
      clearTimeout(timer)
      worker?.terminate()
    }
    const cleanup = () => {
      closed = true
      stop()
      window.removeEventListener('storage', changed)
    }
    function changed(e) {
      if (e.key === Revisions.key || e.key === null) stale()
    }
    function stale() {
      cleanup()
      status.textContent = 'Checks out of date'
      body.replaceChildren()
      make(
        body,
        'p',
        'The working copy changed. Save your pricing draft if needed, then reload to refresh the review and quote dimensions.'
      )
      const reload = make(body, 'button', 'Reload working copy')
      reload.type = 'button'
      reload.onclick = () => location.reload()
    }
    const fail = (message) => {
      if (closed) return
      stop()
      status.textContent = 'Checks unavailable'
      body.replaceChildren()
      make(body, 'p', message)
      link(body, ['Open engineering checks', '#review'])
    }
    const row = (dest, item) => {
      const div = make(dest, 'div', '', 'qFinding')
      const col = make(div, 'div')
      make(col, 'strong', item.area + ' · ' + item.title)
      make(col, 'p', item.evidence + ' ' + item.next)
      link(div, orderRoutes[item.action])
    }
    function show({ report, ref, files }) {
      if (closed) return
      stop()
      if (!report) return fail('Run the board rules again in the editor.')
      const { issues, pending, results } = orderChecks(report)
      const revision = ref?.revision?.slice(0, 10)
      const n = issues.length
      status.textContent =
        (revision ? 'Revision ' + revision + ' · ' : '') +
        (n ? n + (n === 1 ? ' blocker' : ' blockers') : 'No modeled blockers') +
        ' · ' +
        pending.length +
        ' to review'
      status.dataset.level = n ? 'block' : 'review'
      body.replaceChildren()
      make(
        body,
        'p',
        'Geometry and connectivity use the saved layout. Power and firmware checks use the project replay and its configured loads. The layout alone supplies no load model.'
      )
      if (n) row(body, issues[0])
      const rest = [...issues.slice(1), ...pending, ...results]
      if (rest.length) {
        const detail = make(body, 'details')
        make(
          detail,
          'summary',
          n > 1
            ? 'View ' +
                (n - 1) +
                (n === 2 ? ' more blocker' : ' more blockers') +
                ' and all results'
            : 'Review all findings'
        )
        for (const item of rest) row(detail, item)
      }
      if (files) comparePanel(body, files)
      else
        make(
          body,
          'p',
          'Export comparison unavailable. Correct layout inputs and repeat the review.'
        )
      const foot = make(body, 'p')
      make(foot, 'strong', 'Still required. ')
      foot.append(
        'Confirm the stackup, part ratings, footprints, assembly files, final KiCad checks and fabricator limits. A quote authorizes no build. '
      )
      link(foot, ['Review fault isolation', 'diagnosis.html'])
    }
    try {
      window.addEventListener('storage', changed)
      const saved = JSON.parse(DeviceProfile.storage().getItem(Revisions.key))
      if (!saved || JSON.stringify(DeviceProfile.portable(saved)) !== JSON.stringify(project)) {
        stale()
        return
      }
      worker = new Worker('review-board.js?v=66')
      worker.onmessage = ({ data }) => show(data)
      worker.onerror = () => fail('Check the connection or reopen the editor.')
      timer = setTimeout(
        () => fail('Local review timed out. Check the layout in the editor.'),
        25000
      )
      worker.postMessage({ kind: 'manufacture', project })
    } catch {
      fail('Could not start a local review of the working copy.')
    }
    return cleanup
  }
  function render(container, project, session) {
    if (!container) return
    const board = summary(project)
    const signedIn = !!(session?.configured && session?.user?.id && session?.csrf)
    const marker = JSON.stringify([board, project?.workspace?.name, session?.user?.id, signedIn])
    const previous = container.querySelector('form')
    if (
      previous?.quoteKey === marker &&
      previous.source === project &&
      previous.token === session?.csrf
    )
      return
    previous?.stopReview?.()
    container.replaceChildren()
    const stopReview = preflight(container, project, board)
    const form = make(container, 'form')
    form.stopReview = stopReview
    form.quoteKey = marker
    form.source = project
    form.token = session?.csrf
    const left = make(form, 'div')
    const sub = make(form, 'div', '', 'qSide')
    make(left, 'h3', 'Request a SWORT quote')
    const fields = make(left, 'div', '', 'qFields')
    const field = (caption, name, opts = null) => {
      const label = make(fields, 'label')
      make(label, 'span', caption)
      const control = make(label, opts ? 'select' : 'input')
      control.name = name
      if (opts) for (const s of opts) control.add(new Option(s, s))
      control.required = true
      return control
    }
    const ref = field('Customer reference', 'reference')
    ref.maxLength = 60
    ref.value = String(project?.workspace?.name || '').slice(0, 60)
    ref.placeholder = 'Board name or internal part number'
    const quantity = field('Quantity · boards', 'quantity')
    Object.assign(quantity, { type: 'number', min: '1', max: '100000', step: '1', value: '5' })
    const service = field('Service', 'service', ['Bare PCB', 'PCB assembly'])
    const finish = field('Surface finish', 'finish', [
      'Supplier recommendation',
      'Lead-free HASL',
      'ENIG',
    ])
    const sourcing = field('Component sourcing', 'sourcing', [
      'SWORT sources parts',
      'Customer supplies parts',
      'Mixed sourcing',
    ])
    const notesWrap = make(left, 'label')
    make(
      notesWrap,
      'span',
      board ? 'Purchasing notes · optional' : 'Describe the board and its dimensions'
    )
    const notes = make(notesWrap, 'textarea')
    notes.name = 'notes'
    notes.maxLength = 600
    notes.rows = 3
    notes.placeholder = 'Stackup, target delivery, inspection or sourcing needs'
    notes.required = !board
    make(
      left,
      'p',
      'Use a nonconfidential reference. Do not include restricted information, private designs or payment details.'
    )
    const brief = () => ({
      reference: ref.value.trim(),
      service: service.value,
      quantity: quantity.valueAsNumber,
      finish: finish.value,
      sourcing: service.value === 'Bare PCB' ? 'None' : sourcing.value,
      board: board && service.value === 'Bare PCB' ? { ...board, placements: null } : board,
      notes: notes.value.trim(),
    })
    make(sub, 'h3', 'Quote summary')
    if (board) {
      draw(sub, board, project.workspace.multilayer)
      make(sub, 'p', size(board) + '. The drawing stays on this device.')
    } else {
      make(
        sub,
        'p',
        'No saved multilayer board. Describe it here or create a layout to fill in dimensions automatically.'
      )
    }
    const edit = make(sub, 'a', board ? 'Check PCB layout' : 'Open PCB editor')
    edit.href = 'index.html#layout'
    const item = make(sub, 'strong', '', 'qBatch')
    const details = make(sub, 'details')
    make(details, 'summary', 'Review the exact brief')
    const preview = make(details, 'pre')
    const submit = make(left, 'div', '', 'qSubmit')
    let consent, send
    if (signedIn) {
      if (session.user.provider === 'github' && session.user.login)
        make(left, 'p', 'Submitting as @' + session.user.login + ' on GitHub.')
      const lab = make(left, 'label', '', 'qConsent')
      consent = make(lab, 'input')
      consent.type = 'checkbox'
      make(
        lab,
        'span',
        'I agree to share this brief with SWORT for pricing. No design files will be sent. Check here for replies for 30 days.'
      )
      left.append(submit)
      send = make(submit, 'button', 'Submit to SWORT', 'primary')
      send.type = 'submit'
    } else {
      make(
        left,
        'p',
        session?.configured
          ? 'Sign in for online requests. Save this brief before leaving the page. You can also send the draft from your email app.'
          : 'Online requests are unavailable on this host. Review and send the draft from your email app.'
      )
      left.append(submit)
      if (session?.configured) {
        const login = make(submit, 'button', 'Sign in', 'primary')
        login.type = 'button'
        login.onclick = () => document.getElementById('account').click()
      }
    }
    const draft = make(submit, 'button', 'Open email draft', session?.configured ? '' : 'primary')
    const download = make(submit, 'button', 'Save brief')
    draft.type = download.type = 'button'
    const message = make(left, 'p', '', 'qStatus')
    message.setAttribute('role', 'status')
    make(
      sub,
      'p',
      'A request starts a pricing review. It does not place an order. Final cost, buildability and lead time require confirmation.'
    )
    const history = make(sub, 'div')
    let busy = false,
      requestKey = null,
      submitted = false
    function update() {
      const b = brief()
      sourcing.parentElement.hidden = b.service === 'Bare PCB'
      sourcing.disabled = sourcing.parentElement.hidden || busy
      const valid = quantity.validity.valid
      const number = valid ? b.quantity.toLocaleString() : 'Check quantity'
      item.textContent = valid
        ? number +
          (b.quantity === 1 ? ' board' : ' boards') +
          (board && b.service === 'PCB assembly'
            ? ' · ' + (b.quantity * board.placements).toLocaleString() + ' potential placements'
            : '')
        : number
      ref.setCustomValidity(b.reference ? '' : 'Enter a reference.')
      notes.setCustomValidity(board || b.notes ? '' : 'Describe your board.')
      preview.textContent = valid ? describe(b) : 'Enter a valid quantity to prepare the brief.'
      if (send) send.disabled = !consent.checked || busy || submitted
    }
    form.oninput = (event) => {
      if (event.target !== consent) {
        if (consent) consent.checked = false
        submitted = false
        requestKey = null
        message.textContent = ''
      }
      update()
    }
    update()
    function basicValid() {
      return [ref, quantity, notes].every((input) => input.reportValidity())
    }
    draft.onclick = () => {
      if (!basicValid()) return
      message.textContent =
        'Send from your email app to contact@swort.net. If it does not open, save the brief and attach it manually.'
      location.href =
        'mailto:contact@swort.net?subject=SWORT%20PCB%20quote%20request&body=' +
        encodeURIComponent(describe(brief()))
    }
    download.onclick = () => {
      if (!basicValid()) return
      const a = document.createElement('a')
      a.download = 'SWORT-quote-brief.txt'
      a.href = URL.createObjectURL(
        new Blob([describe(brief())], { type: 'text/plain;charset=utf-8' })
      )
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      message.textContent = 'Brief saved locally. No request has been sent.'
    }
    async function api(body) {
      const response = await fetch('/api/quotes', {
        method: body ? 'POST' : 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        redirect: 'error',
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          'X-CSRF-Token': session.csrf,
        },
        body: body ? JSON.stringify(body) : undefined,
      })
      const result = await response.json()
      if (!response.ok) throw Error(result.error || 'Request unavailable.')
      return result
    }
    async function recent() {
      try {
        const { requests } = await api()
        history.replaceChildren()
        if (!requests.length) return
        make(history, 'h3', 'Latest 20 requests · 30 days')
        for (const r of requests) {
          const entry = make(history, 'div', '', 'qEntry')
          make(entry, 'strong', r.reference)
          make(entry, 'span', new Date(r.created_ms).toLocaleDateString() + ' · ' + r.status)
          if (r.reply) make(entry, 'p', r.reply, 'qReply')
        }
      } catch {
        history.textContent = 'Request history unavailable.'
      }
    }
    form.onsubmit = async (event) => {
      event.preventDefault()
      if (!signedIn || busy || submitted || !consent.checked || !form.reportValidity()) return
      requestKey ??= crypto.randomUUID()
      const payload = { brief: brief(), key: requestKey, consent: true }
      busy = true
      message.textContent = 'Submitting the brief…'
      for (const element of form.elements) element.disabled = true
      try {
        const { reference } = await api(payload)
        if (!reference) throw Error('No receipt received.')
        message.textContent =
          'Request recorded in the SWORT queue. Keep reference ' + reference + '.'
        submitted = true
        consent.checked = false
        recent()
      } catch (err) {
        message.textContent =
          'Submission unconfirmed. ' +
          err.message +
          ' Check history before sending another request.'
        recent()
      } finally {
        busy = false
        for (const element of form.elements) element.disabled = false
        update()
      }
    }
    if (signedIn) recent()
  }
  return { render, summary, describe, orderChecks, compareFiles }
})()
if (typeof module !== 'undefined') module.exports = globalThis.SwortQuotes
