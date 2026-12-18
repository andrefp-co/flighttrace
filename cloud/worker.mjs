// Same-origin GitHub sign-in. Never forward a GitHub token to the browser or store it in D1.
import { handleQuote } from './quotes.mjs'
import { passkeys as handlePasskey } from './passkeys.mjs'
const utf8 = new TextEncoder()
const MAX_BYTES = 1_600_000
const DAY = 86400
const HISTORY_PAGE = 25
const SESSION = '__Host-ft_session'
const FLOW = '__Host-ft_oauth'
const limits = (plan = 'free') => ({
  maxBytes: MAX_BYTES,
  projects: { free: 3, pro: 30, team: 150 }[plan],
  revisions: { free: 300, pro: 3000, team: 15000 }[plan],
  metadataBytes: { free: 96, pro: 960, team: 4800 }[plan] * 1024,
  historyPageSize: HISTORY_PAGE,
  storageBytes: { free: 32, pro: 320, team: 1600 }[plan] * 1024 ** 2,
})
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
}
const json = (value, status = 200) => Response.json(value, { status, headers })
const error = (status, message) => json({ error: message }, status)
const redirect = (location) =>
  new Response(null, { status: 303, headers: { ...headers, location } })
function cookie(request, key) {
  const raw = request.headers.get('Cookie') || ''
  return raw
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(key + '='))
    ?.slice(key.length + 1)
}
function set(response, key, value, seconds) {
  response.headers.append(
    'Set-Cookie',
    key + '=' + value + '; Max-Age=' + seconds + '; Path=/; Secure; HttpOnly; SameSite=Lax'
  )
  return response
}
const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const nonce = () => base64url(crypto.getRandomValues(new Uint8Array(32)))
const hash = async (text) =>
  base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(text))))
