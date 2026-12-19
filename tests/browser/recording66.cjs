'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
module.exports = ({ test, visit, phone }) => {
  test('An encrypted multi-block World recording reaches analysis intact without a large session item', async () => {
    const p = await visit('analyzer.html', { viewport: phone })
    const fixture = await p.evaluate(async () => {
      const lines = ['time_s,airspeed_mps,stress_fraction,failed,event']
      for (let i = 0; i <= 50000; i++) {
        const last = i === 50000
        lines.push(
          [i / 5, 123.125, 0.123456789, last ? 1 : 0, last ? 'Overspeed failure' : ''].join(',')
        )
      }
      const csv = lines.join('\n')
      const id = await FlightRecording.storeCSV(csv, 'Test vehicle')
      const copy = await FlightRecording.loadCSV(id)
      return {
        id,
        identical: (await copy.file.text()) === csv,
        size: csv.length,
        ticket: sessionStorage.getItem(DeviceProfile.scope('swort.flighttrace.transfer.' + id))
          .length,
      }
    })
    assert.ok(fixture.size > 1024 * 1024)
    assert.ok(fixture.ticket < 512)
    assert.equal(fixture.identical, true)
    await p.goto(new URL('analyzer.html?source=simulation#recording=' + fixture.id, p.url()).href)
    await p.locator('#recordingRange').waitFor()
    assert.match(await p.innerText('#name'), /Test vehicle/)
    assert.match(await p.innerText('#recordingRange'), /50[,.\s]?001 samples/)
    await p.locator('#terminalEvent').click()
    assert.equal(await p.evaluate(() => cursor), 10000)
    const [download] = await Promise.all([p.waitForEvent('download'), p.click('#originalCSV')])
    const body = fs.readFileSync(await download.path(), 'utf8')
    assert.equal(body.length, fixture.size)
    assert.ok(body.endsWith('1,Overspeed failure'))
    assert.deepEqual(p.problems, [])
    const other = await p.context().newPage()
    await other.goto(p.url())
    await other.locator('#notice', { hasText: 'unavailable in this tab' }).waitFor()
    assert.doesNotMatch(await other.innerText('#name'), /Test vehicle/)
    await other.close()
    await p.reload()
    await p.locator('#recordingRange').waitFor()
    assert.equal(
      await p.evaluate(async (id) => {
        const time = Date.now
        Date.now = () => time() + 7201000
        try {
          await FlightRecording.loadCSV(id)
          return false
        } catch {
          return !sessionStorage.getItem(DeviceProfile.scope('swort.flighttrace.transfer.' + id))
        } finally {
          Date.now = time
        }
      }, fixture.id),
      true
    )
  })
}
