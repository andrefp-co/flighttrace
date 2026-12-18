const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { DatabaseSync } = require('node:sqlite')
const { createHash } = require('node:crypto')
const ORIGIN = 'https://swort.org'
const example = require('../teton-project.json')
const revision = { base: 0, name: 'Teton', project: example }
const path = '/api/projects/alpha/revisions'

// Exercise production SQL and the full HTTP contract without connecting to GitHub or Cloudflare.
async function setup(t) {
  const { makeWorker } = await import('../cloud/worker.mjs')
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  sql.exec(readFileSync('cloud/migrations/0001_accounts.sql', 'utf8'))
  sql.exec(readFileSync('cloud/migrations/0002_learning.sql', 'utf8'))
  sql.exec(readFileSync('cloud/migrations/0003_quotes.sql', 'utf8'))
  const DB = {
    prepare(query) {
      const stmt = sql.prepare(query)
      return {
        bind: (...args) => ({
          first: () => stmt.get(...args) ?? null,
          all: () => ({ results: stmt.all(...args) }),
          run: () => ({ meta: stmt.run(...args) }),
        }),
      }
    },
    batch(statements) {
      sql.exec('BEGIN')
      const results = statements.map((s) => s.run())
      sql.exec('COMMIT')
      return results
    },
  }
  const env = {
    PUBLIC_ORIGIN: ORIGIN,
    GITHUB_CLIENT_ID: 'client',
    GITHUB_CLIENT_SECRET: 'secret',
    DB,
  }
  const sent = []
  const worker = makeWorker(async (url, opts) => {
    sent.push({ url, opts })
    if (url === 'https://github.com/login/oauth/access_token') {
      const code = opts.body.get('code')
      return Response.json(
        code === 'invalid' ? { error: 'bad_verification_code' } : { access_token: code }
      )
    }
    if (url === 'https://api.github.com/user') {
      const id = Number(opts.headers.Authorization.slice(7))
      return Response.json({ id, login: 'engineer' + id })
    }
    throw Error('Unexpected network request')
  })
  function request(path, { method = 'GET', body, headers = {} } = {}) {
    return worker.fetch(new Request(ORIGIN + path, { method, headers, body }), env)
  }
  async function login(id) {
    const begin = await request('/api/login')
    assert.equal(begin.status, 303)
    const url = new URL(begin.headers.get('location'))
    assert.equal(url.host, 'github.com')
    assert.equal(url.searchParams.get('redirect_uri'), ORIGIN + '/api/callback')
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
    assert.equal(url.searchParams.get('scope'), '')
    const state = url.searchParams.get('state')
    const flow = begin.headers.get('set-cookie').split(';')[0]
    const callback = await request('/api/callback?code=' + id + '&state=' + state, {
      headers: { Cookie: flow },
    })
    assert.equal(callback.status, 303)
    assert.equal(callback.headers.get('location'), ORIGIN + '/hub.html')
    const form = sent.at(-2).opts.body
    assert.equal(form.get('client_secret'), 'secret')
    assert.equal(
      createHash('sha256').update(form.get('code_verifier')).digest('base64url'),
      url.searchParams.get('code_challenge')
    )
    const session = callback.headers.getSetCookie().find((v) => v.startsWith('__Host-ft_session='))
    assert.match(session, /Path=\/; Secure; HttpOnly; SameSite=Lax/)
    const Cookie = session.split(';')[0]
    const { user, csrf, limits } = await (
      await request('/api/session', { headers: { Cookie } })
    ).json()
    assert.equal(user.id, String(id))
    assert.equal(user.login, 'engineer' + id)
    assert.ok(csrf)
    assert.notEqual(
      sql
        .prepare('SELECT token_hash FROM sessions WHERE owner=? ORDER BY rowid DESC')
        .get(String(id)).token_hash,
      Cookie.split('=')[1]
    )
    const headers = {
      Cookie,
      'Content-Type': 'application/json',
      Origin: ORIGIN,
      'X-CSRF-Token': csrf,
    }
    const call = (path, method = 'GET', data, overrides = {}) =>
      request(path, { method, headers: { ...headers, ...overrides }, body: JSON.stringify(data) })
    return { call, user, limits }
  }
  return { sql, env, request, login, sent }
}

