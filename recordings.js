'use strict'
// A temporary tab-to-tab-page handoff, not a second project store. The tab
// retains a small capability. IndexedDB only receives sealed recording blocks.
globalThis.FlightRecording = (() => {
  const prefix = 'swort.flighttrace.transfer.'
  const block = 1024 * 1024
  const max = 48 * block
  const lifetime = 2 * 60 * 60 * 1000
  const valid = (id) => /^[0-9a-f]{32}$/.test(id)
  const random = (size) => crypto.getRandomValues(new Uint8Array(size))
  const hex = (bytes) => Array.from(bytes, (v) => v.toString(16).padStart(2, '0')).join('')
  const slot = (id) => DeviceProfile.scope(prefix + id)
  const unavailable = () =>
    Error(
      'Recording unavailable in this tab. Open the original CSV or send the run from World again.'
    )
  function open() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('swort.flighttrace.transfers.v1', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('index')
        request.result.createObjectStore('chunks')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(unavailable())
    })
  }
  function transaction(db, mode, work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['index', 'chunks'], mode)
      let result
      tx.oncomplete = () => resolve(result?.result)
      tx.onabort = () => reject(tx.error || unavailable())
      try {
        result = work(tx.objectStore('index'), tx.objectStore('chunks'))
      } catch (err) {
        tx.abort()
        reject(err)
      }
    })
  }
  async function prune(db) {
    const expired = []
    await transaction(db, 'readwrite', (index, chunks) => {
      const cursor = index.openCursor()
      cursor.onsuccess = () => {
        const c = cursor.result
        if (!c) return
        if (c.value.expires <= Date.now()) {
          expired.push(c.key)
          chunks.delete(IDBKeyRange.bound([c.key, 0], [c.key, 48]))
          c.delete()
        }
        c.continue()
      }
    })
    for (const id of expired) sessionStorage.removeItem(slot(id))
  }
  // A new key is generated for each run. The counter is unique within that key.
  function params(id, count, n) {
    const iv = new Uint8Array(12)
    new DataView(iv.buffer).setUint32(8, n)
    return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(id + '/' + count) }
  }
  async function storeCSV(csv, name) {
    await DeviceProfile.ready
    if (DeviceProfile.locked) throw unavailable()
    if (!globalThis.crypto?.subtle || !globalThis.indexedDB)
      throw Error('Local recording storage unavailable. Export CSV.')
    const source = new Blob([csv])
    if (!source.size || source.size > max)
      throw Error('Recording outside the 48 MiB transfer limit. Export CSV.')
    const id = hex(random(16))
    const key = random(32)
    const access = slot(id)
    const secret = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt'])
    const count = Math.ceil(source.size / block)
    const chunks = []
    for (let n = 0; n < count; n++) {
      const bytes = await source.slice(n * block, (n + 1) * block).arrayBuffer()
      chunks.push(await crypto.subtle.encrypt(params(id, count, n), secret, bytes))
    }
    const db = await open()
    try {
      await prune(db)
      if (DeviceProfile.locked) throw unavailable()
      const expires = Date.now() + lifetime
      sessionStorage.setItem(
        access,
        JSON.stringify({ name: String(name).slice(0, 160), expires, key: [...key] })
      )
      await transaction(db, 'readwrite', (index, store) => {
        index.add({ count, expires }, id)
        for (let n = 0; n < count; n++) store.add(chunks[n], [id, n])
      })
      if (DeviceProfile.locked) throw unavailable()
      return id
    } catch (err) {
      sessionStorage.removeItem(access)
      throw err
    } finally {
      db.close()
    }
  }
  async function loadCSV(id) {
    await DeviceProfile.ready
    if (!valid(id) || DeviceProfile.locked) throw unavailable()
    const access = slot(id)
    const ticket = JSON.parse(sessionStorage.getItem(access))
    if (!ticket) throw unavailable()
    const db = await open()
    try {
      await prune(db)
      const meta = await transaction(db, 'readonly', (index) => index.get(id))
      if (
        !meta ||
        meta.expires !== ticket.expires ||
        Date.now() >= meta.expires ||
        !Number.isInteger(meta.count) ||
        meta.count < 1 ||
        meta.count > 48
      )
        throw unavailable()
      const secret = await crypto.subtle.importKey(
        'raw',
        Uint8Array.from(ticket.key),
        'AES-GCM',
        false,
        ['decrypt']
      )
      const blobs = []
      for (let n = 0; n < meta.count; n++) {
        const bytes = await transaction(db, 'readonly', (_, store) => store.get([id, n]))
        if (!bytes || bytes.byteLength > block + 16) throw unavailable()
        const plain = await crypto.subtle.decrypt(params(id, meta.count, n), secret, bytes)
        blobs.push(new Blob([plain]))
      }
      if (DeviceProfile.locked || !sessionStorage.getItem(access)) throw unavailable()
      return { name: ticket.name, file: new File(blobs, 'world-flight.csv', { type: 'text/csv' }) }
    } finally {
      db.close()
    }
  }
  return { storeCSV, loadCSV }
})()
