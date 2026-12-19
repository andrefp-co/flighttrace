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
  test('phone camera pinches and orbits without editing the flight or the aircraft', async () => {
    const page = await visit('index.html#flight', { viewport: { width: 390, height: 844 } })
    await page.waitForSelector('#display')
    await page.waitForFunction(() => Scenery.available())
    const state = () => page.evaluate(() => [JSON.stringify(rows), Airframe.obj(faces)])
    const before = await state()
    const box = await page.locator('#display').boundingBox()
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 2 })
    const touch = (type, points) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map((dx, id) => ({
          id,
          x: box.x + box.width / 2 + dx,
          y: box.y + box.height / 2,
        })),
      })
    const original = await page.evaluate(() => [zoom, orbit])
    await touch('touchStart', [-45, 45])
    await touch('touchMove', [-65, 65])
    await touch('touchEnd', [])
    await page.waitForFunction((z) => zoom > z, original[0])
    assert.equal(await page.evaluate(() => orbit), original[1])
    await touch('touchStart', [0])
    await touch('touchMove', [38])
    await touch('touchEnd', [])
    await page.waitForFunction((o) => orbit !== o, original[1])
    await page.evaluate(() => render())
    assert.equal(await page.evaluate(() => flightTouches.size), 0)
    assert.deepEqual(await state(), before)
    assert.deepEqual(page.problems, [])
  })
}
