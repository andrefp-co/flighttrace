'use strict'
// The hub and the studio use one store. Only scheduled checkpoints expire.
globalThis.Revisions = (() => {
  const scope = globalThis.DeviceProfile?.scope || ((name) => name)
  const key = scope('swort.flighttrace.autosave.1')
  const pending = scope('swort.flighttrace.pending')
  let db
  async function store(mode, act) {
    // Preserve the same history controls in signed-in tabs without putting
    // cloud documents into IndexedDB or the guest/profile revision history.
    if (DeviceProfile.cloud) {
      const snapshots = scope('snapshots')
      const storage = DeviceProfile.storage()
      const records = JSON.parse(storage.getItem(snapshots)) || []
      const result = act({
        get: (id) => records.find((entry) => entry.id === id),
        getAll: () => records,
        delete(id) {
          const at = records.findIndex((entry) => entry.id === id)
          if (at !== -1) records.splice(at, 1)
        },
        add(entry) {
          const id = crypto.randomUUID()
          records.push({ ...entry, id })
          return id
        },
      })
      if (mode === 'readwrite') storage.setItem(snapshots, JSON.stringify(records))
      return result
    }
    if (!globalThis.indexedDB) throw Error('Snapshots are unavailable. Export JSON to keep a copy.')
    if (!db)
      db = await new Promise((resolve, reject) => {
        const r = indexedDB.open(scope('flighttrace-projects'), 1)
        r.onupgradeneeded = () =>
          r.result.createObjectStore('versions', { keyPath: 'id', autoIncrement: true })
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      })
    return new Promise((resolve, reject) => {
      const tx = db.transaction('versions', mode),
        r = act(tx.objectStore('versions'))
      tx.oncomplete = () => resolve(r.result)
      tx.onabort = () => reject(tx.error)
    })
  }
  const get = (id) => store('readonly', (s) => s.get(id))
  const add = (name, json, auto = false, damaged = false) =>
    store('readwrite', (s) => {
      const r = s.add({ name, time: Date.now(), json, auto, ...(damaged && { damaged }) })
      if (auto && !DeviceProfile.cloud) {
        let remaining = 10
        const c = s.openCursor(null, 'prev')
        c.onsuccess = () => {
          const cursor = c.result
          if (!cursor) return
          if (cursor.value.auto && remaining-- <= 0) cursor.delete()
          cursor.continue()
        }
      }
      return r
    })
  // A damaged working copy is evidence. Keep its original string in a
  // non-expiring, download-only revision. Never send it through JSON.parse
  // again as part of a restore or slip it into a different user's history.
  function project(text) {
    const data = JSON.parse(text)
    if (data?.version !== 'SWORT-1' || !Array.isArray(data.rows) || !data.rows.length || !data.p)
      throw Error('This revision does not contain a FlightTrace recording.')
    return data
  }
  function selectedProject(entry) {
    if (!entry || entry.damaged) throw Error('Choose an intact revision.')
    try {
      return project(entry.json)
    } catch {
      throw Error('The selected revision is unreadable. Your working copy is unchanged.')
    }
  }
  function unchanged(expected) {
    if (DeviceProfile.storage().getItem(key) !== expected)
      throw Error('The workspace changed in another tab. Please choose the revision again.')
  }
  // Do not pass project data or restoration commands in a URL.
  async function stage(id, { expected, damaged = false } = {}) {
    const current = DeviceProfile.storage().getItem(key)
    if (expected !== undefined) unchanged(expected)
    const selected = await get(id)
    selectedProject(selected)
    let backup = null
    if (current !== null) {
      let name
      try {
        name = project(current).workspace?.name || 'project'
      } catch {
        damaged = true
      }
      if (
        damaged &&
        !confirm(
          'Restore “' +
            selected.name +
            '”? The unreadable working copy will be kept as a download-only backup ' +
            (DeviceProfile.cloud ? 'in this tab until sign-out.' : 'on this device.') +
            ' Export any unsaved edits before proceeding.'
        )
      )
        return false
      unchanged(current)
      backup = await add(
        damaged ? 'Unreadable working copy' : 'Before restore · ' + name,
        current,
        false,
        damaged
      )
    }
    unchanged(current)
    sessionStorage.setItem(pending, JSON.stringify({ id, backup }))
    return true
  }
  async function take(current) {
    const raw = sessionStorage.getItem(pending)
    if (!raw) return
    sessionStorage.removeItem(pending)
    const { id, backup } = JSON.parse(raw)
    if ((backup ? (await get(backup))?.json : null) !== current)
      throw Error('The workspace changed in another tab. Please choose the revision again.')
    const selected = await get(id)
    unchanged(current)
    return selectedProject(selected)
  }
  // No automatic migration from anonymous or legacy stores. A deliberate
  // restore swaps only this tab's copy and backs up existing work first.
  async function restorePrivate(project) {
    if (!DeviceProfile.cloud) throw Error('Sign in to restore a cloud revision.')
    const current = DeviceProfile.storage().getItem(key)
    const next = JSON.stringify(DeviceProfile.portable(project))
    if (current === next) return
    const backup = current
      ? await add('Before restore · ' + (JSON.parse(current).workspace?.name || 'project'), current)
      : null
    try {
      const storage = DeviceProfile.storage()
      if (storage.getItem(key) !== current) throw Error('The project changed. Try again.')
      storage.setItem(key, next)
      storage.removeItem(pending)
    } catch (err) {
      if (backup && !DeviceProfile.locked) await store('readwrite', (s) => s.delete(backup))
      throw err
    }
  }

  // Opt-in backup, one slot per signed-in account and cloud project. The
  // password and non-exportable key never enter a persistent store. AEAD
  // binds the encrypted document to its slot, even if ciphertext is moved.
  const utf = new TextEncoder()
  const base64 = (bytes) => {
    let binary = ''
    for (let i = 0; i < bytes.length; i += 16384)
      binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
    return btoa(binary)
  }
  const from64 = (input) => Uint8Array.from(atob(input), (c) => c.charCodeAt(0))
  async function vaultSlot(id) {
    if (!DeviceProfile.cloud || !/^[\w-]{1,64}$/.test(id))
      throw Error('Choose a cloud project first.')
    DeviceProfile.storage()
    const bytes = utf.encode(JSON.stringify([DeviceProfile.owner, id]))
    const slot =
      'swort.sealed.v1.' + base64(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    DeviceProfile.storage()
    return slot
  }
  async function derive(password, salt, mode) {
    if (!password || password.length < 12 || password.length > 256)
      throw Error('Use 12 to 256 characters.')
    const key = await crypto.subtle.importKey('raw', utf.encode(password), 'PBKDF2', false, [
      'deriveKey',
    ])
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
      key,
      { name: 'AES-GCM', length: 256 },
      false,
      [mode]
    )
  }
  async function encrypt(slot, password, project) {
    const salt = crypto.getRandomValues(new Uint8Array(16))
    const iv = crypto.getRandomValues(new Uint8Array(12))
    const key = await derive(password, salt, 'encrypt')
    const data = utf.encode(JSON.stringify(DeviceProfile.portable(project)))
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', additionalData: utf.encode(slot), iv },
      key,
      data
    )
    DeviceProfile.storage()
    return [base64(salt), base64(iv), base64(new Uint8Array(ciphertext))]
  }
  async function seal(id, password, project) {
    const slot = await vaultSlot(id)
    const encrypted = await encrypt(slot, password, project)
    DeviceProfile.storage()
    localStorage.setItem(slot, JSON.stringify(encrypted))
  }
  async function decrypt(slot, password, parts) {
    try {
      if (!Array.isArray(parts) || parts.length !== 3 || parts.some((v) => typeof v !== 'string'))
        throw Error()
      const [s, v, c] = parts
      if (s.length !== 24 || v.length !== 16 || from64(s).length !== 16 || from64(v).length !== 12)
        throw Error()
      const key = await derive(password, from64(s), 'decrypt')
      const clear = await crypto.subtle.decrypt(
        { name: 'AES-GCM', additionalData: utf.encode(slot), iv: from64(v) },
        key,
        from64(c)
      )
      DeviceProfile.storage()
      return DeviceProfile.portable(JSON.parse(new TextDecoder().decode(clear)))
    } catch {
      throw Error('Could not unlock this project. Check the passphrase and account.')
    }
  }
  async function unseal(id, password) {
    const slot = await vaultSlot(id)
    return decrypt(slot, password, JSON.parse(localStorage.getItem(slot)))
  }
  // Shareable offline file has a distinct authenticated context. Device vault
  // entries stay bound to the original account and slot as before.
  const format = 'SWORT-LOCKED-1'
  async function lockedFile(password, project) {
    if (new Blob([JSON.stringify(project)]).size > 12e6)
      throw Error('Encrypted backups support projects up to 12 MB.')
    return JSON.stringify({ format, encrypted: await encrypt(format, password, project) })
  }
  async function unlockFile(password, raw) {
    if (typeof raw !== 'string' || raw.length > 17e6)
      throw Error('Choose an encrypted backup under 17 MB.')
    try {
      const packet = JSON.parse(raw)
      if (packet?.format !== format) throw Error()
      return await decrypt(format, password, packet.encrypted)
    } catch {
      throw Error('Could not unlock this backup. Check the file and passphrase.')
    }
  }
  return {
    store,
    get,
    add,
    key,
    stage,
    take,
    restorePrivate,
    vaultSlot,
    seal,
    unseal,
    lockedFile,
    unlockFile,
  }
})()
