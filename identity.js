'use strict'
// Device profiles separate the studio working copy, revisions and lesson progress.
// They are a local convenience. Only an authenticated server session authorizes cloud access.
globalThis.DeviceProfile = (() => {
  const storageKey = 'swort.profile.active.v1'
  const prefix = 'swort.profile.v1.'
  const encode = (bytes) =>
    Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('')
  const normalize = (value) => String(value).trim().toLowerCase()
  const valid = (name) => /^[a-z0-9][a-z0-9._-]{2,31}$/.test(name)
  function active() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey))
      if (!saved || !valid(saved.name) || !/^[0-9a-f]{32}$/.test(saved.id)) return null
      const item = JSON.parse(localStorage.getItem(prefix + saved.name))
      return item?.id === saved.id ? saved : null
    } catch {
      return null
    }
  }
  async function verifier(password, salt) {
    if (!globalThis.crypto?.subtle) throw Error('Local profiles require HTTPS or the desktop app.')
    const utf = new TextEncoder()
    const key = await crypto.subtle.importKey('raw', utf.encode(password), 'PBKDF2', false, [
      'deriveBits',
    ])
    const params = { name: 'PBKDF2', salt: utf.encode(salt), iterations: 600000, hash: 'SHA-256' }
    return encode(await crypto.subtle.deriveBits(params, key, 256))
  }
  async function enter(raw, password, create = false) {
    const name = normalize(raw)
    if (!valid(name))
      throw Error(
        'Use 3 to 32 letters, numbers, dots, underscores or hyphens. Start with a letter or number.'
      )
    if (password.length > 256 || password.length < 10)
      throw Error('Use a passphrase with 10 to 256 characters.')
    const key = prefix + name
    let profile = JSON.parse(localStorage.getItem(key))
    if (create) {
      if (profile) throw Error('That profile already exists on this browser. Sign in instead.')
      const id = encode(crypto.getRandomValues(new Uint8Array(16)))
      profile = { id, check: await verifier(password, id) }
      if (localStorage.getItem(key)) throw Error('This profile was just created in another tab.')
      localStorage.setItem(key, JSON.stringify(profile))
    } else if (!profile || (await verifier(password, profile.id)) !== profile.check) {
      throw Error('Check your profile name and passphrase on this browser.')
    }
    sessionStorage.setItem(storageKey, JSON.stringify({ name, id: profile.id }))
    return name
  }
  // Cloud data belongs to a verified, live server session. This tab stores a
  // one-way binding, never the cookie or CSRF token. Guest and profile stores
  // remain untouched when entering or leaving a cloud session.
  const hosted =
    typeof location !== 'undefined' &&
    (location.origin === 'https://swort.org' ||
      (['localhost', '127.0.0.1'].includes(location.hostname) && location.port === '8787'))
  const marker = 'swort.private.binding.v1'
  const signal = 'swort.private.changed.v1'
  const privatePrefix = 'swort.private.tab.v1.'
  const utf = new TextEncoder()
  let binding = null
  if (hosted)
    try {
      const saved = JSON.parse(sessionStorage.getItem(marker))
      if (/^[a-f0-9]{64}$/.test(saved?.tag) && /^(?:\d{1,24}|pk_[a-f0-9]{32})$/.test(saved.owner))
        binding = saved
    } catch {}
  const current = binding ? null : active()
  let locked = false,
    verified = !binding,
    pending,
    channel,
    lastCheck = 0
  const scope = (key) =>
    binding ? privatePrefix + binding.tag + '.' + key : current ? key + '.' + current.id : key
  const storage = () => {
    if (locked || !verified) throw Error('Sign in again to continue.')
    return binding ? sessionStorage : localStorage
  }
  const cloud = !!binding
  const owner = binding?.owner
  function notify(message) {
    channel?.postMessage(message)
    try {
      localStorage.setItem(signal, JSON.stringify({ ...message, nonce: crypto.randomUUID() }))
    } catch {}
  }
  function leave() {
    sessionStorage.removeItem(storageKey)
    if (current) notify({ local: current.id })
  }
  function clearPrivate() {
    for (const name of Object.keys(sessionStorage)) {
      if (name === marker || name.startsWith(privatePrefix)) sessionStorage.removeItem(name)
    }
  }
  function lock() {
    locked = true
    verified = false
    document.documentElement.hidden = true
    for (const modal of document.querySelectorAll('dialog[open]')) modal.close()
    // Keep controls inert until navigation completes. Removing the document
    // during an animation frame can leave pagehide callbacks with null nodes.
    document.documentElement.inert = true
    for (const frame of document.querySelectorAll('iframe')) frame.remove()
  }
  function restart() {
    // Replacing only a URL fragment would keep the old document alive.
    history.replaceState(null, '', 'hub.html#start')
    location.reload()
  }
  function revoke() {
    if (locked) return
    lock()
    clearPrivate()
    restart()
  }
  function logout() {
    notify({ ended: binding?.tag })
    revoke()
  }
  function receive(msg) {
    if (!msg) return
    if (locked) {
      if (binding && (msg.ended === binding.tag || (msg.active && msg.active !== binding.tag)))
        clearPrivate()
      return
    }
    if (current && msg.local === current.id) {
      sessionStorage.removeItem(storageKey)
      lock()
      location.reload()
    }
    if (binding && (msg.ended === binding.tag || (msg.active && msg.active !== binding.tag)))
      revoke()
  }
  if (typeof window !== 'undefined') {
    try {
      channel = new BroadcastChannel(signal)
      channel.onmessage = (e) => receive(e.data)
    } catch {}
    addEventListener('storage', (e) => {
      if (e.key === signal)
        try {
          receive(JSON.parse(e.newValue))
        } catch {}
    })
  }
  async function verifiedSession() {
    const result = await fetch('/api/session', {
      credentials: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    })
    if (!result.ok) throw Error('Could not verify cloud session.')
    const session = await result.json()
    if (locked) return
    if (!session.user) {
      if (binding) return revoke()
      clearPrivate()
      return session
    }
    const id = String(session.user.id)
    if (!session.configured || !/^(?:\d{1,24}|pk_[a-f0-9]{32})$/.test(id) || !session.csrf)
      throw Error('Invalid account response.')
    const tag = encode(
      await crypto.subtle.digest('SHA-256', utf.encode(JSON.stringify([id, session.csrf])))
    )
    if (locked) return
    if (!binding || binding.tag !== tag || owner !== id) {
      clearPrivate()
      sessionStorage.setItem(marker, JSON.stringify({ owner: id, tag }))
      // Retain the user's local documents, not the local sign-in.
      sessionStorage.removeItem(storageKey)
      notify({ active: tag })
      lock()
      location.reload()
      return
    }
    verified = true
    document.documentElement.hidden = false
    lastCheck = Date.now()
    return session
  }
  function refresh() {
    if (!hosted || locked) return Promise.resolve(null)
    if (!pending)
      pending = verifiedSession()
        .catch(() => {
          if (binding && !locked) {
            lock()
            const reconnect = () => {
              const message = document.createElement('p')
              message.textContent =
                'Cloud session locked. Reconnect to verify your account. This tab keeps your temporary working copy until sign-out.'
              const button = document.createElement('button')
              button.textContent = 'Reconnect'
              button.onclick = () => location.reload()
              const exit = document.createElement('button')
              exit.textContent = 'Clear this tab’s private copy'
              exit.onclick = () => {
                clearPrivate()
                restart()
              }
              document.body.replaceChildren(message, button, exit)
              document.documentElement.inert = false
              document.documentElement.hidden = false
            }
            if (document.readyState === 'loading')
              addEventListener('DOMContentLoaded', reconnect, { once: true })
            else reconnect()
          }
          return null
        })
        .finally(() => {
          pending = null
        })
    return pending
  }
  if (binding) {
    document.documentElement.hidden = true
    addEventListener('pagehide', () => {
      document.documentElement.hidden = true
    })
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !locked) {
        document.documentElement.hidden = true
        refresh()
      }
    })
    setInterval(() => {
      if (!document.hidden && !locked && Date.now() - lastCheck > 90000) refresh()
    }, 120000)
  }
  globalThis.addEventListener?.('pageshow', (e) => {
    if (!e.persisted) return
    if (binding) {
      document.documentElement.hidden = true
      refresh()
    } else if (active()?.id !== current?.id) location.reload()
  })
  // A project exchange carries geometry, never an authority to open a local
  // native file. Preserve the mapping only inside the owner's own autosave.
  function portable(data) {
    if (!data?.workspace) return data
    const ws = { ...data.workspace }
    if (ws.browser) {
      const { id, ...settings } = ws.browser
      ws.browser = settings
    }
    if (Array.isArray(ws.design?.parts)) {
      ws.design = {
        ...ws.design,
        parts: ws.design.parts.map((part) => {
          if (!part?.browserSolid) return part
          const { browserSolid, ...geometry } = part
          return geometry
        }),
      }
    }
    return { ...data, workspace: ws }
  }
  const ready = refresh()
  return {
    current,
    portable,
    scope,
    enter,
    leave,
    storage,
    cloud,
    owner,
    hosted,
    ready,
    refresh,
    logout,
    get locked() {
      return locked
    },
  }
})()
if (typeof module !== 'undefined') module.exports = DeviceProfile
