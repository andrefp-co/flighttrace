const assert = require('node:assert/strict')
module.exports = ({ test, visit, phone }) => {
  test('Diagnostic replay, CSIA and benchmark routes work on mobile without sending logs', async () => {
    const p = await visit('diagnosis.html', { viewport: phone })
    p.setDefaultTimeout(6500)
    await p.waitForSelector('#peak')
    assert.equal(await p.innerText('#gap'), '0.0 mV')
    await p.click('#tap')
    assert.equal(await p.innerText('#gap'), '91.5 mV')
    await p.click('#saveRef')
    await p.click('#hasPack')
    await p.click('#hasPath')
    assert.match(await p.innerText('#comparison'), /Lost coverage/)
    await p.click('#exampleCsv')
    assert.match(await p.innerText('#measurement'), /Only A/)
    await p.locator('nav a[href="#trust"]').click()
    await p.waitForSelector('#events button')
    assert.match(await p.innerText('#trustStatus'), /CRITICAL/)
    const jsonl = [0, 0.04]
      .map((t, i) =>
        JSON.stringify({
          t,
          trust: { battery: i ? 0.2 : 0.9 },
          health: { contained_errors: 0, bad_samples: 0 },
          diagnosis: { nominal: 1 },
          level: 'NORMAL',
        })
      )
      .join('\n')
    const upload = (sel, name, body) =>
      p.setInputFiles(sel, { name, mimeType: 'text/plain', buffer: Buffer.from(body) })
    await upload('#log', 'review.jsonl', jsonl)
    await p.waitForFunction(() =>
      document.getElementById('trustName').textContent.includes('Imported')
    )
    await p.locator('nav a[href="#power"]').click()
    await upload(
      '#csv',
      'sample.csv',
      't,current_a,bus_v,pack_v\n0,2,23.84,23.88\n0.04,2,23.84,23.96'
    )
    await p.locator('#linked').check()
    assert.match(await p.innerText('#measurement'), /held 1/)
    await p.locator('nav a[href="#tests"]').click()
    await p.waitForSelector('#tbody td')
    assert.match(await p.innerText('#tbody'), /90/)
    for (const [mode, expected] of [
      ['sample', '26'],
      ['cells', '19063'],
      ['dash', '0.8528'],
    ]) {
      await p.selectOption('#dataset', mode)
      await p.waitForFunction(
        (t) => document.getElementById('tbody').textContent.includes(t),
        expected
      )
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    assert.deepEqual(p.problems, [])
  })
}
