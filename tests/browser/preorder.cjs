'use strict'
const assert = require('node:assert/strict')
const L = require('../../layout')
module.exports = ({ test, visit, phone }) => {
  test('Preorder checks the working copy and compares files locally without changing pricing', async () => {
    const project = structuredClone(require('../../teton-project.json'))
    project.workspace.multilayer = L.example()
    const files = L.files(project.workspace.multilayer)
    const page = await visit('hub.html', { viewport: phone })
    await page.evaluate(
      (data) => localStorage.setItem('swort.flighttrace.autosave.1', JSON.stringify(data)),
      project
    )
    await page.goto(new URL('hub.html#fabricate', page.url()).href, { waitUntil: 'commit' })
    await page.reload()
    await page.locator('.qTitle span[data-level="block"]').waitFor({ timeout: 10000 })
    assert.match(await page.innerText('.qReview'), /199 of 601/)
    await page.fill('.qFields [name="reference"]', 'Draft order')
    await page.locator('.qReview summary', { hasText: 'Compare exported' }).click()
    const fileList = ['components.csv', 'connections.csv', 'layout.json'].map((name) => ({
      name,
      mimeType: 'text/plain',
      buffer: Buffer.from(files[name]),
    }))
    const picker = page.locator('.qReview input[type=file]')
    await picker.setInputFiles(fileList)
    await page
      .locator('.qReview [role="status"]', { hasText: 'All three files match' })
      .waitFor({ timeout: 5000 })
    fileList[0].buffer = Buffer.from(files['components.csv'] + 'x')
    await picker.setInputFiles(fileList)
    await page
      .locator('.qReview [role="status"]', { hasText: 'Different at line' })
      .waitFor({ timeout: 5000 })
    assert.equal(await page.inputValue('.qFields [name="reference"]'), 'Draft order')
    for (const width of [320, 390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 840 })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    }
    await page.evaluate(() =>
      dispatchEvent(new StorageEvent('storage', { key: 'swort.flighttrace.autosave.1' }))
    )
    await page.locator('.qReview', { hasText: 'out of date' }).waitFor()
    assert.equal(await picker.count(), 0)
    assert.deepEqual(page.problems, [])
  })
}
