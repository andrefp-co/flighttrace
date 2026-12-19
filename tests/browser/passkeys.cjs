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
        if (!req.url.startsWith('/api/')) {
          // Exercise the shipped dialog and client. Only serve root UI assets and brand files.
          // Leave the example project unavailable to verify that a failed asset
          // cannot prevent account holders from signing out on a shared device.
          const asset = /^\/((?:brand\/)?[\w.-]+\.(html|css|js|webp|png|woff2))(?:\?.*)?$/.exec(
            req.url
          )
          if (!asset || !fs.existsSync(asset[1])) {
            res.writeHead(404)
            return res.end()
          }
          const types = {
            html: 'text/html',
            css: 'text/css',
            js: 'text/javascript',
            webp: 'image/webp',
            png: 'image/png',
            woff2: 'font/woff2',
          }
          res.writeHead(200, { 'content-type': types[asset[2]] })
          return res.end(fs.readFileSync(asset[1]))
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
    // Match the supported local identity origin without claiming a fixed port.
    env.PUBLIC_ORIGIN = 'https://localhost:8787'
    browser = await chromium.launch({
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      args: ['--host-resolver-rules=MAP localhost:8787 127.0.0.1:' + server.address().port],
    })
    const page = await browser.newPage({
      ignoreHTTPSErrors: true,
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    })
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === env.PUBLIC_ORIGIN ? route.continue() : route.abort()
    )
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
    await page.goto(env.PUBLIC_ORIGIN + '/hub.html')
    const state = () => page.evaluate(async () => await (await fetch('/api/session')).json())
    const signedIn = () => page.waitForSelector('#account[data-signed]', { timeout: 12000 })
    const first = await state()
    assert.equal(first.github, false)
    assert.equal(first.passkeys, true)
    assert.equal(first.user, null)
    await page.click('#account')
    await page.click('#keyMode')
    await page.click('#newKey')
    await signedIn()
    const account = await state()
    assert.match(account.user.id, /^pk_[0-9a-f]{32}$/)
    assert.equal(account.user.provider, 'passkey')
    assert.equal(account.user.plan, 'free')
    assert.equal((await worker.fetch(lastFinish, env)).status, 401)
    await page.click('#account')
    await page.locator('#revisionLoading', { hasText: 'Could not load Teton' }).waitFor()
    page.once('dialog', (dialog) => dialog.accept())
    const signedOut = page.waitForResponse(env.PUBLIC_ORIGIN + '/api/logout')
    await page.click('#logout')
    assert.equal((await signedOut).status(), 200)
    await page.waitForSelector('#account:not([data-signed])')
    assert.equal((await state()).user, null)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.click('#account')
    await page.click('#useKey')
    await signedIn()
    const again = await state()
    assert.deepEqual(again.user, account.user)
    assert.notEqual(again.csrf, account.csrf)
    assert.equal((await worker.fetch(lastFinish, env)).status, 401)
    assert.equal(store.prepare('SELECT count(*) n FROM sessions').get().n, 1)
    assert.equal(store.prepare('SELECT count(*) n FROM key_challenges').get().n, 0)
    assert.deepEqual(errors, [])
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
