const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const os = require('node:os')
const { isPublic } = require('../tools/public-assets.cjs')
const build = require('../tools/offline-assets.cjs')
const source = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
const scope = 'https://example.test/flighttrace/'
const absolute = (file) => new URL(file, scope).href
const version = source('hub.js').match(/desktop-worker\.js\?v=(\d+)/)[1]
const asset = (file) => file + '?v=' + version

async function start({
  clean = false,
  denied = false,
  fail = false,
  prior = false,
  bundles,
  status,
} = {}) {
  const events = {}
  const fetched = new Set()
  const removed = []
  let skipped = false
  let downloads = 0
  const store = {
    async addAll(list) {
      downloads++
      if (fail) throw Error('Offline')
      for (const item of list) {
        assert.equal(item.mode, 'same-origin')
        assert.equal(item.credentials, 'omit')
        assert.equal(item.redirect, 'error')
        assert.ok(item.url.startsWith(scope))
        assert.ok(!fetched.has(item.url), item.url)
        fetched.add(item.url)
      }
    },
    async keys() {
      return [...fetched].map((url) => ({ url }))
    },
    async match(url) {
      if (fetched.has(url))
        return new Response('offline', { headers: { 'content-type': 'text/html' } })
    },
  }
  const self = {
    location: new URL(absolute(asset('desktop-worker.js'))),
    registration: { scope },
    FLIGHTTRACE_OFFLINE: bundles,
    skipWaiting() {
      skipped = true
    },
    clients: { claim() {} },
    addEventListener(event, fn) {
      events[event] = fn
    },
  }
  const oldName = 'swort-public:' + encodeURIComponent('/flighttrace/') + ':installed:previous'
  const context = {
    self,
    URL,
    Response,
    Headers,
    Request,
    console: { warn() {} },
    caches: {
      async open(key) {
        if (denied) throw Error('Disabled')
        if (key === oldName) return { keys: async () => [new Request(absolute('hub.html'))] }
        return store
      },
      async has() {
        return fetched.size > 0
      },
      async keys() {
        if (denied) throw Error('Disabled')
        return prior ? [oldName, 'unrelated-site-data'] : []
      },
      async delete(name) {
        removed.push(name)
      },
    },
    async fetch(req, opts) {
      if (opts?.method === 'HEAD') return { type: clean ? 'opaqueredirect' : 'basic' }
      if (status) return new Response('server', { status })
      if (req.mode === 'navigate' && req.url.includes('desk')) {
        return new Response('desktop', { headers: { 'content-type': 'text/html' } })
      }
      throw Error('Offline')
    },
  }
  vm.runInNewContext(source('desktop-worker.js'), context)
  async function send(event, payload = {}) {
    let work
    events[event]({
      ...payload,
      waitUntil(p) {
        work = p
      },
    })
    await work
  }
  async function activate() {
    await send('install')
    await send('activate')
  }
  async function message(type, origin = new URL(scope).origin) {
    let reply
    await send('message', {
      origin,
      source: { url: absolute('hub.html') },
      data: { type },
      ports: [
        {
          postMessage(result) {
            reply = result
          },
        },
      ],
    })
    return reply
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
  return {
    request,
    fetched,
    activate,
    message,
    removed,
    oldName,
    skipped: () => skipped,
    downloads: () => downloads,
  }
}

test('Saving offline is explicit, atomic, reusable and scoped to the app', async () => {
  const app = await start()
  await app.activate()
  assert.equal(await app.message('check-shell'), 'missing')
  assert.equal(await app.message('save-shell', 'https://other.test'), undefined)
  assert.equal(app.downloads(), 0)
  assert.equal(await app.message('save-shell'), 'ready')
  assert.equal(await app.message('check-shell'), 'ready')
  assert.equal(await app.message('save-shell'), 'ready')
  assert.equal(app.downloads(), 1)
  app.fetched.delete(absolute('index.html'))
  assert.equal(await app.message('check-shell'), 'missing')
  const failed = await start({ fail: true })
  await failed.activate()
  assert.equal(await failed.message('save-shell'), 'unavailable')
  assert.equal(await failed.message('check-shell'), 'missing')
})

test('A failed upgrade keeps the prior offline release in place', async () => {
  const failed = await start({ prior: true, fail: true })
  await assert.rejects(failed.activate(), /Offline/)
  assert.equal(failed.skipped(), false)
  assert.deepEqual(failed.removed, [])
  const success = await start({ prior: true })
  await success.activate()
  assert.equal(await success.message('check-shell'), 'ready')
  assert.deepEqual(success.removed, [success.oldName])
})

test('Offline shell contains all linked local assets, editor workers and terrain', async () => {
  const { request, fetched, activate, message } = await start()
  await activate()
  await message('save-shell')
  for (const file of [
    'hub.html',
    'index.html',
    'analyzer.html',
    'research.html',
    'learn.html',
    'diagnosis.html',
    'telemetry.html',
    'validate.html',
  ]) {
    assert.equal(await (await request(file)).text(), 'offline')
    for (const match of source(file).matchAll(
      /<(?:link|script|img)\s[^>]*?(?:src|href)="([^"]+)"/g
    )) {
      const url = match[1]
      if (url.startsWith('https://swort.org/') || url.endsWith('sitemap.xml')) continue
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
  for (const name of [
    'brand/deck.jpg',
    'data/fixture.js',
    'data/relief.js',
    'data/tetons.js',
    'world.js',
    'study-worker.js',
    'field.js',
    'solid-kernel.css',
    'data/symbols.gz',
  ]) {
    assert.ok(fetched.has(absolute(asset(name))), name)
  }
  for (const url of fetched) assert.ok(isPublic(url.slice(scope.length).split('?')[0]), url)
})

test('Allowed HTML aliases work offline on source and clean Pages hosts', async () => {
  for (const clean of [true, false]) {
    const { request, activate, message } = await start({ clean })
    await activate()
    await message('save-shell')
    for (const file of [
      '',
      'index.html',
      'index.html?coach=best&study=joint',
      'index.html?example=teton',
      'hub',
      'hub.html',
      'learn',
      'learn.html',
      'validate',
      'validate.html',
      asset('validate.html'),
    ]) {
      assert.equal(await (await request(file)).text(), 'offline')
    }
  }
})

test('Pages uses generated bundles and preserves Studio aliases and worker imports', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-offline-'))
  try {
    const entry = 'static/v' + version + '/studio.js'
    const lazy = 'static/v' + version + '/board.js'
    const css = 'static/v' + version + '/studio.css'
    fs.mkdirSync(path.join(dir, path.dirname(entry)), { recursive: true })
    fs.mkdirSync(path.join(dir, 'brand'))
    for (const page of [
      'hub',
      'studio',
      'analyzer',
      'research',
      'validate',
      'learn',
      'diagnosis',
      'telemetry',
    ])
      fs.writeFileSync(
        path.join(dir, page + '.html'),
        '<script src="' + entry + '"></script><link rel="stylesheet" href="' + css + '">'
      )
    for (const file of ['desktop-worker.js', entry, lazy, 'brand/plex-mono.woff2'])
      fs.writeFileSync(path.join(dir, file), '')
    fs.writeFileSync(path.join(dir, css), '@font-face{src:url(../../brand/plex-mono.woff2)}')
    assert.throws(() => build(dir, ['https://other.test/not-allowed.js']), /Invalid offline asset/)
    assert.throws(() => build(dir, ['/api/session']), /Invalid offline asset/)
    build(dir, [lazy])
    const self = {}
    vm.runInNewContext(fs.readFileSync(path.join(dir, 'desktop-worker.js'), 'utf8'), { self })
    const app = await start({ clean: true, bundles: self.FLIGHTTRACE_OFFLINE })
    await app.activate()
    assert.equal(await app.message('save-shell'), 'ready')
    for (const file of [
      '',
      'studio',
      'studio.html',
      'index.html',
      'hub.html',
      'flighttrace',
      entry,
      lazy,
      css,
      'brand/plex-mono.woff2',
      asset('circuit.js'),
    ])
      assert.equal(await (await app.request(file)).text(), 'offline')
    const alias = await app.request('flighttrace/')
    assert.equal(alias.status, 302)
    assert.equal(alias.headers.get('location'), scope)
    assert.equal(app.request(asset('studio.js')), undefined)
    assert.ok(app.fetched.has(absolute('studio')))
    assert.ok(!app.fetched.has(absolute('index.html')))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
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
    'index.html?token=opaque',
    'index.html?desk=kicad&secret=123',
  ]) {
    assert.equal(request(file), undefined, file)
  }
  assert.equal(request('learn.html', { method: 'POST' }), undefined)
  assert.equal(
    request('hub.html', { headers: new Headers({ authorization: 'opaque' }) }),
    undefined
  )
  assert.equal(
    request(asset('hub.js'), { headers: new Headers({ range: 'bytes=0-100' }) }),
    undefined
  )
})

