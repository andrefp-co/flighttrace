const { test } = require('node:test')
const assert = require('node:assert/strict')
const { DatabaseSync } = require('node:sqlite')
const { readFileSync } = require('node:fs')
const { summary, describe } = require('../quote')
const { demo } = require('../layout')
const project = {
  workspace: { multilayer: demo(), scripts: ['private firmware'], monitor: 'private monitor' },
}
const payload = (patch = {}) => ({
  consent: true,
  key: crypto.randomUUID(),
  brief: {
    reference: 'Board A',
    service: 'PCB assembly',
    quantity: 5,
    finish: 'Supplier recommendation',
    sourcing: 'SWORT sources parts',
    board: summary(project),
    notes: 'Lead free\nAssembly inspection',
  },
  ...patch,
})

async function site(t) {
  const { handleQuote } = await import('../cloud/quotes.mjs')
  const store = new DatabaseSync(':memory:')
  t.after(() => store.close())
  for (const migration of ['0001_accounts', '0003_quotes', '0004_protection', '0005_passkeys'])
    store.exec(readFileSync('cloud/migrations/' + migration + '.sql', 'utf8'))
  store.exec("INSERT INTO accounts (id,login) VALUES ('abc','one'), ('def','two')")
  const env = {
    DB: {
      prepare(sql) {
        const stmt = store.prepare(sql)
        return {
          bind: (...args) => ({
            first: () => stmt.get(...args),
            all: () => ({ results: stmt.all(...args) }),
            run: () => ({ meta: stmt.run(...args) }),
          }),
        }
      },
    },
  }
  const call = (
    data,
    owner = 'abc',
    method = data === undefined ? 'GET' : 'POST',
    contentType = 'application/json',
    query = ''
  ) => {
    const request = new Request('https://swort.org/api/quotes' + query, {
      method,
      headers: { 'Content-Type': contentType },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    return handleQuote(request, env, owner ? { id: owner } : null)
  }
  return { store, call, env }
}
test('Quote form sends only aggregate counts and board extents', () => {
  const b = summary(project)
  assert.deepEqual(b, {
    width: 40,
    height: 40,
    layers: 4,
    thickness: 1.6,
    placements: project.workspace.multilayer.parts.length,
  })
  const text = describe(payload().brief)
  assert.match(text, /40 × 40 mm/)
  assert.doesNotMatch(text, /private|ICM|STM|SDA|firmware|@/)
  assert.equal(summary(null), null)
  assert.equal(
    summary({
      workspace: {
        multilayer: {
          ...demo(),
          outline: [
            [30, 10],
            [0, -10],
            [0, 10],
          ],
        },
      },
    }).height,
    20
  )
  assert.equal(
    summary({
      workspace: {
        multilayer: {
          ...demo(),
          outline: [
            [30, 10],
            [0, Infinity],
            [0, 10],
          ],
        },
      },
    }),
    null
  )
})
test('One quote receipt per account and request key, local status with no email or brief in the listing', async (t) => {
  const { call, store } = await site(t)
  const p = payload()
  const created = await call(p)
  assert.equal(created.status, 201)
  const result = await created.json()
  assert.match(result.reference, /^SW-[A-F0-9]{20}$/)
  assert.equal(result.status, 'requested')
  const retry = await call(p)
  assert.equal(retry.status, 200)
  assert.deepEqual(await retry.json(), result)
  assert.equal((await call({ ...p, email: 'other@example.org' })).status, 400)
  assert.equal((await call({ ...p, brief: { ...p.brief, quantity: 6 } })).status, 409)
  assert.deepEqual((await (await call(undefined, 'def')).json()).requests, [])
  const other = await call(p, 'def')
  assert.notEqual((await other.json()).reference, result.reference)
  const list = await call()
  assert.match(list.headers.get('Cache-Control'), /no-store/)
  assert.deepEqual((await list.json()).requests, [result])
  const row = store.prepare("SELECT * FROM quote_requests WHERE owner='abc'").get()
  assert.deepEqual(JSON.parse(row.brief), p.brief)
  assert.equal(row.consent_version, 2)
  assert.equal(Object.hasOwn(row, 'contact'), false)
  assert.equal(row.owner, 'abc')
  store.exec("UPDATE quote_requests SET status='reviewing' WHERE owner='abc'")
  assert.equal((await (await call()).json()).requests[0].status, 'reviewing')
})
test('Reject unauthenticated, unconsented, malformed and oversized requests', async (t) => {
  const { call } = await site(t)
  const p = payload()
  assert.equal((await call(p, null)).status, 401)
  assert.equal((await call(p, 'abc', 'PUT')).status, 405)
  assert.equal((await call(p, 'abc', 'POST', 'text/plain')).status, 415)
  assert.equal((await call({ notes: 'é'.repeat(5000) })).status, 413)
  for (const patch of [
    { consent: false },
    { consent: 'true' },
    { key: '' },
    { key: '-'.repeat(36) },
    { email: 'bad\nemail@x.com' },
    { project },
  ]) {
    assert.equal((await call(payload(patch))).status, 400)
  }
  for (const changed of [
    { board: null, notes: '' },
    { quantity: 1.1 },
    { quantity: 0 },
    { quantity: 100001 },
    { notes: 'x'.repeat(601) },
    { reference: ' ' },
    { service: 'Bare PCB' },
    { service: 'Bare PCB', sourcing: 'None' },
    { finish: 'unknown' },
    { sourcing: 'None' },
    { board: { ...p.brief.board, width: -1 } },
    { board: { ...p.brief.board, outline: [] } },
  ]) {
    assert.equal((await call({ ...p, brief: { ...p.brief, ...changed } })).status, 400)
  }
  assert.deepEqual((await (await call()).json()).requests, [])
  assert.equal(
    (
      await call({
        ...p,
        brief: { ...p.brief, board: null, notes: 'Single-sided custom size, details to follow' },
      })
    ).status,
    201
  )
})
test('Bare board briefs omit the population count', async (t) => {
  const { call, store } = await site(t)
  const p = payload()
  p.brief.service = 'Bare PCB'
  p.brief.sourcing = 'None'
  p.brief.board.placements = null
  assert.equal((await call(p)).status, 201)
  assert.doesNotMatch(describe(p.brief), /placements/)
  const saved = store.prepare('SELECT brief FROM quote_requests').get()
  assert.equal(JSON.parse(saved.brief).board.placements, null)
})
test('Per-account rolling limit is independent of retries and resets after a day', async (t) => {
  const { call, store } = await site(t)
  const original = payload()
  assert.equal((await call(original)).status, 201)
  for (let i = 0; i < 4; i++) assert.equal((await call(payload())).status, 201)
  const limited = await call(payload())
  assert.equal(limited.status, 429)
  assert.ok(Number(limited.headers.get('Retry-After')) > 0)
  assert.equal((await call(original)).status, 200)
  assert.equal((await call(payload(), 'def')).status, 201)
  store.exec("UPDATE quote_requests SET created_ms=created_ms-86401000 WHERE owner='abc'")
  assert.equal((await call(payload())).status, 201)
})
test('Quote route requires an authenticated account, correct origin and session CSRF token', async (t) => {
  const { createHash, randomBytes } = require('node:crypto')
  const { makeWorker } = await import('../cloud/worker.mjs')
  const { store, env } = await site(t)
  const origin = 'https://swort.org'
  Object.assign(env, {
    PUBLIC_ORIGIN: origin,
    GITHUB_CLIENT_ID: 'client',
    GITHUB_CLIENT_SECRET: 'stub',
  })
  const worker = makeWorker(() => assert.fail('No third-party contact during quote processing'))
  const token = randomBytes(32).toString('base64url')
  const Cookie = '__Host-ft_session=' + token
  store
    .prepare('INSERT INTO sessions (owner,token_hash,expires_ms) VALUES (?,?,?)')
    .run('abc', createHash('sha256').update(token).digest('base64url'), Date.now() + 60000)
  const get = (path, headers) => worker.fetch(new Request(origin + path, { headers }), env)
  assert.equal((await get('/api/quotes')).status, 401)
  const { csrf } = await (await get('/api/session', { Cookie })).json()
  const request = payload()
  const submit = (patch) =>
    worker.fetch(
      new Request(origin + '/api/quotes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrf,
          Origin: origin,
          Cookie,
          ...patch,
        },
        body: JSON.stringify(request),
      }),
      env
    )
  assert.equal((await submit({ Cookie: '' })).status, 401)
  assert.equal((await submit({ Origin: 'https://example.org' })).status, 403)
  assert.equal((await submit({ 'X-CSRF-Token': 'wrong' })).status, 403)
  const list = async () => (await (await get('/api/quotes', { Cookie })).json()).requests
  assert.deepEqual(await list(), [])
  const response = await submit()
  assert.equal(response.status, 201)
  assert.deepEqual(await list(), [await response.json()])
})

