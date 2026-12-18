'use strict'
const assert = require('node:assert/strict')

module.exports = ({ test, visit }) => {
  test('closing the PCB and restoring in the same turn keeps the underlying workspace', async () => {
    const page = await visit('index.html#cad')
    await page.waitForSelector('#nodes button')
    await page.click('#pcOpen')
    await page.waitForSelector('#pcb[open]')
    await page.evaluate(() => {
      const saved = JSON.parse(saveProject())
      document.getElementById('pcClose').click()
      restoreRun(saved)
    })
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    )
    assert.equal(new URL(page.url()).hash, '#cad')
    assert.equal(await page.locator('#pcb').isVisible(), false)
    await page.click('#pcOpen')
    await page.waitForSelector('#pcb[open]')
    assert.deepEqual(page.problems, [])
  })
  test('adding boards after B999999 reuses free IDs and survives a save and restore', async () => {
    const page = await visit('index.html#cad')
    await page.waitForSelector('#nodes button')
    // The first prototype is created on demand in the hosted build.
    await page.click('#pcOpen')
    await page.click('#pcClose')
    await page.evaluate(() => {
      const raw = JSON.parse(saveProject())
      raw.workspace.boards.items[0].id = 999999
      restoreRun(raw)
    })
    await page.click('#pcOpen')
    await page.click('#newBoard')
    await page.click('#newBoard')
    const state = await page.evaluate(() => {
      const copy = JSON.parse(saveProject())
      restoreRun(copy)
      const { items, active } = ProjectBoards.save()
      return { ids: items.map((item) => item.id), active }
    })
    assert.deepEqual(state, { ids: [999999, 1, 2], active: 2 })
    assert.deepEqual(page.problems, [])
  })
  test('a removed board drops its CAD link on restore and keeps the mounted shape', async () => {
    const page = await visit('index.html#cad')
    await page.waitForSelector('#nodes button')
    await page.click('#pcOpen')
    await page.click('#boardReturn')
    await page.waitForSelector('#editBoard')
    const result = await page.evaluate(() => {
      const original = JSON.parse(saveProject())
      const mounted = original.workspace.design.parts.at(-1)
      restoreRun(structuredClone(original))
      const valid = Designer.save().parts.at(-1)
      // Simulate another editor replacing B1 with a different board while retaining the solid.
      original.workspace.boards.items[0].id = 17
      restoreRun(original)
      const detached = JSON.parse(saveProject()).workspace.design.parts.at(-1)
      return {
        linked: valid.boardId === 1 && !!valid.boardStamp,
        detached: !('boardId' in detached) && !('boardStamp' in detached),
        samePart:
          detached.uid === mounted.uid &&
          JSON.stringify(detached.shape) === JSON.stringify(mounted.shape),
      }
    })
    assert.deepEqual(result, { linked: true, detached: true, samePart: true })
    assert.deepEqual(page.problems, [])
  })
  test('a deleted sketch target cannot overwrite its identical copy, even after reload', async () => {
    const page = await visit('index.html#cad')
    await page.waitForSelector('#nodes button')
    await page.click('#blank')
    await page.click('#sketch')
    await page.click('#skRect')
    await page.fill('#ftDepth', '40')
    await page.click('#extrude')
    await page.click('#duplicate')
    const copy = await page.evaluate(() => Designer.save().parts[1].uid)
    await page.locator('#nodes button').first().click()
    await page.getByText('Edit sketch / depth', { exact: true }).click()
    await page.fill('#ftDepth', '73')
    await page.evaluate(() => document.getElementById('deleteCAD').click())
    await page.click('#extrude')
    assert.match(await page.innerText('#skHelp'), /edited part changed/)
    const draft = await page.evaluate(() => {
      const design = JSON.parse(saveProject()).workspace.design
      flushWorkspace()
      return { editId: design.drawing.editId, depth: design.drawing.depth }
    })
    assert.deepEqual(draft, { editId: -1, depth: 73 })
    await page.reload()
    await page.waitForSelector('#extrude')
    await page.click('#extrude')
    const after = await page.evaluate(() =>
      Designer.save().parts.map((p) => ({ uid: p.uid, depth: p.profile.depth }))
    )
    assert.equal(after.length, 2)
    assert.deepEqual(after[0], { uid: copy, depth: 40 })
    assert.notEqual(after[1].uid, copy)
    assert.equal(after[1].depth, 73)
    assert.deepEqual(page.problems, [])
  })
}
