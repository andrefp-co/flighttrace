// Same-origin GitHub sign-in. Never forward a GitHub token to the browser or store it in D1.
import { handleQuote } from './quotes.mjs'
const utf8 = new TextEncoder()
const MAX_BYTES = 1_600_000
const DAY = 86400
const SESSION = '__Host-ft_session'
const FLOW = '__Host-ft_oauth'
const limits = (plan = 'free') => ({
  maxBytes: MAX_BYTES,
  projects: { free: 3, pro: 30, team: 150 }[plan],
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
  const session = nonce()
  const now = Date.now()
  await env.DB.batch([
    db(
      env,
      'INSERT INTO accounts(id,login) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET login=excluded.login',
      owner,
      user.login
    ),
    db(env, 'DELETE FROM sessions WHERE expires_ms<=?', now),
    db(env, 'DELETE FROM sessions WHERE token_hash=?', await hash(cookie(request, SESSION) || '')),
    db(
      env,
      'INSERT INTO sessions(token_hash,owner,expires_ms) VALUES(?,?,?)',
      await hash(session),
      owner,
      now + 7 * DAY * 1000
    ),
  ])
  return set(redirect(env.PUBLIC_ORIGIN + '/hub.html'), SESSION, session, 7 * DAY)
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
async function projects(request, env, user, path) {
  const method = request.method
  const owner = user.id
  if (path === '/api/projects' && method === 'GET') {
    const { results } = await db(
      env,
      `SELECT project_id AS id,name,revision,updated FROM revisions AS r
      WHERE owner=? AND revision=(SELECT MAX(revision) FROM revisions WHERE owner=r.owner AND project_id=r.project_id)
      ORDER BY updated DESC, id`,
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
    const { results } = await db(
      env,
      `SELECT revision,name,updated,bytes FROM revisions
      WHERE owner=? AND project_id=? ORDER BY revision DESC`,
      owner,
      id
    ).all()
    return json({ revisions: results })
  }
  if (revision || (list ? method !== 'POST' : method !== 'DELETE'))
    return error(405, 'Unsupported method.')
  const data = await body(request)
  if (data instanceof Response) return data
  const { base, project } = data
  if (!Number.isSafeInteger(base) || base < 0)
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
  // One conditional write serializes the base check, quota checks and insert. Two tabs
  // cannot both win the last slot or append different snapshots with the same revision.
  const saved = await db(
    env,
    `INSERT INTO revisions(owner,project_id,revision,name,updated,bytes,project)
    SELECT ?,?,?,?,?,?,?
    WHERE (SELECT COALESCE(MAX(revision),0) FROM revisions WHERE owner=? AND project_id=?)=?
      AND (? > 0 OR (SELECT COUNT(DISTINCT project_id) FROM revisions WHERE owner=?) < ?)
      AND (SELECT COALESCE(SUM(bytes),0) FROM revisions WHERE owner=?) <= ?
      AND (SELECT plan FROM accounts WHERE id=?)=?`,
    owner,
    id,
    base + 1,
    name,
    updated,
    bytes,
    payload,
    owner,
    id,
    base,
    base,
    owner,
    quota.projects,
    owner,
    quota.storageBytes - bytes,
    owner,
    user.plan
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
    'Cloud project or storage limit reached. Keep a local copy or remove an old cloud project.'
  )
}
export function makeWorker(send = fetch) {
  return {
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
      const configured = !!(
        env.DB &&
        env.GITHUB_CLIENT_ID &&
        env.GITHUB_CLIENT_SECRET &&
        env.PUBLIC_ORIGIN === url.origin &&
        url.protocol === 'https:'
      )
      const get = request.method === 'GET'
      if (!configured) {
        if (get && path === '/api/session')
          return json({ configured: false, user: null, csrf: null, limits: limits() })
        if (get && (path === '/api/login' || path === '/api/callback'))
          return signInError(
            request,
            503,
            'Cloud sign-in is unavailable on this host. Local projects are still available.'
          )
        return error(503, 'Cloud sign-in is unavailable on this host.')
      }
      try {
        if (get && path === '/api/login') return await start(env)
        if (get && path === '/api/callback')
          return set(await finish(request, env, url, send), FLOW, '', 0)
        const auth = await authenticate(request, env)
        if (get && path === '/api/session')
          return json({
            configured: true,
            user: auth?.user ?? null,
            csrf: auth?.csrf ?? null,
            limits: limits(auth?.user.plan),
          })
        if (!auth) return error(401, 'Sign in to access cloud projects.')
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
        return await projects(request, env, auth.user, path)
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
