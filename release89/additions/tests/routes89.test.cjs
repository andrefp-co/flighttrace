'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const create = require('../api/studio.cjs').create
for (const offline of [true, false])
  test(
    '89 private computation requires same-origin loopback and offline mode ' + offline,
    async () => {
      const app = create({ offline })
      await new Promise((r) => app.listen(0, '127.0.0.1', r))
      const origin = 'http://127.0.0.1:' + app.address().port
      const hdr = {
        'sec-fetch-site': 'same-origin',
        origin,
        'content-type': 'application/json',
        'x-flighttrace': 'review89',
      }
      const post = (extra) =>
        fetch(origin + '/engine/adapt89', {
          method: 'POST',
          headers: { ...hdr, ...extra },
          body: '{}',
        })
      try {
        for (const invalid of [
          { origin: 'https://swort.org' },
          { 'sec-fetch-site': 'cross-site' },
          { 'x-flighttrace': 'other' },
          { 'content-type': 'text/plain' },
        ]) {
          assert.equal((await post(invalid)).status, 403)
        }
        const clean = await post({})
        assert.equal(clean.status, offline ? 200 : 403)
        if (offline) assert.equal((await clean.json()).status, 'hold')
        for (const file of ['power89.js', 'volume89.js', 'evidence89.js', 'engine/thermal89']) {
          assert.equal((await fetch(origin + '/' + file)).status, 403)
          assert.equal(
            (await fetch(origin + '/' + file, { headers: { 'sec-fetch-site': 'cross-site' } }))
              .status,
            403
          )
          assert.equal((await fetch(origin + '/' + file, { headers: hdr })).status, 200)
        }
      } finally {
        app.closeAllConnections()
        app.close()
      }
    }
  )
