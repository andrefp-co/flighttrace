'use strict'
const assert = require('node:assert/strict')

module.exports = ({ test, visit }) => {
  test('a first visit can open the board bill of materials directly from Manufacture', async () => {
    const page = await visit('index.html')
    await page.locator('#menubar').getByRole('menuitem', { name: 'Manufacture' }).click()
    await page.getByRole('menuitem', { name: 'Board bill of materials' }).click()
    await page.waitForSelector('.stationTable tr:nth-child(2)')
    assert.match(await page.innerText('.stationTable'), /STM32/)
    assert.deepEqual(page.problems, [])
  })
  test('the Design menu loads the assembly before opening its 3D inspector', async () => {
    const page = await visit('index.html')
    await page.locator('#menubar').getByRole('menuitem', { name: 'Design' }).click()
    await page.getByRole('menuitem', { name: 'Inspect assembly in 3D' }).click()
    await page.waitForSelector('#solidHost canvas')
    await page.locator('#solidInfo', { hasText: 'Assembly /' }).waitFor()
    assert.match(await page.innerText('#solidInfo'), /11200\.00 .*7190\.00 .*mm/)
    assert.equal(await page.locator('#solidKernel[open]').count(), 0)
    assert.equal(await page.locator('#solidOpen').count(), 1)
    assert.ok(await page.locator('#nodes button').count())
    assert.deepEqual(page.problems, [])
  })
}
