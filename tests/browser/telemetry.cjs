const assert = require('node:assert/strict')
module.exports = ({ test, visit, phone }) => {
  test('A note stays local, links the exact sample and refuses another recording', async () => {
    const p = await visit('telemetry.html', { viewport: phone })
    p.setDefaultTimeout(9000)
    await p.waitForSelector('#traces canvas')
    await p.waitForSelector('#events button')
    assert.equal(await p.inputValue('#channel'), 'bank_deg')
    assert.equal(await p.locator('#events button').count(), 2)
    await p.getByRole('button', { name: 'Go to min of bank_deg' }).click()
    await p.waitForFunction(() =>
      document.querySelector('.track output').textContent.startsWith('-21.55')
    )
    const upload = (body) =>
      p.setInputFiles('#recording', {
        name: 'run.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(body),
      })
    await upload('time_s,bus_v,power_w\n0,23,12\n1,17,18\n2,24,24')
    await p.waitForFunction(() => document.getElementById('readout').textContent.includes('3 rows'))
    await p.fill('#limit', '20')
    await p.click('#applyLimit')
    await p.waitForSelector('#events button')
    assert.equal(await p.locator('#events button').count(), 2)
    await p.locator('#events button').first().click()
    await p.waitForFunction(() => document.getElementById('stamp').textContent.startsWith('1.000'))
    await p.check('#discussion input[type=checkbox]')
    await p.locator('#discussion textarea:visible').last().fill('Check the current reading')
    await p.getByRole('button', { name: 'Add note' }).click()
    const pin = p.locator('#discussion [role=log] button').first()
    await pin.waitFor()
    await p.locator('#events button').last().click()
    await p.waitForFunction(() => document.getElementById('stamp').textContent.startsWith('2.000'))
    await pin.click()
    await p.waitForFunction(() => document.getElementById('stamp').textContent.startsWith('1.000'))
    await p.click('#demo')
    await p.waitForFunction(() =>
      document.getElementById('readout').textContent.includes('601 rows')
    )
    await pin.click()
    assert.match(await p.innerText('#discussion'), /matching run/)
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await p.getByRole('button', { name: 'Group chat' }).click()
    assert.ok(!(await p.innerText('#discussion')).includes('Check the current reading'))
    assert.deepEqual(p.problems, [])
  })
  test('The event strip opens a local draft and returns to the selected chart on a phone', async () => {
    const p = await visit('telemetry.html', { viewport: { width: 320, height: 670 } })
    p.setDefaultTimeout(6500)
    await p.waitForSelector('#events button[aria-current]')
    assert.equal(await p.locator('#events button[aria-current]').innerText(), '↑ 15.300 s')
    await p.locator('#events button').last().click()
    await p.waitForFunction(() => document.getElementById('stamp').textContent.startsWith('21.200'))
    assert.equal(await p.locator('#events button[aria-current]').innerText(), '↓ 21.200 s')
    const draft = p.locator('#discussion .tr-root > textarea')
    await draft.fill('Draft survives changing tabs')
    await p.getByRole('button', { name: 'Group chat' }).click()
    await p.click('#capture')
    assert.equal(await draft.inputValue(), 'Draft survives changing tabs')
    assert.equal(await p.locator('#discussion .tr-attach input').isChecked(), true)
    assert.match(await p.innerText('#discussion .tr-attach'), /bank_deg.*21.200 s/)
    await p.getByRole('button', { name: 'Add note' }).click()
    await p.click('#backToPlot')
    assert.equal(await p.evaluate(() => document.activeElement.textContent), 'bank_deg')
    await p.selectOption('#channel', 'alpha_deg')
    await p.click('#addTrace')
    await p.click('#capture')
    await draft.fill('Inspect angle at crossing')
    await p.getByRole('button', { name: 'Add note' }).click()
    await p.getByRole('button', { name: 'Go to min of bank_deg' }).click()
    await p.waitForFunction(() =>
      document.querySelector('.track output').textContent.startsWith('-21.55')
    )
    await p.locator('#discussion .tr-target').last().click()
    await p.waitForFunction(
      () =>
        document.activeElement.textContent === 'alpha_deg' &&
        document.getElementById('stamp').textContent.startsWith('21.200')
    )
    assert.ok(
      await p.evaluate(() => {
        const box = document.querySelector('.track.active canvas').getBoundingClientRect()
        return (
          box.top >= 0 &&
          box.bottom <= innerHeight &&
          document.documentElement.scrollWidth <= innerWidth
        )
      })
    )
    await p.getByRole('button', { name: 'Group chat' }).click()
    assert.ok(!(await p.innerText('#discussion')).includes('Inspect angle at crossing'))
    assert.deepEqual(p.problems, [])
  })
  test('Missing projects and stale or mismatched replay links never silently substitute the example', async () => {
    const p = await visit('telemetry.html#current', { viewport: phone })
    p.setDefaultTimeout(7000)
    await p.waitForSelector('#readout.error')
    assert.equal(await p.locator('#traces canvas').count(), 0)
    const token = 'check_invalid_sample_123'
    const key = 'swort.review.focus.' + token
    for (const kind of ['expired', 'digest', 'length', 'time', 'invalid']) {
      await p.evaluate(
        async ({ kind, key }) => {
          const raw = JSON.stringify({
            rows: [
              { t: 0, h: 2 },
              { t: 1, h: 1 },
            ],
          })
          const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
          const digest = Array.from(new Uint8Array(bytes), (b) =>
            b.toString(16).padStart(2, '0')
          ).join('')
          localStorage.setItem(Revisions.key, raw)
          sessionStorage.setItem(
            key,
            JSON.stringify({
              when: Date.now() - (kind === 'expired' ? 121000 : 0),
              digest: kind === 'digest' ? '0'.repeat(64) : digest,
              index: 0,
              t: kind === 'time' ? 1 : 0,
              source: 'current',
              channel: 'current',
              bus_v: [5, 4],
              current: kind === 'length' ? [1] : kind === 'invalid' ? [1, 'x'] : [1, 2],
            })
          )
        },
        { kind, key }
      )
      await p.goto(new URL('telemetry.html?check=' + kind + '#focus=' + token, p.url()).href)
      await p.waitForSelector('#readout.error')
      assert.match(await p.innerText('#readout'), /Return to replay/)
      assert.equal(await p.evaluate((key) => sessionStorage.getItem(key), key), null)
      assert.equal(new URL(p.url()).hash, '')
      assert.equal(await p.locator('#traces canvas').count(), 0)
      assert.ok(await p.locator('#returnReplay').isVisible())
    }
    await p.click('#demo')
    await p.waitForSelector('#events button[aria-current]')
    assert.equal(await p.inputValue('#channel'), 'bank_deg')
    assert.deepEqual(p.problems, [])
  })
  test('An encrypted project export requires a passphrase, decrypts locally and asks before saving plaintext', async () => {
    const p = await visit('hub.html#projects', { viewport: phone })
    p.setDefaultTimeout(9500)
    await p.click('#lockedCopies summary')
    await p.click('#lockFile')
    const phrase = 'test only long unique passphrase'
    const fields = p.locator('#passwordArea input')
    await fields.nth(0).fill(phrase)
    await fields.nth(1).fill(phrase)
    const [download] = await Promise.all([
      p.waitForEvent('download'),
      p.getByRole('button', { name: 'Encrypt and download' }).click(),
    ])
    const path = await download.path()
    const body = require('fs').readFileSync(path, 'utf8')
    assert.equal(JSON.parse(body).format, 'SWORT-LOCKED-1')
    assert.ok(!body.includes(phrase) && !body.includes('Teton'))
    await p.setInputFiles('#lockedInput', path)
    await fields.first().fill(phrase)
    const [d] = await Promise.all([
      p.waitForEvent('dialog'),
      p.getByRole('button', { name: 'Unlock', exact: true }).click(),
    ])
    assert.match(d.message(), /decrypted/)
    assert.deepEqual(p.problems, [])
  })
}
