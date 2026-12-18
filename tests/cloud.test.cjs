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
  sql.exec(readFileSync('cloud/migrations/0004_protection.sql', 'utf8'))
  sql.exec(readFileSync('cloud/migrations/0005_passkeys.sql', 'utf8'))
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
  const noGithub = await (await request('/api/session')).json()
  assert.equal(noGithub.configured, true)
  assert.equal(noGithub.github, false)
  assert.equal(noGithub.passkeys, true)
  env.PASSKEYS_ENABLED = 'false'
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
  assert.equal((await call(path, 'GET', undefined, { 'X-CSRF-Token': 'wrong' })).status, 403)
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
  ])
    assert.equal(await (await request(path)).text(), asset)
  for (const path of ['/flighttrace', '/flighttrace/']) {
    const response = await request(path + '?v=60')
    assert.equal(response.status, 303)
    assert.equal(response.headers.get('location'), 'https://swort.org/?v=60')
  }
  assert.equal((await (await request('/api/session')).json()).configured, true)
})

test('history uses bounded exclusive cursors and indexed heads while totals survive deletion', async (t) => {
  const { sql, login } = await setup(t)
  const { call, limits } = await login(201)
  const tiny = { version: 'SWORT-1', p: {}, rows: [{}] }
  const expectedPayload = Buffer.byteLength(JSON.stringify(tiny))
  const name = 'Sensor Ω'
  for (let base = 0; base < 31; base++) {
    assert.equal((await call(path, 'POST', { project: tiny, name, base })).status, 201)
  }
  const first = await (await call(path)).json()
  assert.equal(first.revisions.length, limits.historyPageSize)
  assert.equal(first.nextBefore, 7)
  const next = await (await call(path + '?before=' + first.nextBefore)).json()
  assert.deepEqual(
    next.revisions.map((x) => x.revision),
    [6, 5, 4, 3, 2, 1]
  )
  assert.equal(next.nextBefore, null)
  for (const query of ['0', '1.5', '-1', '1000000000', '1&before=2'])
    assert.equal((await call(path + '?before=' + query)).status, 400)
  const peer = await login(202)
  assert.deepEqual(await (await peer.call(path + '?before=8')).json(), {
    revisions: [],
    nextBefore: null,
  })
  const account = () => ({ ...sql.prepare('SELECT * FROM account_usage WHERE owner=?').get('201') })
  assert.deepEqual(account(), {
    owner: '201',
    total_revisions: 31,
    total_bytes: 31 * expectedPayload,
    metadata_bytes: 31 * (32 + Buffer.byteLength('alpha' + name + first.revisions[0].updated)),
  })
  const list = await (await call('/api/projects')).json()
  assert.equal(list.projects[0].revision, 31)
  assert.equal((await call('/api/projects/alpha', 'DELETE', { base: 31 })).status, 200)
  assert.deepEqual(account(), {
    owner: '201',
    total_revisions: 0,
    total_bytes: 0,
    metadata_bytes: 0,
  })
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM project_heads').get().n, 0)
})

test('an aborted revision cannot consume quota and concurrent writers cannot share the last slot', async (t) => {
  const { sql, login } = await setup(t)
  const { call, limits } = await login(203)
  const tiny = { version: 'SWORT-1', p: {}, rows: [{}] }
  const data = { base: 0, name: 'Board', project: tiny }
  const save = (id) => call('/api/projects/' + id + '/revisions', 'POST', data)
  sql.exec(
    "CREATE TRIGGER interrupted AFTER UPDATE ON account_usage BEGIN SELECT RAISE(ABORT, 'internal test detail'); END"
  )
  assert.equal((await save('starter')).status, 201)
  const before = sql.prepare('SELECT * FROM account_usage').get()
  const aborted = await save('interrupted')
  assert.equal(aborted.status, 503)
  assert.doesNotMatch(await aborted.text(), /internal test detail/)
  assert.deepEqual(sql.prepare('SELECT * FROM account_usage').get(), before)
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM project_heads').get().n, 1)
  sql.exec('DROP TRIGGER interrupted')
  const payload = JSON.stringify(tiny)
  const record = sql.prepare('INSERT INTO revisions VALUES(?,?,?,?,?,?,?)')
  for (let i = 2; i < limits.revisions; i++)
    record.run('203', 'starter', i, 'Board', '2026-01-01', Buffer.byteLength(payload), payload)
  const both = await Promise.all(['a', 'b'].map(save))
  assert.deepEqual(both.map((x) => x.status).sort(), [201, 403])
  assert.equal(
    sql.prepare('SELECT total_revisions AS n FROM account_usage').get().n,
    limits.revisions
  )
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM revisions').get().n, limits.revisions)
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(), [])
})

