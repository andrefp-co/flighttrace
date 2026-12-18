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
fs.copyFileSync(file('hub.html'), file('index.html'))
fs.writeFileSync(
  file('404.html'),
  '<!doctype html><title>Page missing</title><a href="/">Open FlightTrace</a>'
)
const adapter = `import backend from './cloud/worker.mjs'
export default {
  fetch(request,env) {
    const url = new URL(request.url)
    if (url.pathname === '/' || url.pathname === '/index.html') {
      const studio = url.pathname === '/index.html' ||
        ['desk', 'coach', 'study'].some((key) => url.searchParams.has(key))
      url.pathname = studio ? '/studio' : '/hub'
      return env.ASSETS.fetch(new Request(url, request))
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
    include: ['/', '/index.html', '/api/*', '/flighttrace', '/flighttrace/'],
    exclude: [],
  })
)
