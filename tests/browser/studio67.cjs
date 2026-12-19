'use strict'
const assert = require('node:assert/strict')

module.exports = ({ test, visit }) => {
  test('Studio remembers workspace labels across CAD, board, reload and phone rotation', async () => {
    const page = await visit('index.html#cad')
    const rail = page.locator('nav.suite')
    const toggle = rail.locator('.ftToggle')
    const width = async () => (await rail.boundingBox()).width
    const compact = await width()
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    assert.equal(await page.locator('#modelTab').getAttribute('aria-label'), 'CAD assembly')
    await toggle.click()
    assert.ok((await width()) > compact)
    await page.click('#layoutTab')
    const board = page.locator('#mlDesk[open] nav.docRail')
    await board.waitFor()
    assert.equal(await board.locator('.ftToggle').getAttribute('aria-expanded'), 'true')
    await board.locator('[data-doc=modelTab]').click()
    await page.waitForSelector('#designer')
    await page.reload()
    await toggle.waitFor()
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    await page.setViewportSize({ width: 390, height: 844 })
    assert.equal(await toggle.isVisible(), false)
    await page.locator('#ftSteps').focus()
    await page.keyboard.press('Home')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'ftSteps')
    await page.setViewportSize({ width: 1440, height: 900 })
    await toggle.click()
    assert.equal(await width(), compact)
    assert.deepEqual(page.problems, [])
  })
}
