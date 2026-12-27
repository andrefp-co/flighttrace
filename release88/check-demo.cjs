'use strict'
// Optional local browser check. Requires Playwright Core and Chromium.
// No accounts, live website requests or private CAD files.
const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  })
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        isMobile: width < 600,
        hasTouch: width < 600,
      })
      const errors = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route(/^https?:/, (route) => route.abort())
      await page.goto(pathToFileURL(path.join(__dirname, '..', 'section-review.html')).href)
      const cases = [
        'reset',
        'tip',
        'skin',
        'tip',
        'sensor',
        'tip',
        'skin',
        'tip',
        'sensor',
        'reset',
      ]
      for (const id of cases) {
        await page.click('#' + id)
        assert.match(await page.locator('#proof').innerText(), /Independent check passed/)
        await page.click('#verify')
        assert.match(await page.locator('#proof').innerText(), /Exact match/)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      }
      assert.deepEqual(errors, [])
      console.log(width, 'px,', cases.length, 'independent and fresh section checks passed')
      await page.close()
    }
  } finally {
    await browser.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
