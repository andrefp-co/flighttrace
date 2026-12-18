'use strict'
const assert = require('node:assert/strict')

// Check computed names in expanded panels. innerText can be empty for a closed
// disclosure even when a link has text, so it is not an accessible name test.
module.exports = ({ test, visit, desktop, phone }) => {
  for (const viewport of [desktop, phone]) {
    test('workspace controls have names at ' + viewport.width + ' px', async () => {
      for (const route of [
        'analyzer.html',
        'learn.html',
        'validate.html',
        'research.html',
        'hub.html#review',
      ]) {
        const page = await visit(route, { viewport })
        if (route.startsWith('hub')) {
          await page.waitForSelector('#reviewBoard .pr-intro')
          const findings = page.locator('#reviewBoard details')
          assert.ok((await findings.count()) > 1)
          for (const finding of await findings.all()) {
            if ((await finding.getAttribute('open')) === null)
              await finding.locator('summary').click()
          }
          assert.equal(await page.locator('#reviewBoard details:not([open])').count(), 0)
          assert.equal(await page.locator('.pr-body :is(button,a):not([aria-label])').count(), 0)
          const saves = await page
            .locator('.pr-option button')
            .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label')))
          assert.ok(saves.every((label) => label?.startsWith('Save copy of ')))
          assert.equal(new Set(saves).size, 3)
        } else {
          if (route === 'research.html') {
            await page.locator('#alfa details summary').click()
            assert.match(
              await page.getAttribute('#scrub', 'aria-valuetext'),
              /Airspeed.*Ground speed.*Throttle.*Climb/
            )
          }
          if (route === 'validate.html') {
            await page.click('#example')
            await page.waitForSelector('#scrub[aria-valuetext]')
            assert.match(await page.getAttribute('#scrub', 'aria-valuetext'), /Measured.*Residual/)
            assert.notEqual(
              await page.getAttribute('#loadSim', 'aria-label'),
              await page.getAttribute('#loadObs', 'aria-label')
            )
          }
          await page.click('#suiteSwitch summary')
          assert.ok((await page.locator('#suiteLinks a:visible').count()) >= 17)
          assert.equal(await page.locator('#suiteLinks a:not([aria-label])').count(), 0)
        }
        for (const role of [
          'link',
          'button',
          'slider',
          'spinbutton',
          'combobox',
          'textbox',
          'searchbox',
          'checkbox',
          'radio',
          'img',
        ]) {
          const missing = page.getByRole(role, { name: /^\s*$/ })
          assert.equal(await missing.count(), 0, route + ' unnamed ' + role)
        }
        assert.equal(
          await page.locator('input[type=file]:not([aria-label]):not([aria-labelledby])').count(),
          0,
          route + ' upload'
        )
        assert.deepEqual(page.problems, [])
        await page.close()
      }
    })
  }
}
