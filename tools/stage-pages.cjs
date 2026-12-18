// Build the dashboard Direct Upload variant. Pages serves HTML at extensionless
// paths, including / for index.html. Keep the Studio URL unambiguous.
const fs = require('node:fs')
const path = require('node:path')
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
const quotes = fs.readFileSync(path.join(root, 'cloud/quotes.mjs'), 'utf8')
const source = fs
  .readFileSync(path.join(root, 'cloud/worker.mjs'), 'utf8')
  .replace(
    "import { handleQuote } from './quotes.mjs'",
    () =>
      'const handleQuote = (() => { \n' +
      quotes.replace('export async function handleQuote', 'async function handleQuote') +
      '\nreturn handleQuote })()'
  )
const adapter = `const backend = makeWorker()
export default {
  fetch(request,env) {
    const url = new URL(request.url)
    // Preserve links from the install manifest, course pages and existing bookmarks.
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
if (!source.includes('export default makeWorker()')) throw Error('Check Pages adapter')
fs.writeFileSync(
  file('_worker.js'),
  source
    .replace('export default makeWorker()', adapter)
    .replace('export function makeWorker', 'function makeWorker')
)
fs.writeFileSync(
  file('_routes.json'),
  JSON.stringify({
    version: 1,
    include: ['/', '/index.html', '/api/*', '/flighttrace', '/flighttrace/'],
    exclude: [],
  })
)
