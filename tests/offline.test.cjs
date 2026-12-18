const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const source = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
const scope = 'https://example.test/flighttrace/'
const absolute = (file) => new URL(file, scope).href

async function start({ clean = false, denied = false } = {}) {
  const events = {}
  const fetched = new Set()
  const store = {
    async addAll(list) {
      for (const item of list) {
        assert.equal(item.mode, 'same-origin')
        assert.equal(item.credentials, 'omit')
        assert.equal(item.redirect, 'error')
        assert.ok(item.url.startsWith(scope))
        fetched.add(item.url)
      }
    },
    async match(url) {
      if (fetched.has(url)) return new Response('offline')
    },
  }
  const self = {
    location: new URL(absolute('desktop-worker.js?v=59')),
    registration: { scope },
    skipWaiting() {},
    clients: { claim() {} },
    addEventListener(event, fn) {
      events[event] = fn
    },
  }
  const context = {
    self,
    URL,
    Response,
    Headers,
    Request,
    console: { warn() {} },
    caches: {
      async open() {
        if (denied) throw Error('Disabled')
        return store
      },
      async keys() {
        return []
      },
    },
    async fetch(req, opts) {
      if (opts?.method === 'HEAD') return { type: clean ? 'opaqueredirect' : 'basic' }
      if (req.mode === 'navigate' && req.url.includes('desk')) {
        return new Response('desktop', { headers: { 'content-type': 'text/html' } })
      }
      throw Error('Offline')
    },
  }
  vm.runInNewContext(source('desktop-worker.js'), context)
  for (const event of ['install', 'activate']) {
    let work
    events[event]({
      waitUntil(p) {
        work = p
      },
    })
    await work
  }
  function request(file, args = {}) {
    let response
    events.fetch({
      request: {
        url: absolute(file),
        method: 'GET',
        mode: 'navigate',
        headers: new Headers(),
        ...args,
      },
      respondWith(p) {
        response = p
      },
    })
    return response
  }
  return { request, fetched }
}

test('Offline shell contains linked local assets and bundled validation data', async () => {
  const { request, fetched } = await start()
  for (const file of ['hub.html', 'learn.html', 'validate.html']) {
    assert.equal(await (await request(file)).text(), 'offline')
    for (const match of source(file).matchAll(
      /<(?:link|script|img)\s[^>]*?(?:src|href)="([^"]+)"/g
    )) {
      const url = match[1]
      assert.ok(fetched.has(absolute(url)), url)
      if (url.includes('.css')) {
        for (const font of source(url.split('?')[0]).matchAll(/url\(['"]?([^'")]+)/g)) {
          assert.ok(fetched.has(absolute(font[1])), font[1])
        }
      }
    }
  }
  assert.ok(fetched.has(absolute('brand/studio.svg')))
  assert.ok(fetched.has(absolute('teton-project.json')))
  assert.ok(fetched.has(absolute('brand/deck.jpg?v=59')))
  assert.ok(fetched.has(absolute('data/fixture.js?v=59')))
  for (const url of fetched) assert.doesNotMatch(url, /\/api\//)
})

test('Allowed HTML aliases work offline on static and clean URL hosts', async () => {
  for (const clean of [true, false]) {
    const { request } = await start({ clean })
    for (const file of ['hub', 'hub.html', 'learn', 'learn.html', 'validate', 'validate.html']) {
      assert.equal(await (await request(file)).text(), 'offline')
    }
  }
})

test('Offline service worker bypasses APIs, cross-origin URLs and private requests', async () => {
  const { request } = await start()
  for (const file of [
    'api/projects',
    'api/me?desk',
    '/api/login',
    '/other/hub.html',
    'https://other.test/flighttrace/hub.html',
    'hub.html?token=123',
    'hub.js?v=58',
    'private.json',
    'index.html',
  ]) {
    assert.equal(request(file), undefined, file)
  }
  assert.equal(request('learn.html', { method: 'POST' }), undefined)
  assert.equal(
    request('hub.html', { headers: new Headers({ authorization: 'opaque' }) }),
    undefined
  )
  assert.equal(
    request('hub.js?v=59', { headers: new Headers({ range: 'bytes=0-100' }) }),
    undefined
  )
})

test('Desktop shared memory remains available with storage denied', async () => {
  const { request } = await start({ denied: true })
  for (const file of ['?desk=kicad', 'index.html?desk=freecad']) {
    const response = await request(file)
    assert.equal(response.headers.get('Cross-Origin-Opener-Policy'), 'same-origin')
    assert.equal(response.headers.get('Cross-Origin-Embedder-Policy'), 'credentialless')
  }
})
