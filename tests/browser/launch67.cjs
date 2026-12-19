'use strict'
const assert = require('node:assert/strict')
module.exports = ({ test, visit, phone }) => {
  test('model inspection retains the selected aircraft and camera and returns focus on Escape', async () => {
    const p = await visit('hub.html', { viewport: phone })
    await p.selectOption('#previewModel', '7')
    await p.click('[data-pose=top]')
    await p.click('#expandView')
    await p.waitForSelector('#modelViewer[open] #aircraft')
    assert.equal(await p.locator('#previewModel').inputValue(), '7')
    await p.keyboard.press('Escape')
    await p.waitForSelector('#start #aircraft')
    assert.equal(await p.evaluate(() => document.activeElement.id), 'expandView')
    assert.equal(await p.getAttribute('[data-pose=top]', 'aria-pressed'), 'true')
    assert.equal(await p.getAttribute('#exhibitCaption', 'href'), 'index.html?vehicle=7#fleet')
    assert.equal(await p.locator('.toolRows a').count(), 6)
    await p.click('#allWorkspaces')
    await p.waitForSelector('#toolQuery')
    assert.deepEqual(p.problems, [])
  })
  test('the launch screen plots the saved altitude range and never substitutes the example graph', async () => {
    const p = await visit('hub.html', {
      viewport: phone,
      init: () => {
        localStorage.setItem(
          'swort.flighttrace.autosave.1',
          JSON.stringify({
            version: 'SWORT-1',
            workspace: { name: 'Bench 67' },
            p: {},
            rows: [
              { t: 0, h: 42 },
              { t: 30, h: 100 },
            ],
          })
        )
      },
    })
    await p.waitForSelector('#savedProfile')
    assert.equal(await p.textContent('#heightRange'), 'Altitude · 42.0 to 100.0 m')
    assert.equal(await p.isVisible('#runPreview'), false)
    assert.equal(await p.getAttribute('#launchData', 'href'), 'telemetry.html#current')
    assert.deepEqual(p.problems, [])
  })
  test('the phone replay action sits above bottom navigation without scrolling', async () => {
    const p = await visit('hub.html#home', { viewport: phone })
    await p.locator('#sampleReadout', { hasText: '13.20 s' }).waitFor()
    await p.evaluate(() => document.fonts.ready)
    assert.ok(
      await p.locator('#openSample').evaluate((el) => {
        const box = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(box.x + box.width / 2, box.bottom - 1))
      })
    )
    assert.deepEqual(p.problems, [])
  })
}