test('metadata has an independent budget in UTF-8 bytes', async (t) => {
  const { sql, login } = await setup(t)
  const { call, limits } = await login(204)
  const payload = JSON.stringify({ version: 'SWORT-1', p: {}, rows: [{}] })
  const record = sql.prepare('INSERT INTO revisions VALUES(?,?,?,?,?,?,?)')
  const name = '温'.repeat(100)
  const updated = '2026-01-01T01:01:01.000Z'
  const cap = Math.floor(limits.metadataBytes / (32 + Buffer.byteLength('alpha' + name + updated)))
  assert.ok(cap < limits.revisions)
  for (let i = 1; i <= cap; i++)
    record.run('204', 'alpha', i, name, updated, Buffer.byteLength(payload), payload)
  const post = await call(path, 'POST', { base: cap, name, project: JSON.parse(payload) })
  assert.equal(post.status, 403)
  const row = sql.prepare('SELECT * FROM account_usage').get()
  assert.equal(row.total_revisions, cap)
  assert.ok(row.total_bytes < limits.storageBytes)
})

test('migration preserves existing projects and replaces legacy reply addresses with account-only responses', async (t) => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const migrate = (f) => db.exec(readFileSync('cloud/migrations/' + f + '.sql', 'utf8'))
  for (const f of ['0001_accounts', '0002_learning', '0003_quotes']) migrate(f)
  db.exec(`INSERT INTO accounts(id,login) VALUES ('88','dev');
    INSERT INTO revisions VALUES('88','b',1,'é','today',2,'{}'),('88','b',2,'a','today',2,'{}');
    INSERT INTO quote_requests(reference,owner,request_key,created_ms,contact,brief,consent_version)
      VALUES('A','88','B',1,'placeholder@example.org','{}',1);`)
  migrate('0004_protection')
  const usage = db.prepare('SELECT * FROM account_usage').get()
  assert.equal(usage.total_revisions, 2)
  assert.equal(usage.total_bytes, 4)
  assert.equal(usage.metadata_bytes, 79)
  assert.equal(db.prepare('SELECT head FROM project_heads').get().head, 2)
  const quote = db.prepare('SELECT * FROM quote_requests').get()
  assert.equal(Object.hasOwn(quote, 'contact'), false)
  assert.equal(quote.reference, 'A')
  assert.equal(quote.consent_version, 1)
  assert.equal(quote.reply, null)
  db.exec("DELETE FROM accounts WHERE id='88'")
  for (const name of ['account_usage', 'revisions', 'project_heads', 'quote_requests'])
    assert.equal(db.prepare('SELECT count(*) n FROM ' + name).get().n, 0)
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
})

test('source limits apply before network or session work and share counts across Worker isolates', async (t) => {
  const { makeWorker } = await import('../cloud/worker.mjs')
  const { env, sql, request, sent } = await setup(t)
  let now = 1800000000000
  t.mock.method(Date, 'now', () => now)
  const logs = []
  t.mock.method(console, 'warn', (line) => logs.push(line))
  env.AUTH_LIMIT = { limit: async () => ({ success: false }) }
  const blocked = await request('/api/login')
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers.get('retry-after'), '60')
  assert.equal(sql.prepare('SELECT count(*) n FROM api_windows').get().n, 0)
  delete env.AUTH_LIMIT
  const headers = { 'CF-Connecting-IP': '2001:db8:aaaa::1' }
  for (let i = 0; i < 20; i++) assert.equal((await request('/api/login', { headers })).status, 303)
  const other = makeWorker()
  const get = () =>
    other.fetch(
      new Request(ORIGIN + '/api/login', { headers: { 'CF-Connecting-IP': '2001:db8:aaaa::ff' } }),
      env
    )
  assert.equal((await get()).status, 429)
  assert.equal(sent.length, 0)
  assert.doesNotMatch(JSON.stringify(logs), /aaaa|github|cookie|secret/i)
  assert.match(sql.prepare('SELECT bucket FROM api_windows').get().bucket, /^[\w-]{43}$/)
  now += 60000
  assert.equal((await get()).status, 303)
})