test('private replies are scoped to the account and expire even before physical cleanup runs', async (t) => {
  const { call, store, env } = await site(t)
  const owner = await call(payload())
  const { reference } = await owner.json()
  store
    .prepare("UPDATE quote_requests SET reply=?,status='quoted' WHERE reference=?")
    .run('Estimate pending supplier review', reference)
  store
    .prepare('INSERT INTO quote_audit VALUES(?,?,?,?)')
    .run(reference, 'staff01', 'reply', Date.now())
  const list = async (id) => (await (await call(undefined, id)).json()).requests
  assert.equal((await list('abc'))[0].reply, 'Estimate pending supplier review')
  assert.deepEqual(await list('def'), [])
  store.exec('UPDATE quote_requests SET created_ms=created_ms-2592000000')
  assert.deepEqual(await list('abc'), [])
  const { makeWorker } = await import('../cloud/worker.mjs')
  await makeWorker().scheduled({}, env)
  assert.equal(store.prepare('SELECT count(*) n FROM quote_requests').get().n, 0)
  assert.equal(store.prepare('SELECT count(*) n FROM quote_audit').get().n, 0)
})

test('pilot requests have a separate history without billing or entitlement changes', async (t) => {
  const { call, store } = await site(t)
  const pilot = (data, owner = 'abc', query = '?kind=pilot') =>
    call(data, owner, undefined, undefined, query)
  const request = payload({ brief: { plan: 'Pro', goal: 'history', projects: 18 } })
  assert.equal((await pilot(request, null)).status, 401)
  assert.equal((await pilot({ ...request, consent: false })).status, 400)
  assert.equal((await pilot(request, 'abc', '?kind=pilot&kind=pilot')).status, 400)
  assert.equal((await pilot(request, 'abc', '?kind=unknown')).status, 400)
  assert.equal((await call(request)).status, 400)
  assert.equal((await pilot(payload())).status, 400)
  for (const change of [
    { plan: 'free' },
    { goal: 'custom' },
    { projects: 0 },
    { projects: 10000 },
    { projects: 1.1 },
    { projects: '1' },
    { email: 'bad@example.com' },
    { price: 1 },
    { project },
  ]) {
    assert.equal((await pilot({ ...request, brief: { ...request.brief, ...change } })).status, 400)
  }
  const created = await pilot(request)
  assert.equal(created.status, 201)
  const receipt = await created.json()
  assert.match(receipt.reference, /^SWP-[A-F0-9]{20}$/)
  assert.deepEqual(await (await pilot(request)).json(), receipt)
  assert.equal(
    (await pilot({ ...request, brief: { ...request.brief, plan: 'Business' } })).status,
    409
  )
  assert.equal(store.prepare("SELECT plan FROM accounts WHERE id='abc'").get().plan, 'free')
  assert.deepEqual(
    JSON.parse(store.prepare('SELECT brief FROM quote_requests').get().brief),
    request.brief
  )
  assert.deepEqual((await (await pilot(undefined, 'def')).json()).requests, [])
  assert.equal((await call(payload())).status, 201)
  assert.deepEqual((await (await pilot()).json()).requests, [receipt])
  assert.equal((await (await call()).json()).requests.length, 1)
  store
    .prepare('UPDATE quote_requests SET reply=? WHERE reference=?')
    .run('Your reply', receipt.reference)
  assert.equal((await (await pilot()).json()).requests[0].reply, 'Your reply')
  for (let i = 0; i < 3; i++)
    assert.equal(
      (await pilot(payload({ brief: { plan: 'Business', goal: 'storage', projects: 120 } })))
        .status,
      201
    )
  assert.equal((await call(payload())).status, 429)
  assert.equal((await pilot(payload({ brief: request.brief }))).status, 429)
  assert.equal((await pilot(request)).status, 200)
  store.exec('UPDATE quote_requests SET created_ms=created_ms-2592000000')
  assert.deepEqual((await (await pilot()).json()).requests, [])
})
