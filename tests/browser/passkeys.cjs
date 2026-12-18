// Offline Chromium integration. No hardware, external account or production endpoint.
// Run from the repository root with Playwright, Chromium and OpenSSL installed.
'use strict'
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const https = require('node:https')
const { execFileSync } = require('node:child_process')
const { DatabaseSync } = require('node:sqlite')

async function run() {
  const { makeWorker } = await import('../../cloud/worker.mjs')
  const store = new DatabaseSync(':memory:')
  for (const file of fs
    .readdirSync('cloud/migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort())
    store.exec(fs.readFileSync('cloud/migrations/' + file, 'utf8'))
  const env = {
    DB: {
      prepare(sql) {
        const stmt = store.prepare(sql)
        return {
          bind: (...args) => ({
            first: () => stmt.get(...args),
            run: () => ({ meta: stmt.run(...args) }),
            all: () => ({ results: stmt.all(...args) }),
          }),
        }
      },
      batch(ops) {
        store.exec('BEGIN')
        try {
          const results = ops.map((op) => op.run())
          store.exec('COMMIT')
          return results
        } catch (err) {
          store.exec('ROLLBACK')
          throw err
        }
      },
    },
  }
  const worker = makeWorker(() => assert.fail('Unexpected OAuth request'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-passkey-'))
  let server, browser
  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-subj',
        '/CN=localhost',
        '-days',
        '1',
        '-keyout',
        'key.pem',
        '-out',
        'cert.pem',
      ],
      { cwd: dir, stdio: 'ignore' }
    )
    let lastFinish
    server = https.createServer(
      {
        key: fs.readFileSync(path.join(dir, 'key.pem')),
        cert: fs.readFileSync(path.join(dir, 'cert.pem')),
      },
      async (req, res) => {
        if (req.url === '/') {
          res.writeHead(200, { 'content-type': 'text/html' })
          return res.end(
            '<script src="/passkeys.js"></script><button id="go" onclick="start()">Start</button><script>async function start(){try{window.state=await FlightPasskeys[window.action]()}catch(e){window.state={error:e.message}}}</script>'
          )
        }
        if (req.url === '/passkeys.js') {
          res.writeHead(200, { 'content-type': 'text/javascript' })
          return res.end(fs.readFileSync('passkeys.js'))
        }
        if (!req.url.startsWith('/api/')) {
          res.writeHead(404)
          return res.end()
        }
        const data = []
        for await (const chunk of req) data.push(chunk)
        const request = new Request(env.PUBLIC_ORIGIN + req.url, {
          method: req.method,
          headers: req.headers,
          body: data.length ? Buffer.concat(data) : undefined,
        })
        if (req.url.endsWith('/finish')) lastFinish = request.clone()
        const response = await worker.fetch(request, env)
        const headers = Object.fromEntries(response.headers)
        if (headers['set-cookie']) headers['set-cookie'] = response.headers.getSetCookie()
        res.writeHead(response.status, headers)
        res.end(Buffer.from(await response.arrayBuffer()))
      }
    )
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    env.PUBLIC_ORIGIN = 'https://localhost:' + server.address().port
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    })
    const page = await browser.newPage({ ignoreHTTPSErrors: true })
    const session = await page.context().newCDPSession(page)
    await session.send('WebAuthn.enable')
    const virtual = await session.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'usb',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })
    await page.goto(env.PUBLIC_ORIGIN)
    const ceremony = async (action) => {
      await page.evaluate((a) => {
        window.state = null
        window.action = a
      }, action)
      await page.click('#go')
      await page.waitForFunction(() => window.state, null, { timeout: 12000 })
      return page.evaluate(() => window.state)
    }
    const state = () => page.evaluate(async () => await (await fetch('/api/session')).json())
    const logout = async () =>
      assert.equal(
        await page.evaluate(async () => {
          const { csrf } = await (await fetch('/api/session')).json()
          return (await fetch('/api/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrf } }))
            .status
        }),
        200
      )
    const first = await state()
    assert.equal(first.github, false)
    assert.equal(first.passkeys, true)
    assert.equal(first.user, null)
    assert.deepEqual(await ceremony('register'), { ok: true })
    const account = await state()
    assert.match(account.user.id, /^pk_[0-9a-f]{32}$/)
    assert.equal(account.user.provider, 'passkey')
    assert.equal(account.user.plan, 'free')
    assert.equal((await worker.fetch(lastFinish, env)).status, 401)
    await logout()
    assert.equal((await state()).user, null)
    assert.deepEqual(await ceremony('login'), { ok: true })
    const again = await state()
    assert.deepEqual(again.user, account.user)
    assert.notEqual(again.csrf, account.csrf)
    assert.equal((await worker.fetch(lastFinish, env)).status, 401)
    assert.equal(store.prepare('SELECT count(*) n FROM sessions').get().n, 1)
    assert.equal(store.prepare('SELECT count(*) n FROM key_challenges').get().n, 0)
    await session.send('WebAuthn.removeVirtualAuthenticator', virtual)
    console.log(
      'Chromium passkey registration, logout, login, session rotation and replay protection passed'
    )
  } finally {
    await browser?.close()
    server?.closeAllConnections()
    server?.close()
    store.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
