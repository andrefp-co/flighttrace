'use strict'
// The hub and the studio use one store. Only scheduled checkpoints expire.
globalThis.Revisions = (() => {
  const scope = globalThis.DeviceProfile?.scope || ((name) => name)
  const key = scope('swort.flighttrace.autosave.1')
  const pending = scope('swort.flighttrace.pending')
  let db
  async function store(mode, act) {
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
  const add = (name, json, auto = false) =>
    store('readwrite', (s) => {
      const r = s.add({ name, time: Date.now(), json, auto })
      if (auto) {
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
  // Do not pass project data or restoration commands in a URL.
  async function stage(id) {
    const current = localStorage.getItem(key)
    const backup = current
      ? await add('Before restore · ' + (JSON.parse(current).workspace?.name || 'project'), current)
      : null
    sessionStorage.setItem(pending, JSON.stringify({ id, backup }))
  }
  async function take(current) {
    const raw = sessionStorage.getItem(pending)
    if (!raw) return
    sessionStorage.removeItem(pending)
    const { id, backup } = JSON.parse(raw)
    if ((backup ? (await get(backup))?.json : null) !== current)
      throw Error('The workspace changed in another tab. Please choose the revision again.')
    const selected = await get(id)
    if (!selected) throw Error('That revision is no longer available.')
    return JSON.parse(selected.json)
  }
  return { store, get, add, key, stage, take }
})()
