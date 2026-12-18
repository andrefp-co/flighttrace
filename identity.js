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
  const current = active()
  globalThis.addEventListener?.('pageshow', (e) => {
    if (e.persisted && active()?.id !== current?.id) location.reload()
  })
  const scope = (key) => (current ? key + '.' + current.id : key)
  function leave() {
    sessionStorage.removeItem(storageKey)
  }
  return { current, scope, enter, leave }
})()
if (typeof module !== 'undefined') module.exports = DeviceProfile