test('owner limits count malformed updates across networks, preserve logout, separate history and reads', async (t) => {
  const { login } = await setup(t)
  t.mock.method(Date, 'now', () => 1800000000000)
  t.mock.method(console, 'warn', () => {})
  const { call } = await login(207)
  for (let i = 0; i < 40; i++) {
    const response = await call(path, 'POST', {}, { 'CF-Connecting-IP': '192.0.2.' + (i + 1) })
    assert.equal(response.status, 400)
  }
  const blocked = await call(path, 'POST', {})
  assert.equal(blocked.status, 429)
  assert.equal(blocked.headers.get('retry-after'), '60')
  for (let i = 0; i < 60; i++) assert.equal((await call(path)).status, 200)
  assert.equal((await call(path)).status, 429)
  assert.equal((await call('/api/projects')).status, 200)
  assert.equal((await call('/api/logout', 'POST', {})).status, 200)
})

test('passkey ceremony is exact-origin, cookie-bound, short-lived, single use, isolated from caller-supplied identity', async (t) => {
  const { env, request, sql, sent } = await setup(t)
  delete env.GITHUB_CLIENT_SECRET
  delete env.GITHUB_CLIENT_ID
  let now = 1800000000000
  t.mock.method(Date, 'now', () => now)
  const begin = '/api/passkey/register/begin'
  const finish = '/api/passkey/register/finish'
  const post = (path, body = {}, extra = {}) =>
    request(path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        Origin: ORIGIN,
        'X-FlightTrace-Auth': 'passkey-v1',
        'Content-Type': 'application/json',
        ...extra,
      },
    })
  assert.equal((await post(begin, {}, { Origin: 'https://other.invalid' })).status, 403)
  assert.equal((await post(begin, {}, { 'X-FlightTrace-Auth': '' })).status, 403)
  assert.equal((await post(begin, {}, { 'Sec-Fetch-Site': 'cross-site' })).status, 403)
  assert.equal((await post(begin, { id: '12', login: 'alice' })).status, 400)
  assert.equal((await request(begin)).status, 405)
  const start = await post(begin)
  const opts = await start.json()
  assert.equal(opts.rp.id, 'swort.org')
  assert.match(Buffer.from(opts.user.id, 'base64url').toString(), /^pk_[a-f0-9]{32}$/)
  assert.equal(opts.authenticatorSelection.residentKey, 'required')
  assert.equal(opts.authenticatorSelection.userVerification, 'required')
  assert.match(
    start.headers.get('set-cookie'),
    /__Host-ft_passkey=.*Max-Age=180; Path=\/; Secure; HttpOnly/
  )
  const Cookie = start.headers.get('set-cookie').split(';')[0]
  assert.equal((await post(finish)).status, 401)
  assert.equal(sql.prepare('SELECT count(*) n FROM key_challenges').get().n, 1)
  assert.equal((await post(finish, { credential: { id: 'invalid' } }, { Cookie })).status, 401)
  assert.equal(sql.prepare('SELECT count(*) n FROM key_challenges').get().n, 0)
  assert.equal((await post(finish, {}, { Cookie })).status, 401)
  const waiting = await post(begin)
  now += 181000
  assert.equal(
    (await post(finish, {}, { Cookie: waiting.headers.get('set-cookie').split(';')[0] })).status,
    401
  )
  assert.equal(sql.prepare('SELECT count(*) n FROM accounts').get().n, 0)
  assert.equal(sql.prepare('SELECT count(*) n FROM sessions').get().n, 0)
  assert.equal(sent.length, 0)
})
