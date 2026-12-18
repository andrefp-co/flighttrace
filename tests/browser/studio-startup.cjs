'use strict'
const assert = require('node:assert/strict')

module.exports = ({ test, visit }) => {
  test('Drawing restores the example without loading CAD and preserves edited geometry', async () => {
    const page = await visit('index.html')
    const reopen = async () => {
      await page.reload()
      await page.waitForFunction(() => /^Saved/.test(document.getElementById('saved').textContent))
      await page.waitForSelector('#drDrawing')
    }
    const inspect = () =>
      page.evaluate(() => ({
        cad: globalThis.StudioModules
          ? Array.from(document.scripts).some((script) =>
              new URL(script.src, location.href).pathname.endsWith('/cad.js')
            )
          : null,
        wing: Designer.save().parts[2].mass,
        heights: rows.map((r) => Scenery.ground(r)),
      }))
    const before = await inspect()
    assert.notEqual(before.cad, true)
    assert.ok(before.heights.length > 1 && before.heights.every(Number.isFinite))
    await reopen()
    assert.deepEqual(await inspect(), before)
    // A sample outside the inset expands the map. The example trajectory must
    // still use the same elevations, including the interpolation at each frame.
    assert.ok(await page.evaluate(() => Number.isFinite(Scenery.ground({ x: 12500, y: 0 }))))
    assert.deepEqual(await inspect(), before)
    await page.evaluate(() => {
      const store = DeviceProfile.storage()
      const saved = JSON.parse(store.getItem(Revisions.key))
      saved.workspace.design.parts[2].mass++
      store.setItem(Revisions.key, JSON.stringify(saved))
    })
    await reopen()
    const edited = await inspect()
    assert.notEqual(edited.cad, false)
    assert.equal(edited.wing, before.wing + 1)
    assert.deepEqual(page.alerts, [])
    assert.deepEqual(page.problems, [])
  })
}
