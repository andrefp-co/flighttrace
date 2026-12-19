'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const fs = require('node:fs')
const code = ['identity', 'revisions']
  .map((file) => fs.readFileSync(require.resolve('../' + file + '.js'), 'utf8'))
  .join('\n;')
class Storage {
  getItem(key) {
    return this[key] ?? null
  }
  setItem(key, value) {
    this[key] = String(value)
  }
  removeItem(key) {
    delete this[key]
  }
}
const example = {
  version: 'SWORT-1',
  workspace: {
    name: 'Private assembly',
    browser: { id: 'native-identity', plane: 'YZ', favorites: ['symbols/one'] },
    design: { parts: [{ browserSolid: 'native-identity', shape: { points: [1, 2, 3] } }] },
  },
}
const cloud = (id, csrf = 'test-session') => ({ configured: true, user: { id }, csrf })
function browser() {
  const localStorage = new Storage(),
    tabs = []
  let state = null
  function load(sessionStorage) {
    const events = {}
    const document = {
      documentElement: { hidden: false },
      body: { replaceChildren() {} },
      querySelectorAll: () => [],
      addEventListener(type, fn) {
        events[type] = fn
      },
      createElement() {
        return {}
      },
    }
    const ctx = {
      localStorage,
      sessionStorage,
      crypto,
      atob,
      btoa,
      TextEncoder,
      Blob,
      TextDecoder,
      AbortSignal,
      document,
      location: {
        origin: 'https://swort.org',
        reload() {
          ctx.reloaded = true
        },
      },
      history: { replaceState() {} },
      addEventListener: document.addEventListener,
      fetch: async () => {
        if (state === 'offline') throw Error('offline')
        return Response.json(state || { user: null })
      },
      setInterval() {},
      events,
    }
    ctx.window = ctx
    vm.runInNewContext(code, ctx)
    return ctx
  }
  async function tab(storage = new Storage()) {
    let ctx = load(storage)
    for (let i = 0; i < 2; i++) {
      await ctx.DeviceProfile.ready
      if (!ctx.reloaded) break
      ctx = load(storage)
    }
    assert.ok(!ctx.reloaded, 'account should bind with at most one reload')
    tabs.push(ctx)
    return ctx
  }
  function deliver() {
    const key = 'swort.private.changed.v1'
    for (const ctx of tabs) ctx.events.storage({ key, newValue: localStorage.getItem(key) })
  }
  return {
    localStorage,
    tab,
    deliver,
    load,
    session(next) {
      state = next
    },
  }
}