test('Desktop shared memory remains available with storage denied', async () => {
  const { request, activate, message } = await start({ denied: true })
  await activate()
  assert.equal(await message('save-shell'), 'unavailable')
  for (const file of ['?desk=kicad', 'index.html?desk=freecad']) {
    const response = await request(file)
    assert.equal(response.headers.get('Cross-Origin-Opener-Policy'), 'same-origin')
    assert.equal(response.headers.get('Cross-Origin-Embedder-Policy'), 'credentialless')
  }
})

test('No-copy navigation resolves to a self-contained recovery page even if storage fails', async () => {
  for (const denied of [false, true]) {
    const { activate, request } = await start({ denied, bundles: [] })
    await activate()
    for (const path of ['', 'studio', 'telemetry', 'learn.html', 'flighttrace/']) {
      const reply = await request(path)
      assert.equal(reply.status, 503)
      assert.equal(reply.headers.get('Cache-Control'), 'no-store')
      assert.match(reply.headers.get('Content-Type'), /^text\/html/)
      assert.match(reply.headers.get('Content-Security-Policy'), /default-src 'none'/)
      const text = await reply.text()
      assert.match(text, /Try again/)
      assert.doesNotMatch(text, /<script|<img|<link/i)
    }
    assert.equal(request('api/session'), undefined)
    assert.equal(request('?code=callback'), undefined)
  }
})

test('Only transient gateway failures use the saved public page, preserving other server responses', async () => {
  for (const status of [401, 403, 404, 429, 502, 503, 504]) {
    const { activate, request, message } = await start({ status })
    await activate()
    assert.equal((await request('learn')).status, status)
    assert.equal(await message('save-shell'), 'ready')
    const reply = await request('learn')
    assert.equal(await reply.text(), status >= 502 ? 'offline' : 'server')
  }
})
