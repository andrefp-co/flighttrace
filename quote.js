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
  function render(container, project, session) {
    if (!container) return
    const board = summary(project)
    const signedIn = !!(session?.configured && session?.user?.id && session?.csrf)
    const marker = JSON.stringify([board, project?.workspace?.name, session?.user?.id, signedIn])
    const previous = container.firstElementChild
    if (
      previous?.quoteKey === marker &&
      previous.source === project &&
      previous.token === session?.csrf
    )
      return
    container.replaceChildren()
    const form = make(container, 'form')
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
  return { render, summary, describe }
})()
if (typeof module !== 'undefined') module.exports = globalThis.SwortQuotes