test('cloud copies, revision backups and course history clear on logout across tabs without altering guest data', async () => {
  const env = browser()
  env.localStorage.setItem('swort.flighttrace.autosave.1', 'deliberate guest copy')
  env.localStorage.setItem('swort.academy.v1', 'guest progress')
  env.session(cloud('10'))
  const a = await env.tab(),
    second = await env.tab()
  for (const tab of [a, second]) {
    const { DeviceProfile: P, Revisions: R } = tab
    assert.equal(P.cloud, true)
    assert.equal(P.storage(), tab.sessionStorage)
    P.storage().setItem(P.scope('swort.academy.v1'), 'private progress')
    await R.restorePrivate(example)
    assert.doesNotMatch(P.storage().getItem(R.key), /native-identity/)
    await R.add('work', JSON.stringify(example))
    assert.equal((await R.store('readonly', (s) => s.getAll())).length, 1)
  }
  assert.doesNotMatch(JSON.stringify(env.localStorage), /Private assembly|private progress/)
  env.session(null)
  a.DeviceProfile.logout()
  env.deliver()
  for (const tab of [a, second]) {
    assert.equal(tab.DeviceProfile.locked, true)
    assert.throws(() => tab.DeviceProfile.storage())
    assert.equal(Object.keys(tab.sessionStorage).length, 0)
  }
  const guest = await env.tab(a.sessionStorage)
  assert.equal(guest.DeviceProfile.storage().getItem(guest.Revisions.key), 'deliberate guest copy')
  assert.equal(guest.DeviceProfile.storage().getItem('swort.academy.v1'), 'guest progress')
})
test('a new login revokes the prior account and encrypted copies require the right owner, project and password', async () => {
  const env = browser()
  env.session(cloud('20'))
  const a = await env.tab(),
    phrase = 'random local test string'
  await a.Revisions.restorePrivate(example)
  await a.Revisions.seal('alpha', phrase, example)
  const slot = await a.Revisions.vaultSlot('alpha')
  const encrypted = env.localStorage.getItem(slot)
  assert.ok(encrypted)
  assert.doesNotMatch(encrypted, /Private assembly|native-identity|random local/)
  assert.equal((await a.Revisions.unseal('alpha', phrase)).workspace.name, 'Private assembly')
  await assert.rejects(a.Revisions.unseal('alpha', 'incorrect passphrase'), /unlock/)
  env.localStorage.setItem(await a.Revisions.vaultSlot('beta'), encrypted)
  await assert.rejects(a.Revisions.unseal('beta', phrase), /unlock/)
  env.session(cloud('pk_' + 'e'.repeat(32), 'second-session'))
  const b = await env.tab()
  env.deliver()
  assert.equal(a.DeviceProfile.locked, true)
  assert.equal(b.DeviceProfile.storage().getItem(b.Revisions.key), null)
  const other = await b.Revisions.vaultSlot('alpha')
  assert.notEqual(slot, other)
  env.localStorage.setItem(other, encrypted)
  await assert.rejects(b.Revisions.unseal('alpha', phrase), /unlock/)
})
test('restored tabs fail closed offline and cannot revive private state after a session rotation', async () => {
  const env = browser()
  env.session(cloud('42'))
  const a = await env.tab()
  await a.Revisions.restorePrivate(example)
  env.session('offline')
  const suspended = env.load(a.sessionStorage)
  assert.throws(() => suspended.DeviceProfile.storage())
  await suspended.DeviceProfile.ready
  assert.equal(suspended.DeviceProfile.locked, true)
  assert.throws(() => suspended.DeviceProfile.storage())
  env.session(cloud('42', 'rotation'))
  const fresh = await env.tab(a.sessionStorage)
  assert.equal(fresh.DeviceProfile.storage().getItem(fresh.Revisions.key), null)
  assert.doesNotMatch(JSON.stringify(fresh.sessionStorage), /Private assembly/)
})
test('portable project detaches native identities without altering geometry, bookmarks or the source', async () => {
  const env = browser()
  const { DeviceProfile: P } = await env.tab()
  const copy = P.portable(example)
  assert.doesNotMatch(JSON.stringify(copy), /native-identity/)
  assert.equal(copy.workspace.browser.plane, 'YZ')
  assert.equal(copy.workspace.design.parts[0].shape.points[1], 2)
  assert.equal(copy.workspace.browser.favorites[0], 'symbols/one')
  assert.equal(example.workspace.browser.id, 'native-identity')
  assert.equal(example.workspace.design.parts[0].browserSolid, 'native-identity')
})
test('portable backups unlock across tabs with user consent and never expose cleartext in the file', async () => {
  const a = await browser().tab(),
    b = await browser().tab()
  const phrase = 'test fixture correct private phrase'
  const sealed = await a.Revisions.lockedFile(phrase, example)
  assert.ok(!sealed.includes('Private assembly'))
  assert.notEqual(await a.Revisions.lockedFile(phrase, example), sealed)
  assert.equal((await b.Revisions.unlockFile(phrase, sealed)).workspace.name, 'Private assembly')
  await assert.rejects(b.Revisions.unlockFile('different passphrase', sealed), /unlock/)
  await assert.rejects(b.Revisions.unlockFile(phrase, JSON.stringify(example)), /unlock/)
  assert.equal(b.DeviceProfile.storage().getItem(b.Revisions.key), null)
})
