'use strict'
const assert = require('node:assert/strict')
module.exports = ({ test, visit, phone }) => {
  test('mobile tools preserve CAD, schematic, PCB and World actions across resizes', async () => {
    const page = await visit('index.html#cad', { viewport: { width: 320, height: 720 } })
    async function row(selector) {
      await page.waitForSelector(selector)
      const runs = await page.locator(selector).evaluateAll((items) =>
        items
          .filter((e) => e.getBoundingClientRect().width > 0)
          .map((e) => {
            const r = e.getBoundingClientRect()
            return {
              visible:
                r.left >= 0 &&
                r.right <= innerWidth &&
                e.scrollWidth <= e.clientWidth + 1 &&
                e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)),
              y: Math.round(r.top + r.height / 2),
            }
          })
      )
      assert(
        runs.length >= 3 && runs.every((r) => r.visible && Math.abs(r.y - runs[0].y) < 2),
        selector + ' ' + JSON.stringify(runs)
      )
    }
    await row('#ribbon > :is(#sketch,#revolve,#send,#cadMore)')
    assert(await page.isVisible('#cadMessage'))
    assert(await page.isHidden('#camera'))
    await page.click('#cadMore')
    await page.click('#spread')
    assert.equal(await page.textContent('#spread'), 'Assemble')
    assert(await page.isHidden('#cadTools'))
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.waitForSelector('#cadMore', { state: 'detached' })
    assert(await page.isVisible('#camera'))
    assert.equal(await page.textContent('#spread'), 'Assemble')
    await page.click('#spread')
    await page.setViewportSize(phone)
    await page.click('#circuitTab')
    await page.waitForSelector('#mlPaper .port')
    const pins = await page
      .locator('#mlPaper .port rect')
      .evaluateAll((rects) => rects.map((rect) => rect.getBoundingClientRect().height))
    assert(pins.length > 100 && Math.min(...pins) >= 24)
    const size = await page
      .locator('#mlPaper text')
      .evaluateAll((nodes) =>
        Math.min(...nodes.map((t) => parseFloat(getComputedStyle(t).fontSize) * t.getScreenCTM().a))
      )
    assert(size >= 12, String(size))
    await page.click('#mlPaper [data-ref="U1"] [data-pin="1"] rect')
    assert.equal(await page.inputValue('#mlProbe'), '3V3')
    await page.click('#mlFit')
    assert(await page.locator('#mlPaper').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await page.click('#mlFit')
    const restored = await page.locator('#mlPaper .port rect').first().boundingBox()
    assert(restored.height >= 24 && restored.x >= 0)
    await page.click('#mlDesk [data-doc="layoutTab"]')
    await row('#mlDesk :is(#mlPlanner,#mlIn,#mlOut,#mlMore)')
    const canvas = await page.locator('#mlCanvas').boundingBox()
    assert(canvas.y < 150 && canvas.height > phone.height / 2)
    await page.click('#mlMore')
    await page.click('#mlTools [data-mode="via"]')
    assert.equal(await page.getAttribute('#mlTools [data-mode="via"]', 'aria-pressed'), 'true')
    assert(await page.isHidden('#mlTools'))
    await page.click('#mlClose')
    await page.click('#toolMenu')
    await page.click('#worldOpen')
    await row('#worldLab .worldTop > :is(#worldPause,#wCamera,#wScope,#worldMore,#worldClose)')
    await page.click('#worldMore')
    await page.click('#wCinema')
    assert(await page.isVisible('#worldLab.cinema'))
    assert(await page.isHidden('#worldTools'))
    assert.deepEqual(page.problems, [])
  })
}
