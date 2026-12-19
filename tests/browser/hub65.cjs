'use strict'
const assert = require('node:assert/strict')
module.exports = ({ test, visit, phone }) => {
  test('revision input becomes visible only after the working copy is ready', async () => {
    const p = await visit('hub.html#projects', {
      viewport: phone,
      init: () => {
        const fetchFile = window.fetch.bind(window)
        const pending = new Promise((resolve) => {
          window.releaseExample = resolve
        })
        window.fetch = async (...args) => {
          if (String(args[0]).endsWith('teton-project.json')) await pending
          return fetchFile(...args)
        }
      },
    })
    await p.waitForSelector('#revisionLoading')
    assert.equal(await p.isVisible('#label'), false)
    await p.evaluate(() => window.releaseExample())
    await p.fill('#label', 'First edit')
    await p.press('#label', 'Enter')
    await p.locator('#versions .row', { hasText: 'First edit' }).waitFor()
    assert.deepEqual(p.problems, [])
  })
  test('recovery preserves damaged bytes and requires explicit approval before restoring a snapshot', async () => {
    const raw = '{"partial":'
    const p = await visit('hub.html', { viewport: phone })
    await p.evaluate(async (raw) => {
      const snapshot = await (await fetch('teton-project.json')).json()
      snapshot.workspace.name = 'Recovered wing'
      await Revisions.add('Intact snapshot', JSON.stringify(snapshot))
      await Revisions.add('Broken revision', '{')
      DeviceProfile.storage().setItem(Revisions.key, raw)
      location.hash = 'projects'
    }, raw)
    await p.reload()
    await p.waitForSelector('#recoverProject')
    assert.equal(await p.isVisible('#saveBar'), false)
    const restore = (name) =>
      p.locator('#versions .row', { hasText: name }).getByText('Restore', { exact: true }).click()
    await restore('Broken revision')
    await p.locator('#notice', { hasText: 'unreadable' }).waitFor()
    await restore('Intact snapshot')
    await p.waitForFunction(() => !document.querySelector('#versions button:disabled'))
    assert.match(p.alerts.at(-1), /download-only backup/)
    assert.equal(await p.evaluate(() => DeviceProfile.storage().getItem(Revisions.key)), raw)
    p.removeAllListeners('dialog')
    p.on('dialog', (d) => (d.type() === 'confirm' ? d.accept() : d.dismiss()))
    await restore('Intact snapshot')
    await p.waitForURL('**/index.html')
    await p.waitForFunction(() => document.querySelector('#saved').textContent === 'Saved locally')
    const result = await p.evaluate(async () => {
      const list = await Revisions.store('readonly', (s) => s.getAll())
      return {
        name: JSON.parse(DeviceProfile.storage().getItem(Revisions.key)).workspace.name,
        originals: list.filter((entry) => entry.damaged).map((entry) => entry.json),
      }
    })
    assert.deepEqual(result, { name: 'Recovered wing', originals: [raw] })
    assert.deepEqual(p.problems, [])
  })
  test('Studio recovery restores a snapshot in place and clears a transient save error', async () => {
    const p = await visit('hub.html', { viewport: phone })
    await p.evaluate(async () => {
      const snapshot = await (await fetch('teton-project.json')).json()
      snapshot.workspace.name = 'Known good'
      await Revisions.add('Snapshot', JSON.stringify(snapshot))
      DeviceProfile.storage().setItem(Revisions.key, '{')
    })
    await p.goto(new URL('index.html#cad', p.url()).href)
    await p.waitForFunction(() => document.querySelector('#saved').textContent.includes('Recover'))
    assert.match(await p.getAttribute('#saved', 'title'), /recover a revision/)
    p.removeAllListeners('dialog')
    p.on('dialog', (d) => (d.type() === 'confirm' ? d.accept() : d.dismiss()))
    await p.evaluate(() => document.querySelector('#saved').click())
    await p
      .locator('#revisions .sysbar', { hasText: 'Snapshot' })
      .getByText('Restore', { exact: true })
      .click()
    await p.waitForFunction(() => document.querySelector('#saved').textContent === 'Saved locally')
    assert.equal(await p.inputValue('#projectName'), 'Known good')
    const result = await p.evaluate(() => {
      const write = Storage.prototype.setItem
      Storage.prototype.setItem = () => {
        throw Error('Quota hit')
      }
      document.querySelector('#projectName').value = 'Saved again'
      const first = flushWorkspace()
      Storage.prototype.setItem = write
      const next = flushWorkspace()
      return [first, next, document.querySelector('#saved').title]
    })
    assert.deepEqual(result, [false, true, 'Autosave settings'])
    assert.deepEqual(p.problems, [])
  })
  test('overview keeps the exact selected sample and channel through a telemetry round trip', async () => {
    const p = await visit('hub.html#home', { viewport: phone })
    p.setDefaultTimeout(10000)
    await p.locator('#spanDetail', { hasText: 'Excursion 1 of 2' }).waitFor()
    await p.click('#nextFailure')
    await p.locator('#spanDetail', { hasText: 'Excursion 2 of 2' }).waitFor()
    assert.equal(await p.isEnabled('#nextFailure'), false)
    await p.click('#prevFailure')
    await p.locator('#sampleReadout', { hasText: '13.20 s' }).waitFor()
    await p.click('[data-channel="bus_v"]')
    const saved = await p.innerText('#sampleReadout')
    await p.hover('#trace', { position: { x: 120, y: 50 } })
    await p.click('#openSample')
    await p.locator('#stamp', { hasText: '13.200 s' }).waitFor()
    assert.equal(await p.inputValue('#channel'), 'bus_V')
    assert.equal(await p.locator('#channel option[value="power_W"]').count(), 1)
    assert.equal(new URL(p.url()).hash, '')
    assert.ok(
      await p.evaluate(() =>
        Object.keys(sessionStorage).every((k) => !k.startsWith('swort.review.focus.'))
      )
    )
    await p.click('#returnReplay')
    await p.waitForSelector('[data-channel="bus_v"][aria-pressed="true"]')
    await p.locator('#sampleReadout', { hasText: '13.20 s' }).waitFor()
    assert.equal(await p.innerText('#sampleReadout'), saved)
    assert.deepEqual(p.problems, [])
  })
  test('project chooser finds aliases, keeps selected vehicle and compares revisions without restoring', async () => {
    const p = await visit('hub.html', { viewport: { width: 320, height: 764 } })
    p.setDefaultTimeout(10000)
    await p.selectOption('#previewModel', '7')
    assert.equal(await p.getAttribute('#exhibitCaption', 'href'), 'index.html?vehicle=7#fleet')
    await p.click('#chooseWorkspace')
    await p.fill('#toolQuery', 'plot csv')
    assert.equal(await p.locator('#toolChoices a').count(), 1)
    assert.equal(await p.getAttribute('#toolChoices a', 'href'), 'telemetry.html')
    await p.fill('#toolQuery', 'revisions')
    await p.press('#toolQuery', 'Enter')
    await p.fill('#label', 'Layout A')
    await p.press('#label', 'Enter')
    await p.locator('#versions .row', { hasText: 'Layout A' }).waitFor()
    await p.fill('#versionSearch', 'Wing B')
    await p.locator('#versionEmpty', { hasText: 'No matching' }).waitFor()
    await p.fill('#versionSearch', 'layout')
    await p.getByRole('button', { name: 'Compare', exact: true }).click()
    await p.locator('#versions td', { hasText: '601' }).first().waitFor()
    assert.equal(await p.evaluate(() => DeviceProfile.storage().getItem(Revisions.key)), null)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320)
    assert.deepEqual(p.problems, [])
  })
  test('a saved project resumes its last editor and passes its own trace to telemetry', async () => {
    const p = await visit('hub.html')
    p.setDefaultTimeout(10000)
    await p.evaluate(async () => {
      const saved = await (await fetch('teton-project.json')).json()
      saved.workspace.name = 'Ridge 72'
      DeviceProfile.storage().setItem(Revisions.key, JSON.stringify(saved))
      sessionStorage.setItem(DeviceProfile.scope('swort.studio.last-view.v1'), '#layout')
    })
    await p.reload()
    await p.locator('#launchStudio', { hasText: 'Resume PCB layout' }).waitFor()
    assert.equal(await p.getAttribute('#launchStudio', 'href'), 'index.html#layout')
    assert.equal(await p.getAttribute('#launchData', 'href'), 'telemetry.html#current')
    await p.click('.startFoot [data-mark="project"]')
    await p.locator('#sampleReadout', { hasText: '13.20 s' }).waitFor()
    assert.equal(
      await p.getAttribute('.hubNav a[href^="telemetry"]', 'href'),
      'telemetry.html#current'
    )
    await p.click('#openSample')
    await p.locator('#stamp', { hasText: '13.200 s' }).waitFor()
    assert.match(await p.innerText('#readout'), /Ridge 72/)
    assert.equal(await p.inputValue('#channel'), 'current_A')
    assert.deepEqual(p.problems, [])
  })
}
