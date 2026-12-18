'use strict'
const assert = require('node:assert/strict')

module.exports = ({ test, visit, phone }) => {
  test('World loads once on demand and can fly before the optional coastline arrives', async () => {
    const page = await visit('index.html?example=teton#drawing', { viewport: phone })
    const scripts = () =>
      page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .filter((item) => item.initiatorType === 'script')
          .map((item) => new URL(item.name).pathname.split('/').at(-1))
      )
    const engine = await page.evaluate(() =>
      new URL(globalThis.FTModules?.world || 'world.js', document.baseURI).pathname
        .split('/')
        .at(-1)
    )
    assert.equal(await page.inputValue('#projectName'), 'Teton - Bus margin')
    assert(
      !(await scripts()).some((file) =>
        [engine, 'relief.js', 'tetons.js', 'coast.js'].includes(file)
      )
    )
    const photos = []
    page.on('request', (req) => {
      if (/\/data\/ortho\d+\.webp/.test(req.url())) photos.push(req.url())
    })
    let release
    const held = new Promise((resolve) => {
      release = resolve
    })
    await page.route('**/data/coast.js*', async (route) => {
      await held
      await route.continue()
    })
    try {
      await page.evaluate(() => {
        const button = document.getElementById('worldOpen')
        button.click()
        button.click()
      })
      await page.waitForFunction(() =>
        document.getElementById('worldRead').textContent.includes('TAS')
      )
      assert.equal((await scripts()).filter((s) => s === engine).length, 1)
      assert.deepEqual(photos, [])
      assert.deepEqual(page.problems, [])
    } finally {
      release()
      await page.unrouteAll({ behavior: 'wait' })
    }
  })
}