test('Cloud host and OAuth callback fail closed without network requests', async (t) => {
  const { request, env, sent } = await setup(t)
  const session = await request('/api/session')
  assert.match(session.headers.get('cache-control'), /no-store/)
  assert.equal((await session.json()).user, null)
  assert.equal((await request(path)).status, 401)
  assert.equal((await request('/api/callback?state=fake&code=12')).status, 400)
  assert.equal(sent.length, 0)
  env.PUBLIC_ORIGIN = 'https://other.invalid'
  assert.equal((await request('/api/login')).status, 503)
  env.PUBLIC_ORIGIN = ORIGIN
  delete env.GITHUB_CLIENT_SECRET
  assert.equal((await (await request('/api/session')).json()).configured, false)
  assert.equal((await request('/api/login', { headers: { Accept: 'text/html' } })).status, 503)
})

test('Cloud sessions require same-origin CSRF checks and expire on logout or timeout', async (t) => {
  const { sql, login } = await setup(t)
  const { call } = await login(12)
  assert.equal(
    (await call(path, 'POST', revision, { Origin: 'https://other.invalid' })).status,
    403
  )
  assert.equal((await call(path, 'POST', revision, { 'X-CSRF-Token': '' })).status, 403)
  assert.equal((await call(path, 'POST', revision, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal((await call(path, 'POST', { ...revision, project: {} })).status, 400)
  assert.equal((await call(path, 'POST', { ...revision, name: '🚀'.repeat(401100) })).status, 413)
  assert.equal((await call('/api/logout', 'POST', {})).status, 200)
  assert.equal((await call(path)).status, 401)
  const second = await login(12)
  sql.exec('UPDATE sessions SET expires_ms=0')
  assert.equal((await second.call(path)).status, 401)
})

test('Cloud history round-trips a real SWORT project and rejects stale edits across tabs', async (t) => {
  const { login } = await setup(t)
  const { call } = await login(15)
  const post = await call(path, 'POST', revision)
  assert.equal(post.status, 201)
  const one = await post.json()
  assert.equal(one.id, 'alpha')
  assert.equal(one.revision, 1)
  const writes = await Promise.all(
    ['One', 'Two'].map((name) => call(path, 'POST', { ...revision, base: 1, name }))
  )
  assert.deepEqual(writes.map((r) => r.status).sort(), [201, 409])
  const { projects } = await (await call('/api/projects')).json()
  assert.equal(projects.length, 1)
  assert.equal(projects[0].revision, 2)
  const { revisions } = await (await call(path)).json()
  assert.deepEqual(
    revisions.map((r) => r.revision),
    [2, 1]
  )
  assert.equal(revisions[1].bytes, Buffer.byteLength(JSON.stringify(example)))
  assert.deepEqual((await (await call(path + '/1')).json()).project, example)
  assert.equal((await call('/api/projects/alpha', 'DELETE', { base: 1 })).status, 409)
  const stranger = await login(16)
  assert.equal((await stranger.call(path + '/1')).status, 404)
  assert.deepEqual(await (await stranger.call('/api/projects')).json(), { projects: [] })
  assert.equal((await stranger.call('/api/projects/alpha', 'DELETE', { base: 2 })).status, 409)
  assert.equal((await stranger.call(path, 'POST', revision)).status, 201)
  assert.equal((await call('/api/projects/alpha', 'DELETE', { base: 2 })).status, 200)
  assert.equal((await call(path + '/1')).status, 404)
  assert.equal((await stranger.call(path + '/1')).status, 200)
})

test('Hosted plan is server-owned, permits new revisions at cap and survives another login', async (t) => {
  const { sql, login } = await setup(t)
  const { call, user, limits } = await login(9)
  assert.equal(user.plan, 'free')
  assert.equal(limits.projects, 3)
  const save = (id) =>
    call('/api/projects/' + id + '/revisions', 'POST', { ...revision, plan: 'team' })
  for (const id of ['alpha', 'beta', 'gamma']) assert.equal((await save(id)).status, 201)
  assert.equal((await save('delta')).status, 403)
  assert.equal((await call(path, 'POST', { ...revision, base: 1 })).status, 201)
  sql.exec("UPDATE accounts SET plan='pro'")
  assert.equal((await login(9)).limits.projects, 30)
  assert.equal((await save('delta')).status, 201)
  sql.exec("UPDATE accounts SET plan='team'")
  assert.equal((await login(9)).limits.projects, 150)
})

test('Cloud rejects bad OAuth codes and returns a safe link for browser navigation', async (t) => {
  const { request, sent } = await setup(t)
  const begin = await request('/api/login')
  const state = new URL(begin.headers.get('location')).searchParams.get('state')
  const Cookie = begin.headers.get('set-cookie').split(';')[0]
  const headers = { Cookie, Accept: 'text/html' }
  const denied = await request('/api/callback?code=invalid&state=' + state, { headers })
  assert.equal(denied.status, 401)
  assert.match(denied.headers.get('content-type'), /text\/html/)
  assert.match(denied.headers.get('set-cookie'), /Max-Age=0/)
  assert.match(await denied.text(), /href="\/hub.html"/)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].opts.redirect, 'manual')
  const mismatch = await request('/api/callback?code=123&state=wrong-state', { headers })
  assert.equal(mismatch.status, 400)
  assert.equal(sent.length, 1)
})

test('Cloud protects byte budgets across revisions and never trims recorded data', async (t) => {
  const { call, limits } = await (await setup(t)).login(25)
  const payload = { version: 'SWORT-1', p: {}, rows: [example.rows[0]], workspace: {} }
  const room = limits.maxBytes - Buffer.byteLength(JSON.stringify({ ...payload, notes: '' }))
  const project = { ...payload, notes: 'x'.repeat(room) }
  assert.equal(
    (await call(path, 'POST', { ...revision, project: { ...project, notes: project.notes + '1' } }))
      .status,
    413
  )
  const response = await call(path, 'POST', { ...revision, project })
  assert.equal(response.status, 201)
  assert.equal((await (await call(path + '/1')).json()).project.notes.length, room)
  // Existing records may have filled the available storage. Account quota uses stored bytes.
  const slots = Math.floor(limits.storageBytes / limits.maxBytes)
  for (let base = 1; base < slots; base++) {
    assert.equal((await call(path, 'POST', { ...revision, project, base })).status, 201)
  }
  assert.equal((await call(path, 'POST', { ...revision, project, base: slots })).status, 403)
  const { revisions } = await (await call(path)).json()
  assert.equal(revisions.length, slots)
  assert.equal(revisions[0].bytes, limits.maxBytes)
})

test('Academy sync merges simultaneous lessons for one owner and caps progress uploads', async (t) => {
  const { login } = await setup(t)
  const { call } = await login(29)
  const path = '/api/progress'
  const progress = {
    last: 'foundations/2',
    solved: { 'foundations/1': true },
    misses: { 'foundations/2': 3 },
  }
  assert.equal(
    (await call(path, 'POST', { progress }, { Origin: 'https://other.invalid' })).status,
    403
  )
  const updates = await Promise.all(
    [progress, { solved: { 'cad/2': true }, misses: { 'foundations/2': 1 } }].map((p) =>
      call(path, 'POST', { progress: p })
    )
  )
  assert.deepEqual(
    updates.map((r) => r.status),
    [200, 200]
  )
  assert.deepEqual(await (await call(path)).json(), {
    progress: { ...progress, solved: { 'cad/2': true, ...progress.solved } },
  })
  assert.equal((await call(path, 'POST', { progress: { padding: 'x'.repeat(16384) } })).status, 413)
  const peer = await login(30)
  assert.deepEqual(await (await peer.call(path)).json(), { progress: null })
})

test('swort.org opens the Hub and keeps Studio, its deep links and the API distinct', async (t) => {
  const { request, env } = await setup(t)
  env.ASSETS = { fetch: (req) => new Response(new URL(req.url).pathname) }
  for (const [path, asset] of [
    ['/', '/hub.html'],
    ['/?v=60', '/hub.html'],
    ['/index.html', '/index.html'],
    ['/?desk=freecad', '/index.html'],
    ['/?coach=best&study=joint', '/index.html'],
    ['/deck.html', '/deck.html'],
    ['/learn.html', '/learn.html'],
  ]) assert.equal(await (await request(path)).text(), asset)
  for (const path of ['/flighttrace', '/flighttrace/']) {
    const response = await request(path + '?v=60')
    assert.equal(response.status, 303)
    assert.equal(response.headers.get('location'), 'https://swort.org/?v=60')
  }
  assert.equal((await (await request('/api/session')).json()).configured, true)
})
