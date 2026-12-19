'use strict'
// Ephemeral, manually paired WebRTC data channels. Only the host relays
// messages. The host assigns each channel a seat, never trusting a claimed name.
;(() => {
  const protocol = 'flighttrace-notes-v1'
  const MAX_CODE = 24000
  const MAX_TEXT = 600
  const MAX_PACKET = 4096
  const MAX_QUEUE = 65536
  const MAX_ROWS = 120
  const unsafe = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/
  const plain = (value, limit) =>
    typeof value === 'string' && value.length <= limit && !unsafe.test(value) && value.trim()
  function anchor(value) {
    if (
      !value ||
      typeof value.run !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(value.run) ||
      !Number.isFinite(value.t) ||
      value.t < 0 ||
      value.t > 1e12 ||
      !plain(value.channel, 96) ||
      /[\n\t]/.test(value.channel)
    )
      return null
    return { run: value.run, t: value.t, channel: value.channel }
  }
  function parse(raw, limit) {
    if (typeof raw !== 'string' || raw.length > limit) return null
    try {
      return JSON.parse(raw)
    } catch {
      return null
    }
  }
  function pairing(raw, role, nonce) {
    const d = parse(raw, MAX_CODE)
    if (
      d?.v !== protocol ||
      d.type !== role ||
      typeof d.id !== 'string' ||
      !/^[a-f0-9]{32}$/.test(d.id) ||
      (role === 'answer' && nonce !== d.id) ||
      typeof d.sdp !== 'string' ||
      !d.sdp.startsWith('v=0\r\n')
    )
      return null
    const lines = d.sdp.split('\r\n')
    // Only accept a bounded, complete application-only session. Do not
    // negotiate media tracks, relay servers or arbitrary signaling endpoints.
    if (lines.length > 200 || lines.some((l) => l.length > 2048 || /[\r\n\u0000]/.test(l)))
      return null
    const media = lines.filter((l) => l.startsWith('m='))
    const candidates = lines.filter((l) => l.startsWith('a=candidate:'))
    if (
      media.length !== 1 ||
      !/^m=application \d{1,5} UDP\/DTLS\/SCTP webrtc-datachannel$/.test(media[0]) ||
      !candidates.length ||
      candidates.length > 48 ||
      candidates.some(
        (l) => !/^a=candidate:\S+ 1 (?:udp|tcp) \d+ \S+ \d{1,5} typ host(?: |$)/i.test(l)
      )
    )
      return null
    return { type: role, id: d.id, sdp: d.sdp }
  }
  const seat = (n) => Number.isSafeInteger(n) && n >= 0 && n < 10000
  function packet(raw, host) {
    const d = parse(raw, MAX_PACKET)
    if (!d || d.v !== protocol) return null
    if (
      !host &&
      d.kind === 'roster' &&
      seat(d.self) &&
      d.self > 0 &&
      Array.isArray(d.seats) &&
      d.seats.length >= 2 &&
      d.seats.length <= 5 &&
      d.seats.every(seat) &&
      d.seats[0] === 0 &&
      new Set(d.seats).size === d.seats.length &&
      d.seats.includes(d.self)
    )
      return { kind: 'roster', self: d.self, seats: d.seats }
    if (d.kind !== 'note' || !plain(d.body, MAX_TEXT) || (!host && !seat(d.from))) return null
    const at = d.at === null ? null : anchor(d.at)
    if (d.at !== null && !at) return null
    return { kind: 'note', body: d.body.trim(), at, ...(host ? {} : { from: d.from }) }
  }
  function gate(limit) {
    const ticks = []
    return (now = performance.now()) => {
      while (ticks.length && ticks[0] <= now - 10000) ticks.shift()
      if (ticks.length >= limit) return false
      ticks.push(now)
      return true
    }
  }
  function mount(container, { getAnchor, seek } = {}) {
    const doc = container.ownerDocument
    function el(tag, parent, cls = '', label = '') {
      const node = doc.createElement(tag)
      if (cls) node.className = 'tr-' + cls
      node.textContent = label
      parent.append(node)
      return node
    }
    function button(parent, text, click, cls = '') {
      const b = el('button', parent, cls, text)
      b.type = 'button'
      b.onclick = click
      return b
    }
    function box(parent, label, rows, maxLength) {
      const b = el('textarea', parent)
      b.setAttribute('aria-label', label)
      b.placeholder = label
      b.autocomplete = 'off'
      b.spellcheck = false
      b.rows = rows
      b.maxLength = maxLength
      return b
    }
    const root = el('div', container, 'root')
    const head = el('div', root, 'row')
    el('h2', head, '', 'Team notes')
    const count = el('span', head, 'count')
    const tabs = el('div', root, 'tabs')
    const localTab = button(tabs, 'Local notes', () => toggle(false))
    const teamTab = button(tabs, 'Group chat', () => toggle(true))
    const info = el('p', root, 'info')
    const meeting = el('div', root, 'join')
    const people = el('div', meeting, 'people')
    const controls = el('div', meeting, 'controls')
    const invite = button(controls, 'Invite a guest', () => start(true))
    const join = button(controls, 'Join a host', () => start(false))
    const leaveButton = button(controls, 'Leave', () =>
      leave('Disconnected. Group history cleared.')
    )
    const setup = el('div', meeting, 'setup')
    const guide = el('p', setup)
    const output = box(setup, 'Your connection code', 2, MAX_CODE)
    output.readOnly = true
    const copy = button(setup, 'Copy code', async () => {
      try {
        await navigator.clipboard.writeText(output.value)
        tell('Copied. Share privately with your intended peer.')
      } catch {
        output.focus()
        output.select()
        tell('Select and copy the code manually.')
      }
    })
    const input = box(setup, 'Paste the other person’s code', 3, MAX_CODE)
    const actions = el('div', setup, 'controls')
    const accept = button(actions, 'Create reply', applyCode, 'primary')
    button(actions, 'Cancel', () => cancelInvite('Pairing canceled.'))
    const notice = el('div', root, 'notice')
    notice.setAttribute('role', 'status')
    const logs = [false, true].map((group) => {
      const log = el('div', root, 'log')
      log.setAttribute('role', 'log')
      log.setAttribute('aria-label', group ? 'Group messages' : 'Local notes')
      return log
    })
    const write = box(root, 'Write a private note', 3, MAX_TEXT)
    const label = el('label', root, 'attach')
    const pin = el('input', label)
    pin.type = 'checkbox'
    const reference = el('span', label)
    const bar = el('div', root, 'controls')
    const post = button(bar, 'Add note', send, 'primary')
    const clear = button(bar, 'Clear notes', () => {
      logs[+group].replaceChildren()
      wipe()
      tell(group ? 'Cleared on this device only.' : 'Cleared local notes.')
    })
    const portable = location.origin === 'http://127.0.0.1:17442'
    const capable = !portable && typeof RTCPeerConnection === 'function'
    let group = false,
      host = false,
      self = 0,
      seats = [],
      next = 1,
      disposed = false,
      pending = null,
      pinned = null
    let drafts = ['', '']
    const links = new Set()
    const allowed = gate(8)
    const names = (id) => (id === 0 ? 'Host' : 'Guest ' + id)
    const describe = (a) => a.channel + ' · ' + a.t.toFixed(3) + ' s'
    function tell(s) {
      notice.textContent = s
    }
    function resetPin() {
      pinned = null
      pin.checked = false
      reference.textContent = group ? 'Share time, channel and run ID' : 'Attach the current sample'
    }
    function wipe() {
      write.value = ''
      drafts[+group] = ''
      resetPin()
    }
    function toggle(team) {
      if (team === group) return
      drafts[+group] = write.value
      group = team
      write.value = drafts[+group]
      resetPin()
      tell('')
      paint()
    }
    function paint() {
      localTab.setAttribute('aria-pressed', String(!group))
      teamTab.setAttribute('aria-pressed', String(group))
      meeting.hidden = !group
      count.textContent = seats.length ? seats.length + ' / 5 connected' : 'This tab'
      info.textContent = !group
        ? 'Private to this tab. Notes disappear on reload and never enter chat.'
        : portable
          ? 'Group chat is disabled in the portable app. Use local notes here.'
          : !capable
            ? 'WebRTC is unavailable in this browser.'
            : seats.length
              ? 'The host forwards messages to the group. Names are unverified. Share setup codes privately. No earlier messages are sent.'
              : 'Up to five people. Share a separate code privately with each trusted guest. Codes may reveal network addresses. A direct connection needs compatible networks.'
      people.textContent = seats.map((id) => names(id) + (id === self ? ' (you)' : '')).join(' · ')
      invite.hidden =
        !capable || !!pending || (!host && links.size > 0) || links.size >= 4 || next >= 10000
      join.hidden = !capable || !!pending || links.size > 0
      leaveButton.hidden = !seats.length
      controls.hidden = invite.hidden && join.hidden && leaveButton.hidden
      leaveButton.textContent = host ? 'End chat' : 'Leave'
      setup.hidden = !pending
      logs[0].hidden = group
      logs[1].hidden = !group
      const empty = group && !seats.length
      write.hidden = label.hidden = bar.hidden = empty
      pin.disabled = post.disabled = empty
      post.textContent = group ? 'Send to group' : 'Add note'
      clear.textContent = group ? 'Clear my view' : 'Clear notes'
      const prompt = group ? 'Write to the group' : 'Write a private note'
      write.setAttribute('aria-label', prompt)
      write.placeholder = prompt
    }
    pin.onchange = () => {
      if (!pin.checked) return resetPin()
      pinned = anchor(getAnchor?.())
      if (!pinned) {
        resetPin()
        tell('Select a telemetry sample first.')
        return
      }
      reference.textContent = describe(pinned) + (group ? ' · shares run ID' : '')
      tell('')
    }
    function append(log, author, note) {
      while (log.childElementCount >= MAX_ROWS) log.firstElementChild.remove()
      const row = el('div', log, 'entry')
      el('b', row, '', author)
      const time = el('time', row)
      const now = new Date()
      time.dateTime = now.toISOString()
      time.textContent = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      el('div', row, 'body', note.body)
      if (note.at) {
        const ref = { ...note.at }
        button(
          row,
          describe(ref),
          () => {
            if (getAnchor?.()?.run !== ref.run || !seek?.({ ...ref }))
              tell('Open the matching run and channel to jump to this sample.')
            else tell('Selected ' + describe(ref))
          },
          'target'
        )
      }
      log.scrollTop = log.scrollHeight
    }
    function emit(peer, data) {
      const dc = peer.channel
      const raw = JSON.stringify({ v: protocol, ...data })
      if (dc?.readyState !== 'open' || dc.bufferedAmount > MAX_QUEUE || raw.length > MAX_PACKET)
        return false
      try {
        dc.send(raw)
        return true
      } catch {
        return false
      }
    }
    function forward(note, from) {
      let sent = false
      for (const p of links)
        if (p.online) {
          if (emit(p, { ...note, from })) sent = true
          else remove(p, 'Disconnected a slow peer.')
        }
      if (sent) append(logs[1], from === self ? 'You' : names(from), note)
      return sent
    }
    function send() {
      if (!plain(write.value, MAX_TEXT)) return tell('Enter up to 600 characters of text.')
      if (pinned && getAnchor?.()?.run !== pinned.run) {
        resetPin()
        return tell('Run changed. Review the reference before sending.')
      }
      const note = { kind: 'note', body: write.value.trim(), at: pinned }
      if (group) {
        if (!seats.length) return tell('Connect to a group first.')
        if (!allowed()) return tell('Please wait. Up to eight messages every ten seconds.')
        const sent = host ? forward(note, self) : emit([...links][0], note)
        if (!sent) return tell('Could not send. Check the connection.')
      } else append(logs[0], 'Private', note)
      wipe()
      tell('')
      write.focus()
    }
    write.onkeydown = (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing && !post.disabled) {
        e.preventDefault()
        send()
      }
    }
    function resetSetup() {
      clearTimeout(pending?.timer)
      pending?.stop?.()
      pending = null
      input.value = output.value = ''
      input.disabled = accept.disabled = false
    }
    function disconnect(p) {
      links.delete(p)
      p.pc.onconnectionstatechange = p.pc.ondatachannel = null
      if (p.channel) {
        p.channel.onmessage = p.channel.onclose = p.channel.onopen = p.channel.onerror = null
        p.channel.close()
      }
      p.pc.close()
    }
    function leave(reason) {
      resetSetup()
      for (const p of links) disconnect(p)
      seats = []
      next = 1
      host = false
      self = 0
      logs[1].replaceChildren()
      drafts[1] = ''
      if (group) wipe()
      paint()
      tell(reason)
    }
    function announce() {
      const peers = [...links].filter((p) => p.online)
      seats = peers.length ? [0, ...peers.map((p) => p.slot)] : []
      for (const p of peers)
        if (!emit(p, { kind: 'roster', seats, self: p.slot })) {
          disconnect(p)
          return announce()
        }
      paint()
    }
    function remove(p, reason) {
      if (!links.has(p)) return
      if (!host) return leave(reason)
      if (pending?.peer === p) resetSetup()
      disconnect(p)
      if (!links.size) return leave(reason)
      announce()
      tell(reason)
    }
    function cancelInvite(reason) {
      if (pending?.peer) disconnect(pending.peer)
      resetSetup()
      if (!links.size) host = false
      paint()
      tell(reason)
    }
    function bind(p, channel) {
      if (
        !links.has(p) ||
        p.channel ||
        channel.label !== protocol ||
        channel.protocol !== protocol
      ) {
        channel.close()
        return
      }
      p.channel = channel
      const rate = gate(host ? 8 : 65)
      channel.onopen = () => {
        if (!links.has(p)) return
        p.online = true
        if (pending?.peer === p) resetSetup()
        if (host) announce()
        paint()
        tell('Connected. Earlier notes are not sent.')
      }
      channel.onclose = channel.onerror = () => remove(p, 'Peer disconnected.')
      channel.onmessage = (e) => {
        if (!links.has(p) || !p.online) return
        const note = rate() ? packet(e.data, host) : null
        if (!note) return remove(p, 'Disconnected a peer after invalid or excessive messages.')
        if (host) forward(note, p.slot)
        else if (note.kind === 'roster') {
          seats = note.seats
          self = note.self
          paint()
        } else if (seats.includes(note.from)) {
          append(logs[1], note.from === self ? 'You' : names(note.from), note)
        }
      }
    }
    function make(job) {
      const pc = new RTCPeerConnection({ iceServers: [] })
      const peer = { pc, slot: host ? next++ : 0 }
      job.peer = peer
      links.add(peer)
      pc.onconnectionstatechange = () => {
        if (['failed', 'closed', 'disconnected'].includes(pc.connectionState))
          remove(peer, 'Direct connection lost.')
      }
      if (host) bind(peer, pc.createDataChannel(protocol, { ordered: true, protocol }))
      else pc.ondatachannel = (e) => bind(peer, e.channel)
      return pc
    }
    async function gather(pc, job) {
      await pc.setLocalDescription(host ? await pc.createOffer() : await pc.createAnswer())
      if (pending !== job) return
      if (pc.iceGatheringState !== 'complete')
        await new Promise((resolve, reject) => {
          const done = () => {
            if (pc.iceGatheringState === 'complete') {
              clearTimeout(timer)
              pc.onicegatheringstatechange = null
              resolve()
            }
          }
          job.stop = () => {
            clearTimeout(timer)
            pc.onicegatheringstatechange = null
            reject(Error())
          }
          const timer = setTimeout(job.stop, 10000)
          pc.onicegatheringstatechange = done
          done()
        })
      if (pending !== job) return
      job.stop = null
      const raw = JSON.stringify({
        v: protocol,
        id: job.id,
        type: pc.localDescription.type,
        sdp: pc.localDescription.sdp,
      })
      if (!pairing(raw, host ? 'offer' : 'answer', job.id)) throw Error()
      output.value = raw
      output.hidden = copy.hidden = false
      if (host) {
        guide.textContent =
          'Send this code privately to one guest. Paste their reply within three minutes.'
        input.placeholder = 'Paste the guest’s reply'
        input.hidden = accept.hidden = false
        accept.textContent = 'Connect guest'
      } else
        guide.textContent =
          'Return this code privately to your host. Keep this tab open while they connect.'
    }
    async function start(isHost) {
      if (pending || !capable || links.size >= 4 || (!isHost && links.size)) return
      host = isHost
      const job = {}
      pending = job
      job.timer = setTimeout(() => {
        if (job === pending) cancelInvite('Invite expired. Exchange new codes.')
      }, 180000)
      output.hidden = copy.hidden = true
      input.hidden = accept.hidden = host
      input.placeholder = 'Paste a host invitation'
      accept.textContent = 'Create reply'
      guide.textContent = host
        ? 'Preparing invitation…'
        : 'Paste the invitation from your host. You’ll give them a reply code.'
      paint()
      tell('')
      if (!host) return input.focus()
      try {
        job.id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
          n.toString(16).padStart(2, '0')
        ).join('')
        await gather(make(job), job)
      } catch {
        if (pending === job)
          cancelInvite('No direct route available. Check browser and network settings.')
      }
    }
    async function applyCode() {
      const job = pending
      if (!job || accept.disabled) return
      const code = pairing(input.value.trim(), host ? 'answer' : 'offer', job.id)
      if (!code)
        return tell(
          host
            ? 'Check the code. Use the full reply for this invitation.'
            : 'Check the code. Paste the full invitation from your host.'
        )
      accept.disabled = input.disabled = true
      tell('')
      try {
        job.id = code.id
        const pc = host ? job.peer.pc : make(job)
        await pc.setRemoteDescription({ type: code.type, sdp: code.sdp })
        if (pending !== job) return
        input.value = ''
        input.hidden = accept.hidden = true
        if (host) {
          guide.textContent = 'Connecting to the guest…'
          output.hidden = copy.hidden = true
        } else {
          guide.textContent = 'Preparing your reply…'
          await gather(pc, job)
        }
      } catch {
        if (pending === job)
          cancelInvite('Pairing failed. Exchange new codes with the intended person.')
      }
    }
    const onHide = () => {
      leave('')
      logs[0].replaceChildren()
      wipe()
      drafts = ['', '']
    }
    const destroy = () => {
      if (disposed) return
      disposed = true
      window.removeEventListener('pagehide', onHide)
      onHide()
      root.remove()
    }
    window.addEventListener('pagehide', onHide)
    paint()
    resetPin()
    return { destroy }
  }
  if (typeof module !== 'undefined' && module.exports)
    module.exports = { mount, anchor, pairing, packet, gate, protocol }
  if (typeof document !== 'undefined') globalThis.TeamRelay = { mount }
})()
