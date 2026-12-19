// Pages normalizes HTML paths. Bundle server-only code into _worker.js and
// expose only the reviewed asset manifest. Build after npm ci --ignore-scripts.
const fs = require('node:fs')
const path = require('node:path')
const { buildSync } = require('esbuild')
require('./stage-worker.cjs')
const root = path.resolve(__dirname, '..')
const out = path.join(root, 'node_modules/.cache/flighttrace-assets')
const file = (name) => path.join(out, name)
fs.renameSync(file('index.html'), file('studio.html'))
const { version } = require('./browser-groups.json')
const extra = require('./browser-bundles.cjs')(out)
// Cloudflare injects a versioned, integrity-checked script on proxied pages.
// Keep worker, frame, and connection policies unchanged. Automatic collection
// uses the same-origin /cdn-cgi/rum endpoint. Local builds stay self-contained.
for (const page of [...require('./browser-groups.json').pages, 'deck']) {
  const name = file(page + '.html')
  const html = fs.readFileSync(name, 'utf8')
  const policy = html.includes("script-src 'self'") ? "script-src 'self'" : "default-src 'self';"
  if (!html.includes(policy)) throw Error('Missing script policy in ' + page)
  const script = policy === "script-src 'self'" ? policy : policy + " script-src 'self'"
  const suffix = policy.endsWith(';') ? ';' : ''
  fs.writeFileSync(
    name,
    html.replace(policy, script + ' https://static.cloudflareinsights.com/beacon.min.js/' + suffix)
  )
}
fs.copyFileSync(file('hub.html'), file('index.html'))
require('./offline-assets.cjs')(out, extra)
// Static release paths are immutable. HTML, manifests, the service worker and
// authentication responses must still be able to pick up a new deployment.
fs.appendFileSync(
  file('_headers'),
  '\n/static/*\n  Cache-Control: public, max-age=31536000, immutable\n/desktop-worker.js\n  Cache-Control: no-cache\n'
)
const stamped = [
  '/brand/*',
  '/data/*',
  '/vendor/*',
  '/deck/*',
  ...[
    'app',
    'hub',
    'studio',
    'designer',
    'scenery',
    'world',
    'pcb',
    'layout-desk',
    'net-sheet',
    'learn',
    'validation-lab',
    'research',
    'airframe',
    'assembly',
    'board-data',
    'circuit',
    'compute',
    'console-core',
    'console-worker',
    'distribution',
    'dynamics',
    'ecad',
    'engine',
    'field',
    'hardware',
    'identity',
    'kernel',
    'layout',
    'move-search',
    'process-lab',
    'reader',
    'review-board',
    'review-evidence',
    'review',
    'solid',
    'solid-worker',
    'step-worker',
    'study-worker',
    'telemetry-worker',
  ].map((f) => '/' + f + '.js'),
  '/studio.css',
  '/designer.css',
  '/hub.css',
  '/solid-kernel.css',
  '/console.css',
]
fs.writeFileSync(
  file('404.html'),
  '<!doctype html><title>Page missing</title><a href="/">Open FlightTrace</a>'
)
const adapter = `import backend from './cloud/worker.mjs'
export default {
  async fetch(request,env) {
    const url = new URL(request.url)
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const studio = url.pathname === '/index.html' ||
        ['desk', 'coach', 'study'].some((key) => url.searchParams.has(key))
      url.pathname = studio ? '/studio' : '/hub'
      return env.ASSETS.fetch(new Request(url, request))
    }
    if (!url.pathname.startsWith('/api/') &&
      url.search === '?v=${version}' && /\\.(?:js|mjs|css|woff2?|ttf|webp|svg|jpg|png|gz|xml)$/.test(url.pathname) &&
      url.pathname !== '/desktop-worker.js' && ['GET','HEAD'].includes(request.method)) {
      const asset = await env.ASSETS.fetch(request)
      if (asset.status !== 200 || (asset.headers.get('content-type') || '').includes('text/html')) return asset
      const response = new Response(asset.body, asset)
      response.headers.set('Cache-Control','public, max-age=31536000, immutable')
      return response
    }
    return backend.fetch(request, { ...env, PUBLIC_ORIGIN: 'https://swort.org' })
  }
}
`
const { metafile } = buildSync({
  absWorkingDir: root,
  stdin: { contents: adapter, sourcefile: 'pages-adapter.mjs', resolveDir: root },
  bundle: true,
  platform: 'browser',
  conditions: ['workerd', 'worker'],
  format: 'esm',
  target: 'es2022',
  minify: true,
  sourcemap: false,
  legalComments: 'eof',
  metafile: true,
  outfile: file('_worker.js'),
})
// Include the license notices of each server dependency in this bundle.
// No absolute build paths or package metadata files are published.
const notices = new Set()
for (const name of Object.keys(metafile.inputs)) {
  const relative = name
    .split('/node_modules/')
    .at(-1)
    .replace(/^node_modules\//, '')
  if (relative === name) continue
  const pkg = relative
    .split('/')
    .slice(0, relative.startsWith('@') ? 2 : 1)
    .join('/')
  const dir = path.resolve(root, name.slice(0, -relative.length), pkg)
  const license = ['LICENSE', 'LICENSE.txt', 'LICENSE.md']
    .map((n) => path.join(dir, n))
    .find((f) => fs.existsSync(f))
  if (!license) throw Error('Missing license for ' + pkg)
  const { version } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  notices.add(pkg + ' ' + version + '\n' + fs.readFileSync(license, 'utf8'))
}
if (notices.size) fs.writeFileSync(file('server-notices.txt'), [...notices].sort().join('\n\n'))
fs.writeFileSync(
  file('_routes.json'),
  JSON.stringify({
    version: 1,
    include: ['/', '/index.html', '/api/*', '/flighttrace', '/flighttrace/', ...stamped],
    exclude: [],
  })
)
