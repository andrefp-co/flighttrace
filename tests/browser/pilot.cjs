'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '../..')

module.exports = ({ test, visit, phone }) => {
  test('hub launch evidence matches the replay and each view has one h1', async () => {
    const page = await visit('hub.html', { viewport: phone })
    const proof = await page.innerText('#startResult')
    await page.click('.startHub')
    await page.locator('#badFrames', { hasText: '199 / 601' }).waitFor()
    const [bad, total] = (await page.innerText('#badFrames')).split(' / ')
    assert.ok(proof.includes(bad + ' of ' + total + ' samples outside limits'))
    for (const id of [
      'home',
      'review',
      'projects',
      'plans',
      'process',
      'explore',
      'fabricate',
      'app',
      'start',
    ]) {
      await page.evaluate((section) => (location.hash = section), id)
      await page.waitForSelector('#' + id + ' h1')
      assert.equal(await page.locator('h1').count(), 1, id)
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        0,
        id
      )
    }
    assert.deepEqual(page.problems, [])
  })
  test('on-page pilot inquiry requires consent and shows a receipt in Plans only', async () => {
    const landing = await visit('hub.html', { viewport: phone })
    const ctx = await landing
      .context()
      .browser()
      .newContext({ viewport: phone, serviceWorkers: 'block' })
    const page = await ctx.newPage()
    const host = 'http://127.0.0.1:8787/'
    const sent = [],
      requests = [],
      errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await ctx.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url())
      if (url.origin + '/' !== host) return route.abort()
      const pathname = url.pathname.slice(1)
      if (!pathname.startsWith('api/')) {
        const file = path.resolve(root, pathname)
        if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) return route.abort()
        return route.fulfill({ path: file })
      }
      if (pathname === 'api/session')
        return route.fulfill({
          json: {
            configured: true,
            csrf: 'sample',
            user: { id: '29', login: 'operator', plan: 'free' },
            limits: { projects: 3 },
          },
        })
      if (req.headers()['x-csrf-token'] !== 'sample') return route.abort()
      if (pathname === 'api/projects') return route.fulfill({ json: { projects: [] } })
      if (pathname !== 'api/quotes') return route.abort()
      const pilot = url.searchParams.get('kind') === 'pilot'
      if (req.method() === 'GET')
        return route.fulfill({ json: { requests: pilot ? requests : [] } })
      if (!pilot || req.method() !== 'POST') return route.abort()
      sent.push(req.postDataJSON())
      const receipt = {
        reference: 'SWP-12345678901234567890',
        status: 'requested',
        created_ms: Date.now(),
      }
      requests.push(receipt)
      return route.fulfill({ json: receipt, status: 201 })
    })
    await page.goto(host + 'hub.html#plans', { waitUntil: 'commit' })
    await page.waitForSelector('#account[data-signed]')
    await page.click('[data-pilot="Business"]')
    assert.equal(await page.inputValue('#pilotPlan'), 'Business')
    await page.selectOption('#pilotGoal', 'storage')
    await page.fill('#pilotCount', '12')
    await page.check('#pilotCheck')
    await page.selectOption('#pilotPlan', 'Pro')
    assert(await page.isDisabled('#pilotSend'))
    await page.check('#pilotCheck')
    await page.click('#pilotSend')
    await page.locator('#pilotHistory', { hasText: 'SWP-' }).waitFor()
    assert(await page.isDisabled('#pilotSend'))
    assert.equal(sent.length, 1)
    assert.equal(sent[0].consent, true)
    assert.deepEqual(sent[0].brief, { plan: 'Pro', projects: 12, goal: 'storage' })
    await page.evaluate(() => (location.hash = 'fabricate'))
    await page.waitForSelector('#quotePanel input')
    assert.doesNotMatch(await page.innerText('#fabricate'), /SWP-/)
    assert.deepEqual(errors, [])
    await ctx.close()
  })
}
