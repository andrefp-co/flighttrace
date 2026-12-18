'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')

// Use the supported local origin. No accounts, keys, cookies or outbound requests.
module.exports = ({ test, visit }) => {
  test('passkey dialog separates registration, local profiles and guest access on phones and desktop', async () => {
    const landing = await visit('hub.html')
    const ctx = await landing
      .context()
      .browser()
      .newContext({
        viewport: { width: 320, height: 568 },
        hasTouch: true,
        serviceWorkers: 'block',
      })
    const page = await ctx.newPage()
    const requests = [],
      errors = []
    const host = 'http://127.0.0.1:8787'
    let connected = false
    page.on('pageerror', (e) => errors.push(e.message))
    await ctx.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== host) return route.abort()
      if (url.pathname === '/api/session')
        return connected
          ? route.fulfill({ json: { configured: true, user: null, passkeys: true, github: false } })
          : route.fulfill({ status: 503, json: {} })
      if (url.pathname.startsWith('/api/passkey/')) {
        requests.push(url.pathname)
        assert.equal(route.request().headers()['x-flighttrace-auth'], 'passkey-v1')
        if (url.pathname.endsWith('/begin'))
          return route.fulfill({ json: { challenge: 'AQID', user: { id: 'AA' } } })
        return route.fulfill({ status: 503, json: { error: 'internal details' } })
      }
      const file = path.resolve(root, url.pathname.slice(1))
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.abort()
      return route.fulfill({ path: file })
    })
    await page.addInitScript(() => {
      // Stand in for the native OS prompt. tests/browser/passkeys.cjs exercises
      // both ceremonies and the real worker using a virtual authenticator.
      navigator.credentials.get = async ({ signal }) => {
        if (window.holdPrompt)
          await new Promise((_, reject) => {
            window.promptOpened = true
            signal.addEventListener(
              'abort',
              () => {
                window.promptCanceled = true
                reject(signal.reason)
              },
              { once: true }
            )
          })
        throw new DOMException('cancel', 'NotAllowedError')
      }
      navigator.credentials.create = async () => ({
        type: 'public-key',
        id: 'AA',
        rawId: new Uint8Array(1),
        response: { clientDataJSON: new Uint8Array(1), attestationObject: new Uint8Array(1) },
      })
    })
    await page.goto(host + '/hub.html')
    await page.click('#account')
    await page.waitForSelector('#checkCloud')
    assert.ok(await page.isHidden('#localFields'))
    connected = true
    await page.click('#checkCloud')
    await page.waitForSelector('#useKey')
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 })
      assert.ok(await page.locator('#access').evaluate((el) => el.scrollWidth <= el.clientWidth))
      assert.ok(
        await page.locator('.accessBrand span').evaluate((el) => el.scrollWidth <= el.clientWidth)
      )
      assert.ok(await page.isVisible('#guestChoice'))
      assert.ok(await page.isHidden('#newKey'))
      await page.click('#keyMode')
      assert.ok(await page.isVisible('#newKey'))
      assert.ok(await page.isHidden('#useKey'))
      assert.ok(await page.isHidden('#localFields'))
      await page.click('#keyMode')
    }
    assert.deepEqual(requests, [])
    await page.click('#useKey')
    await page.locator('#keyStatus', { hasText: 'No passkey selected' }).waitFor()
    assert.ok(await page.isEnabled('#useKey'))
    await page.click('#keyMode')
    await page.click('#newKey')
    await page.locator('#keyStatus', { hasText: 'Try signing in' }).waitFor()
    assert.ok(await page.isHidden('#newKey'))
    assert.doesNotMatch(await page.innerText('#access'), /internal details/)
    assert.deepEqual(requests, [
      '/api/passkey/login/begin',
      '/api/passkey/register/begin',
      '/api/passkey/register/finish',
    ])
    await page.evaluate(() => (window.holdPrompt = true))
    await page.click('#useKey')
    await page.waitForFunction(() => window.promptOpened)
    assert.ok(await page.isDisabled('#useKey'))
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => window.promptCanceled)
    await page.click('#account')
    await page.click('#localChoice')
    await page.fill('#pass', 'local sample only')
    await page.click('#revealPass')
    assert.equal(await page.getAttribute('#pass', 'type'), 'text')
    await page.click('#backToKeys')
    assert.equal(await page.inputValue('#pass'), '')
    assert.equal(await page.getAttribute('#pass', 'type'), 'password')
    await page.click('#guestChoice')
    assert.ok(await page.isHidden('#access'))
    assert.deepEqual(errors, [])
  })
}
