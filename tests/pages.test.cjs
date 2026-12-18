const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')

test('Direct Upload keeps the workspace, Studio and session routes distinct', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'swort-pages-'))
  t.after(() => fs.rmSync(root, { force: true, recursive: true }))
  for (const filename of [
    'tools/stage-pages.cjs',
    'tools/stage-worker.cjs',
    'cloud/worker.mjs',
    'cloud/quotes.mjs',
    'hub.html',
    'index.html',
  ]) {
    const dest = path.join(root, filename)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(filename, dest)
  }
  fs.writeFileSync(path.join(root, '.env.test'), 'must never be staged')
  fs.writeFileSync(path.join(root, 'private.log'), 'must never be staged')
  execFileSync(process.execPath, ['tools/stage-pages.cjs'], { cwd: root })
  const dir = path.join(root, 'node_modules/.cache/flighttrace-assets')
  const read = (name) => fs.readFileSync(path.join(dir, name), 'utf8')
  for (const key of ['.env.test', 'private.log', 'cloud', 'tools'])
    assert.equal(fs.existsSync(path.join(dir, key)), false)
  assert.equal(read('index.html'), fs.readFileSync('hub.html', 'utf8'))
  assert.equal(read('studio.html'), fs.readFileSync('index.html', 'utf8'))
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
})
