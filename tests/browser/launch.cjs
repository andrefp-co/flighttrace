'use strict'
const assert = require('node:assert/strict')
module.exports = ({ test, visit, phone }) => {
  test('home shows the real simulation without downloading the full Teton run or the hidden flight deck', async () => {
    const page = await visit('hub.html', { viewport: phone })
    const paths = () =>
      page.evaluate(() =>
        performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname)
      )
    await page.waitForSelector('#previewModel option', { state: 'attached' })
    assert.ok(
      !(await paths()).some((u) => /\/(deck\.jpg|teton-project\.json|project\.js)$/.test(u))
    )
    for (const width of [320, 390, 768, 900, 1440]) {
      await page.setViewportSize({ width, height: width === 320 ? 600 : 844 })
      const result = await page.evaluate(() => {
        const box = (id) => document.getElementById(id).getBoundingClientRect()
        return [
          document.documentElement.scrollWidth - innerWidth,
          box('findTool').right <= box('account').left,
          box('launchStudio').bottom <= innerHeight,
          box('aircraft').width > 200,
        ]
      })
      assert.deepEqual(result, [0, true, true, true], String(width))
    }
    await page.click('.startHub')
    await page.locator('#sampleReadout', { hasText: '13.20 s' }).waitFor()
    await page.click('header .word')
    await page.click('.startHub')
    assert.equal((await paths()).filter((u) => u.endsWith('/teton-project.json')).length, 1)
    assert.deepEqual(page.problems, [])
  })
  test('fault isolation is reachable from the launch screen, evidence and tool finder', async () => {
    const page = await visit('hub.html', { viewport: phone })
    const grid = page.getByRole('button', { name: 'Reference grid' })
    await grid.click()
    assert.equal(await grid.getAttribute('aria-pressed'), 'false')
    assert.ok(await page.isHidden('.sheetGrid'))
    await grid.click()
    assert.ok(await page.isVisible('.sheetGrid'))
    assert.equal(await page.getAttribute('#launchFault', 'href'), 'diagnosis.html')
    await page.click('.startHub')
    await page.locator('.evidenceShelf a[href="diagnosis.html"]').waitFor()
    await page.click('.moreTask')
    await page.fill('#toolQuery', 'fault isolation')
    await page.locator('#toolChoices a[href="diagnosis.html"]').waitFor()
    assert.deepEqual(page.problems, [])
  })
  test('returning projects replace the example chart and never fetch Teton', async () => {
    const page = await visit('hub.html', {
      viewport: phone,
      init: () => {
        localStorage.setItem(
          'swort.flighttrace.autosave.1',
          JSON.stringify({
            version: 'SWORT-1',
            workspace: { name: 'Sensor bench' },
            p: {},
            rows: [
              { t: 0, h: 42 },
              { t: 30, h: 100 },
            ],
          })
        )
      },
    })
    await page.locator('#startDetail', { hasText: 'Sensor bench' }).waitFor()
    assert.ok(await page.isHidden('#runPreview'))
    assert.match(await page.textContent('#startResult'), /2 samples.*30\.0 s/)
    assert.equal(
      await page.evaluate(() =>
        performance.getEntriesByType('resource').some((e) => e.name.includes('teton-project'))
      ),
      false
    )
    assert.deepEqual(page.problems, [])
  })
}
