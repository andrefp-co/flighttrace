const { test } = require('node:test'),
  assert = require('node:assert/strict')
const { create, solve } = require('../api/studio.cjs')
test('local native bridge serves studio and rejects unpaired or foreign requests', async () => {
  const server = create()
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const origin = 'http://127.0.0.1:' + server.address().port
  try {
    const call = (from, key, name = 'hello', data = {}) =>
      fetch(origin + '/engine/' + name, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-flighttrace': key, origin: from },
        body: JSON.stringify(data),
      })
    assert.match(await (await fetch(origin)).text(), /name="local-engine"/)
    assert.equal((await call(origin, 'studio')).status, 200)
    assert.equal((await call('https://andrefp-co.github.io', 'studio')).status, 403)
    assert.equal((await call('https://example.com', 'studio')).status, 403)
    assert.equal((await call(origin, 'studio', 'other')).status, 403)
    assert.equal((await call(origin, 'studio', 'solid', { edge: 'invalid' })).status, 422)
    assert.equal((await call(origin, 'studio', 'spice', { net: '.end' })).status, 422)
  } finally {
    server.close()
  }
})
test('native inputs reject unsupported geometry and arbitrary decks', async () => {
  await assert.rejects(solve('solid', { plane: 'XYZ', radius: 2 }), /plane/)
  await assert.rejects(
    solve('spice', { ...require('../hardware').initial, net: '.control\n.endc' }),
    /Line 1/
  )
})