function db(env, sql, ...args) {
  return env.DB.prepare(sql).bind(...args)
}
function signInError(request, status, message) {
  if (!request.headers.get('Accept')?.includes('text/html')) return error(status, message)
  // Only fixed messages from the Worker are rendered, never GitHub's response or URL parameters.
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="dark light">
    <title>Sign in | SWORT FlightTrace</title><main><h1>SWORT FlightTrace</h1>
    <p>${message}</p><p><a href="/hub.html">Return to the project hub</a></p></main></html>`,
    { status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } }
  )
}
async function start(env) {
  const state = nonce()
  const verifier = nonce()

  const url = new URL('https://github.com/login/oauth/authorize')
  url.search = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: env.PUBLIC_ORIGIN + '/api/callback',
    state,
    scope: '',
    code_challenge_method: 'S256',
    code_challenge: await hash(verifier),
  })
  return set(redirect(url.href), FLOW, state + '.' + verifier, 600)
}
async function finish(request, env, url, send) {
  const [state, verifier] = (cookie(request, FLOW) || '').split('.')
  const code = url.searchParams.get('code')
  if (
    !/^[\w-]{43}$/.test(state) ||
    !/^[\w-]{43}$/.test(verifier) ||
    state !== url.searchParams.get('state') ||
    !code ||
    code.length > 256
  )
    return signInError(request, 400, 'Sign-in expired or declined. Restart from the project hub.')
  const opts = {
    redirect: 'manual',
    headers: { Accept: 'application/json', 'User-Agent': 'SWORT-FlightTrace' },
  }
  const auth = await send('https://github.com/login/oauth/access_token', {
    ...opts,
    method: 'POST',
    body: new URLSearchParams({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      redirect_uri: env.PUBLIC_ORIGIN + '/api/callback',
      code,
      code_verifier: verifier,
    }),
  })
  const token = auth.ok && (await auth.json()).access_token
  if (!token) return signInError(request, 401, 'GitHub did not authorize sign-in.')
  const profile = await send('https://api.github.com/user', {
    ...opts,
    headers: { ...opts.headers, Authorization: 'Bearer ' + token },
  })
  const user = profile.ok && (await profile.json())
  if (
    !Number.isSafeInteger(user.id) ||
    user.id <= 0 ||
    typeof user.login !== 'string' ||
    !user.login
  )
    return signInError(request, 401, 'GitHub could not verify your identity.')
  const owner = String(user.id)
  return issue(
    request,
    env,
    owner,
    [
      db(
        env,
        'INSERT INTO accounts(id,login) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET login=excluded.login',
        owner,
        user.login
      ),
    ],
    redirect(env.PUBLIC_ORIGIN + '/hub.html')
  )
}
async function issue(request, env, owner, statements, response = json({ ok: true })) {
  const session = nonce()
  const now = Date.now()
  await env.DB.batch([
    ...statements,
    db(env, 'DELETE FROM sessions WHERE token_hash=?', await hash(cookie(request, SESSION) || '')),
    db(
      env,
      'INSERT INTO sessions(token_hash,owner,expires_ms) VALUES(?,?,?)',
      await hash(session),
      owner,
      now + 7 * DAY * 1000
    ),
  ])
  return set(response, SESSION, session, 7 * DAY)
}
async function authenticate(request, env) {
  const raw = cookie(request, SESSION)
  if (!raw || !/^[\w-]{43}$/.test(raw)) return null
  const digest = await hash(raw)
  const user = await db(
    env,
    `SELECT id,login,plan FROM accounts
    JOIN sessions ON accounts.id=sessions.owner WHERE token_hash=? AND expires_ms>?`,
    digest,
    Date.now()
  ).first()
  if (!user) return null
  user.provider = user.id.startsWith('pk_') ? 'passkey' : 'github'
  return { user, digest, csrf: await hash('csrf:' + raw) }
}

// Enforce the byte ceiling even for requests sent without Content-Length.
async function body(request, cap = MAX_BYTES + 4096) {
  if (
    request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
  )
    return error(415, 'Use application/json.')
  if (Number(request.headers.get('Content-Length')) > cap)
    return error(413, 'Request exceeds the upload limit.')
  const reader = request.body?.getReader()
  if (!reader) return error(400, 'A JSON body is required.')
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let size = 0,
      text = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > cap) {
        await reader.cancel()
        return error(413, 'Request exceeds the upload limit.')
      }
      text += decoder.decode(value, { stream: true })
    }
    const data = JSON.parse(text + decoder.decode())
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {}
  return error(400, 'Expected a JSON object.')
}
async function learning(request, env, owner) {
  const read = () => db(env, 'SELECT snapshot FROM learning WHERE owner=?', owner).first()
  if (request.method === 'GET') {
    const row = await read()
    return json({ progress: row ? JSON.parse(row.snapshot) : null })
  }
  if (request.method !== 'POST') return error(405, 'Unsupported method.')
  const data = await body(request, 16384 + 128)
  if (data instanceof Response) return data
  const next = data.progress
  if (!next || typeof next !== 'object' || Array.isArray(next))
    return error(400, 'Expected Academy progress.')
  const tooBig = () => error(413, 'Academy progress exceeds 16 KiB.')
  if (utf8.encode(JSON.stringify(next)).length > 16384) return tooBig()
  const valid = (key) =>
    typeof key === 'string' && /^[a-z][a-z0-9-]{0,40}\/[1-9][0-9]{0,2}$/.test(key)
  for (let retry = 0; retry < 3; retry++) {
    const prior = await read()
    const progress = prior
      ? JSON.parse(prior.snapshot)
      : { last: 'foundations/1', solved: {}, misses: {} }
    if (valid(next.last)) progress.last = next.last
    for (const [key, value] of Object.entries(next.solved || {})) {
      if (valid(key) && value === true) progress.solved[key] = true
    }
    for (const [key, count] of Object.entries(next.misses || {})) {
      if (valid(key) && Number.isSafeInteger(count) && count > 0)
        progress.misses[key] = Math.min(999, Math.max(count, progress.misses[key] || 0))
    }
    const snapshot = JSON.stringify(progress)
    if (utf8.encode(snapshot).length > 16384) return tooBig()
    const result = await db(
      env,
      `INSERT INTO learning(owner,snapshot) VALUES(?,?)
      ON CONFLICT(owner) DO UPDATE SET snapshot=excluded.snapshot WHERE learning.snapshot=?`,
      owner,
      snapshot,
      prior?.snapshot ?? ''
    ).run()
    if (result.meta.changes) return json({ progress })
  }
  return error(409, 'Progress changed. Sync again.')
}
async function projects(request, env, user, url) {
  const path = url.pathname
  const method = request.method
  const owner = user.id
  if (path === '/api/projects' && method === 'GET') {
    const { results } = await db(
      env,
      `SELECT h.project_id AS id,r.name,r.revision,r.updated FROM project_heads AS h
      CROSS JOIN revisions AS r ON r.owner=h.owner AND r.project_id=h.project_id AND r.revision=h.head
      WHERE h.owner=? ORDER BY r.updated DESC, h.project_id`,
      owner
    ).all()
    return json({ projects: results })
  }
  const match = /^\/api\/projects\/([\w-]{1,64})(?:\/(revisions)(?:\/([1-9]\d{0,8}))?)?$/.exec(path)
  if (!match) return error(404, 'Unknown API endpoint.')
  const [, id, list, revision] = match
  if (method === 'GET' && list) {
    if (revision) {
      const row = await db(
        env,
        `SELECT name,revision,updated,project FROM revisions
        WHERE owner=? AND project_id=? AND revision=?`,
        owner,
        id,
        Number(revision)
      ).first()
      if (!row) return error(404, 'Revision not found.')
      return json({ ...row, project: JSON.parse(row.project) })
    }
    const cursor = url.searchParams.getAll('before')
    if (cursor.length && (cursor.length !== 1 || !/^[1-9]\d{0,8}$/.test(cursor[0])))
      return error(400, 'Use a positive revision cursor.')
    const { results } = await db(
      env,
      `SELECT revision,name,updated,bytes FROM revisions
      WHERE owner=? AND project_id=? AND revision<? ORDER BY revision DESC LIMIT ?`,
      owner,
      id,
      cursor.length ? Number(cursor[0]) : 1_000_000_000,
      HISTORY_PAGE + 1
    ).all()
    const revisions = results.slice(0, HISTORY_PAGE)
    const nextBefore = results.length > HISTORY_PAGE ? revisions.at(-1).revision : null
    return json({ revisions, nextBefore })
  }
  if (revision || (list ? method !== 'POST' : method !== 'DELETE'))
    return error(405, 'Unsupported method.')
  const data = await body(request)
  if (data instanceof Response) return data
  const { base, project } = data
  if (!Number.isSafeInteger(base) || base < 0 || base > 999999999)
    return error(400, 'Supply the current revision number as base.')
  const stale = () => error(409, 'Revision changed. Refresh before saving or deleting.')
  if (method === 'DELETE') {
    const removed = await db(
      env,
      `DELETE FROM revisions WHERE owner=? AND project_id=?
      AND (SELECT MAX(revision) FROM revisions WHERE owner=? AND project_id=?)=?`,
      owner,
      id,
      owner,
      id,
      base
    ).run()
    return removed.meta.changes ? json({ deleted: id }) : stale()
  }
  if (base === 999999999) return error(403, 'Revision limit reached.')
  const name = typeof data.name === 'string' && data.name.trim()
  if (!name || name.length > 100 || /[\x00-\x1f\x7f]/.test(name))
    return error(400, 'Project name must be 1 to 100 characters.')
  if (
    project?.version !== 'SWORT-1' ||
    !project.p ||
    typeof project.p !== 'object' ||
    Array.isArray(project.p) ||
    !Array.isArray(project.rows) ||
    !project.rows.length ||
    project.rows.length > 20000
  )
    return error(400, 'Expected a SWORT-1 project with a recorded run.')
  const payload = JSON.stringify(project)
  const bytes = utf8.encode(payload).byteLength
  if (bytes > MAX_BYTES) return error(413, 'Revision exceeds 1.6 MB. Keep a local copy.')
  const updated = new Date().toISOString()
  const quota = limits(user.plan)
  // Keep in sync with 0004_protection.sql. Use UTF-8 lengths for all values.
  const metadata = utf8.encode(name + id + updated).length + 32
  // One conditional write serializes the base check, quota checks and insert. Two tabs
  // cannot both win the last slot or append different snapshots with the same revision.
  const saved = await db(
    env,
    `INSERT INTO revisions(owner,project_id,revision,name,updated,bytes,project)
    SELECT ?,?,?,?,?,?,? FROM accounts AS a
    LEFT JOIN account_usage AS u ON u.owner=a.id
    WHERE a.id=? AND a.plan=?
      AND COALESCE((SELECT head FROM project_heads WHERE owner=a.id AND project_id=?),0)=?
      AND (? > 0 OR (SELECT COUNT(*) FROM project_heads WHERE owner=a.id) < ?)
      AND COALESCE(u.total_bytes,0) <= ?
      AND COALESCE(u.metadata_bytes,0) <= ?
      AND COALESCE(u.total_revisions,0) < ?`,
    owner,
    id,
    base + 1,
    name,
    updated,
    bytes,
    payload,
    owner,
    user.plan,
    id,
    base,
    base,
    quota.projects,
    quota.storageBytes - bytes,
    quota.metadataBytes - metadata,
    quota.revisions
  ).run()
  if (saved.meta.changes) return json({ id, name, updated, revision: base + 1 }, 201)
  const current = await db(
    env,
    'SELECT COALESCE(MAX(revision),0) AS n FROM revisions WHERE owner=? AND project_id=?',
    owner,
    id
  ).first()
  if (current.n !== base) return stale()
  return error(
    403,
    'Cloud project, revision or storage limit reached. Keep a local copy or remove an old cloud project.'
  )
}
// Source limits apply before OAuth, D1 session lookup and parsing any body.
// Account limits follow authentication and precede CSRF checks or project queries.
// A separate logout allowance keeps the sign-out action usable after a busy save.
const budgets = {
  auth: { binding: 'AUTH_LIMIT', source: 20 },
  read: { binding: 'READ_LIMIT', source: 360, account: 120 },
  history: { binding: 'HISTORY_LIMIT', source: 120, account: 60 },
  write: { binding: 'WRITE_LIMIT', source: 90, account: 40 },
  logout: { binding: 'LOGOUT_LIMIT', source: 30, account: 10 },
}
function group(path, get) {
  if (path.startsWith('/api/passkey/')) return 'auth'
  if (get && (path === '/api/login' || path === '/api/callback')) return 'auth'
  if (path === '/api/logout') return 'logout'
  if (!get) return 'write'
  if (path.startsWith('/api/projects/') || path === '/api/quotes') return 'history'
  return 'read'
}
// Window-specific pseudonyms limit correlation. The server-only seed is
// created in the database, independent of whether GitHub OAuth is enabled.
const keys = new WeakMap()
async function contactKey(env, label) {
  let key = keys.get(env.DB)
  if (!key) {
    const row = await db(env, 'SELECT budget_seed FROM ft_settings WHERE id=?', 1).first()
    if (!row?.budget_seed) throw Error('Missing configuration')
    key = await crypto.subtle.importKey(
      'raw',
      utf8.encode(row.budget_seed),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    )
    keys.set(env.DB, key)
  }
  return base64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8.encode(label))))
}
function sourceNetwork(request) {
  // Only trust Cloudflare's own ingress header. Missing addresses share a budget.
  const address = request.headers.get('CF-Connecting-IP')
  if (!address || address.length > 45) return 'unknown'
  if (!address.includes(':')) return address
  // Limit IPv6 privacy addresses from the same network together.
  try {
    const canonical = new URL('http://[' + address + ']/').hostname.slice(1, -1)
    const [left, right] = canonical.split('::')
    const prefix = left ? left.split(':') : [],
      suffix = right ? right.split(':') : []
    return (
      [...prefix, ...Array(8 - prefix.length - suffix.length).fill('0'), ...suffix]
        .slice(0, 4)
        .join(':') + '/64'
    )
  } catch {
    return 'unknown'
  }
}
function protection() {
  let minuteSeen = -1
  const buckets = new Map()
  const denied = new Map()
  return async (request, env, category, owner) => {
    const type = owner === undefined ? 'source' : 'account'
    const rule = budgets[category]
    const now = Date.now(),
      minute = Math.floor(now / 60000)
    if (minute !== minuteSeen) {
      minuteSeen = minute
      buckets.clear()
      denied.clear()
    }
    const reject = (layer) => {
      // Log aggregate milestones only. Never log IP, account, OAuth URL or body.
      const label = category + '-' + type + '-' + layer
      const count = (denied.get(label) || 0) + 1
      denied.set(label, count)
      if (count === 1 || count % 100 === 0)
        console.warn(JSON.stringify({ event: 'api_rate_limit', label, count, minute }))
      const response =
        category === 'auth'
          ? signInError(
              request,
              429,
              'Too many sign-in attempts. Wait a minute, then restart from the hub.'
            )
          : error(429, 'Too many requests. Slow down and retry.')
      response.headers.set(
        'Retry-After',
        String(layer === 'edge' ? 60 : 60 - (Math.floor(now / 1000) % 60))
      )
      return response
    }
    const subject = owner ?? sourceNetwork(request)
    const label = [minute, type, category, subject].join(':')
    if (type === 'source' && env[rule.binding]) {
      const result = await env[rule.binding].limit({ key: await hash(label) })
      if (!result.success) return reject('edge')
    }
    const key = await contactKey(env, label)
    const max = rule[type]
    // A bounded local cooldown reduces repeated traffic to D1. D1 is the
    // authority across isolates, including Pages deployments without bindings.
    if ((buckets.get(key) || 0) >= max) return reject('local')
    if (buckets.has(key) || buckets.size < 4096) buckets.set(key, (buckets.get(key) || 0) + 1)
    const counter = await db(
      env,
      `INSERT INTO api_windows(minute,bucket,hits) VALUES(?,?,1)
       ON CONFLICT(minute,bucket) DO UPDATE SET hits=hits+1 WHERE hits < ?`,
      minute,
      key,
      max
    ).run()
    if (counter.meta.changes) return null
    if (buckets.has(key)) buckets.set(key, max)
    return reject('global')
  }
}

// Worker cron provides cleanup when idle. The same bounded jobs run during
// normal API use for the Pages adapter, which does not have scheduled events.
async function cleanup(env) {
  const now = Date.now()
  for (const [table, column, before] of [
    ['api_windows', 'minute', Math.floor(now / 60000) - 2],
    ['sessions', 'expires_ms', now],
    ['key_challenges', 'expires_ms', now],
    ['quote_requests', 'created_ms', now - 30 * DAY * 1000],
  ]) {
    // Both identifiers are constants from this list, never request values.
    await db(
      env,
      `DELETE FROM ${table} WHERE rowid IN
      (SELECT rowid FROM ${table} WHERE ${column}<=? ORDER BY ${column} LIMIT 500)`,
      before
    ).run()
  }
}
export function makeWorker(send = fetch) {
  const limit = protection()
  let nextCleanup = 0
  return {
    async scheduled(_event, env) {
      if (env.DB) await cleanup(env)
    },
    async fetch(request, env) {
      const url = new URL(request.url)
      const path = url.pathname
      // Keep a single origin, install scope and login session for both entry points.
      if (path === '/flighttrace' || path === '/flighttrace/') {
        url.pathname = '/'
        return redirect(url.href)
      }
      if (path === '/' && (request.method === 'GET' || request.method === 'HEAD')) {
        // Explicit studio links still need to open the requested tools.
        const studio = ['desk', 'coach', 'study'].some((name) => url.searchParams.has(name))
        url.pathname = studio ? '/index.html' : '/hub.html'
        return env.ASSETS.fetch(new Request(url.href, request))
      }
      if (!path.startsWith('/api/')) return env.ASSETS.fetch(request)
      const validHost = !!(env.DB && env.PUBLIC_ORIGIN === url.origin && url.protocol === 'https:')
      const github = !!(validHost && env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET)
      const passkeys = validHost && env.PASSKEYS_ENABLED !== 'false'
      const configured = github || passkeys
      const get = request.method === 'GET'
      if (!configured) {
        if (get && path === '/api/session')
          return json({
            configured: false,
            github: false,
            passkeys: false,
            user: null,
            csrf: null,
            limits: limits(),
          })
        if (get && (path === '/api/login' || path === '/api/callback'))
          return signInError(
            request,
            503,
            'Cloud sign-in is unavailable on this host. Local projects are still available.'
          )
        return error(503, 'Cloud sign-in is unavailable on this host.')
      }
      try {
        const category = group(path, get)
        const sourceBlock = await limit(request, env, category)
        if (sourceBlock) return sourceBlock
        if (Date.now() >= nextCleanup) {
          nextCleanup = Date.now() + 60_000
          await cleanup(env)
        }
        const ceremony = /^\/api\/passkey\/(register|login)\/(begin|finish)$/.exec(path)
        if (ceremony) {
          if (!passkeys) return error(503, 'Passkeys are unavailable on this host.')
          return await handlePasskey(request, env, ceremony[1], ceremony[2], {
            body,
            nonce,
            hash,
            cookie,
            set,
            error,
            json,
            issue: (owner, statements) => issue(request, env, owner, statements),
          })
        }
        if (get && !github && (path === '/api/login' || path === '/api/callback'))
          return signInError(request, 503, 'GitHub sign-in is unavailable on this host.')
        if (get && path === '/api/login') return await start(env)
        if (get && path === '/api/callback')
          return set(await finish(request, env, url, send), FLOW, '', 0)
        const auth = await authenticate(request, env)
        if (auth) {
          const ownerBlock = await limit(request, env, category, auth.user.id)
          if (ownerBlock) return ownerBlock
        }
        if (get && path === '/api/session')
          return json({
            configured: true,
            github,
            passkeys,
            user: auth?.user ?? null,
            csrf: auth?.csrf ?? null,
            limits: limits(auth?.user.plan),
          })
        if (!auth) return error(401, 'Sign in to access cloud projects.')
        if (
          get &&
          request.headers.has('X-CSRF-Token') &&
          request.headers.get('X-CSRF-Token') !== auth.csrf
        )
          return error(403, 'Refresh your session before reading this project.')
        if (
          !get &&
          (request.headers.get('Origin') !== url.origin ||
            request.headers.get('X-CSRF-Token') !== auth.csrf)
        )
          return error(403, 'Refresh your session before making changes.')
        if (path === '/api/logout' && request.method === 'POST') {
          await db(env, 'DELETE FROM sessions WHERE token_hash=?', auth.digest).run()
          return set(json({ user: null, csrf: null }), SESSION, '', 0)
        }
        if (path === '/api/quotes') return await handleQuote(request, env, auth.user)
        if (path === '/api/progress') return await learning(request, env, auth.user.id)
        return await projects(request, env, auth.user, url)
      } catch {
        if (get && path === '/api/callback')
          return set(
            signInError(request, 503, 'Sign-in failed. Return to your projects and retry.'),
            FLOW,
            '',
            0
          )
        return error(503, 'Cloud request failed. Keep a local copy and retry.')
      }
    },
  }
}
export default makeWorker()
