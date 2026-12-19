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
