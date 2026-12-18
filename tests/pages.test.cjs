const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')

test('Direct Upload keeps the workspace, Studio and session routes distinct', async (t) => {
  const modules = path.resolve('node_modules')
  const root = fs.mkdtempSync(path.join(modules, 'swort-pages-'))
  t.after(() => fs.rmSync(root, { force: true, recursive: true }))
  const names = require('../tools/public-assets.json')
  for (const filename of [
    'tools/browser-groups.json',
    'tools/browser-bundles.cjs',
    'tools/offline-assets.cjs',
    'tools/studio-modules.js',
    'tools/stage-pages.cjs',
    'tools/stage-worker.cjs',
    'tools/public-assets.cjs',
    'cloud/worker.mjs',
    'cloud/quotes.mjs',
    ...(fs.existsSync('cloud/passkeys.mjs') ? ['cloud/passkeys.mjs'] : []),
    ...names,
  ]) {
    const dest = path.join(root, filename)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(filename, dest)
  }
  fs.writeFileSync(path.join(root, 'tools/public-assets.json'), JSON.stringify(names))
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true })
  fs.writeFileSync(path.join(root, 'docs/private.json'), 'private fixture')
  fs.writeFileSync(path.join(root, 'local-project.csv'), 'private fixture')
  fs.writeFileSync(path.join(root, 'customer.js'), 'private fixture')
  fs.writeFileSync(path.join(root, '.env.test'), 'must never be staged')
  fs.writeFileSync(path.join(root, 'private.log'), 'must never be staged')
  execFileSync(process.execPath, ['tools/stage-pages.cjs'], { cwd: root })
  const dir = path.join(root, 'node_modules/.cache/flighttrace-assets')
  const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8')
  for (const key of [
    '.env.test',
    'private.log',
    'docs/private.json',
    'customer.js',
    'local-project.csv',
    'cloud',
    'tools',
  ])
    assert.equal(fs.existsSync(path.join(dir, key)), false)
  const { version, pages, groups, hubGroups } = require('../tools/browser-groups.json')
  const folder = 'static/v' + version + '/'
  assert.equal(read('index.html'), read('hub.html'))
  for (const page of pages) {
    const html = read(page + '.html')
    assert.ok(html.includes(folder + page + '.js'))
    assert.ok(html.includes(folder + page + '.css'))
    assert.equal((html.match(/<script\s/g) || []).length, 1)
    assert.equal((html.match(/rel="stylesheet"/g) || []).length, 1)
    assert.ok(read('desktop-worker.js').includes(folder + page + '.js'))
  }
  assert.ok(!read(folder + 'hub.js').includes('globalThis.SwortQuotes='))
  assert.ok(read(folder + 'project.js').includes('globalThis.SwortQuotes='))
  assert.ok(read(folder + 'hub.js').includes(folder + 'project.js'))
  for (const group of Object.keys({ ...groups, ...hubGroups })) {
    assert.ok(read(folder + group + '.js').length > 100)
    assert.ok(read('desktop-worker.js').includes(folder + group + '.js'))
    assert.ok(!read('studio.html').includes(folder + group + '.js'))
  }
  for (const name of ['index', 'studio', 'learn', 'analyzer', 'validate', 'research', 'deck']) {
    const policy = read(name + '.html').match(/script-src [^;"]+/)[0]
    assert.ok(policy.includes('https://static.cloudflareinsights.com/beacon.min.js/'))
    assert.ok(!policy.includes("'unsafe-inline'"))
  }
  assert.match(read('robots.txt'), /Sitemap: https:\/\/swort.org\/sitemap.xml/)
  assert.match(read('sitemap.xml'), /https:\/\/swort.org\/studio/)
  assert.match(
    read('_headers'),
    /\/static\/\*\n  Cache-Control: public, max-age=31536000, immutable/
  )
  assert.match(read('_headers'), /frame-ancestors 'none'/)
  assert.match(read('_headers'), /X-Frame-Options: DENY/)
  assert.match(read('_headers'), /Strict-Transport-Security: max-age=31536000/)
  const routes = JSON.parse(read('_routes.json'))
  assert.ok(routes.include.includes('/api/*'))
  fs.renameSync(path.join(dir, '_worker.js'), path.join(dir, 'app.mjs'))
  const worker = (await import(pathToFileURL(path.join(dir, 'app.mjs')).href)).default
  const env = { ASSETS: { fetch: async (r) => new Response(new URL(r.url).pathname) } }
  const get = (route) => worker.fetch(new Request('https://swort.org' + route), env)
  assert.equal(await (await get('/')).text(), '/hub')
  assert.equal(await (await get('/index.html?coach=best')).text(), '/studio')
  assert.equal((await get('/flighttrace/')).headers.get('location'), 'https://swort.org/')
  assert.equal((await (await get('/api/session')).json()).configured, false)
  for (const file of ['/data/coast.js', '/brand/emblem.webp', '/study-worker.js']) {
    assert.match((await get(file + '?v=' + version)).headers.get('cache-control'), /immutable/)
    assert.equal((await get(file)).headers.get('cache-control'), null)
    assert.equal((await get(file + '?v=0')).headers.get('cache-control'), null)
  }
  assert.equal((await get('/desktop-worker.js?v=' + version)).headers.get('cache-control'), null)
  assert.equal(
    (await get('/api/session?v=' + version)).headers.get('cache-control'),
    'private, no-store'
  )
})
