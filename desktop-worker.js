// Only explicitly saved, public application files belong to this cache.
// URLs are defined by the release, never by messages or user-supplied documents.
const scope = new URL(self.registration.scope)
// A browser can check the previous registration URL after a deployment.
// The executing release owns the cache name, independent of the request URL.
const version = '67'
const prefix = 'swort-public:' + encodeURIComponent(scope.pathname) + ':installed:'
const cacheName = prefix + version + '.power1'
const absolute = (name) => new URL(name, scope).href
const stamped = (names) =>
  names
    .trim()
    .split(/\s+/)
    .map((name) => name + '?v=' + encodeURIComponent(version))

// Static source installs use the individual files. Pages replaces this list
// with the actual deployed references, including the lazy editor bundles.
const sourceFiles = `
  telemetry.css telemetry.js team-relay.js team-relay.css adapt-monitor.js isolation.js diagnosis.css diagnosis.js airframe.js analysis.js app.js assembly-review.css assembly-review.js assembly.js assistant.js
  atlas.js atmosphere.js bench.css board-checks.js board-data.js board-link.js board-review.js
  brand.css brand/deck.jpg brand/emblem-paper.png brand/emblem-sheet.webp brand/emblem.webp brand/emblem-small.webp brand/favicon-32x32.png
  brand/wordmark-light-72h.png brand/wordmark.png bundle.js charts.js circuit.js coach.css
  coach.js commands.js components.js compute.js console.css console.js dashboard.js
  data/alfa-results.js data/controller-routes.js data/fixture.js data/layout-parts.js
  data/model.js data/nasa-results.js data/overview.js data/package-meshes.js data/packages.js
  data/sections.js dc-study.css dc-study.js designer.css designer.js desktop.css desktop.js
  diagnostic-ui.js diagnostics.js distribution.js document-bridge.js documents.css documents.js
  drawing.css drawing.js dynamics.js earth.js ecad.js editor.js electronics.css engine.js
  engineering-guide.js entry.js envelope.js exhibit.js explore.css explore.js external-flow.js
  fleet.js foam.js forest.js frame.css frame.js hardware.js hub.css hub.js continuum-ui.css continuum-ui.js continuum-fleet.js lift-path.js flight-power.js power-review.js power-desk.js power-desk.css identity.js recordings.js inspect.js
  instruments.js lab.js layout-desk.js layout.css layout.js learn.css learn.js live.css live.js
  move-search.js move-ui.js native.js navigation.js net-sheet.js orbit.js packaging.js
  passkeys.js pcb.css pcb.js login.css portal.css predict.js process-lab.js profiles.js quote.css quote.js
  render.js replay.js research.css review-board.css review-board.js review-evidence.js
  review-ui.js review.css review.js revisions.js router.js scenery.js schematic-core.js scope.js
  session.js sheet-editor.css sheet-editor.js shell.css shell.js solid-kernel.js station.css
  station.js stream.js studies.js studio-rail.js studio-workspace.css studio-workspace.js
  studio.css studio.js studio.webmanifest studio27.css study-panel.js study.js style.css
  suite-detail.css suite-detail.js suite.css systems.css systems.js trainer.js validation-lab.css
  validation-lab.js vendor/clipper.js vendor/earcut.js workbench.js workspace.js world.css
  world.js
  brand/bebasneue-BebasNeue-Regular.ttf brand/dmmono-DMMono-Regular.ttf
  brand/plex-sans.woff2 brand/plex-mono.woff2
`
// Workers import modules independently of the document bundles.
const background = `
  data/nasa-adapt.json data/nasa-airport.json data/cell-replay.json telemetry-worker.js console-worker.js console-core.js kernel.js field.js reader.js engine.js
  solid-worker.js solid.js solid-kernel.css console.css step-worker.js study-worker.js review-board.js review-evidence.js
  airframe.js assembly.js ecad.js hardware.js distribution.js board-data.js
  vendor/clipper.js vendor/earcut.js data/layout-parts.js data/package-meshes.js layout.js
  compute.js process-lab.js dynamics.js circuit.js review.js move-search.js
  data/coast.js data/relief.js data/tetons.js
  data/ortho0.webp data/ortho1.webp data/ortho2.webp data/ortho3.webp
  data/feature.xml data/symbols.gz data/materials.gz data/footprints.gz
`
const assets = new Set([
  ...(self.FLIGHTTRACE_OFFLINE || stamped(sourceFiles)),
  ...stamped(background),
  'teton-project.json',
  'brand/studio.svg',
  'vendor/three.webgpu.min.js',
  'vendor/three.core.min.js',
  'vendor/GLTFLoader.js',
  'vendor/BufferGeometryUtils.js',
  'brand/emblem.webp',
  'brand/wordmark-light-72h.png',
  'brand/plex-sans.woff2',
  'brand/plex-mono.woff2',
])
const pages = ['hub', 'learn', 'validate', 'analyzer', 'research', 'diagnosis', 'telemetry']
const pageStudio = self.FLIGHTTRACE_OFFLINE ? 'studio' : 'index'
const rootHub = !!self.FLIGHTTRACE_OFFLINE || scope.href === 'https://swort.org/'
const aliases = new Map()
for (const name of [...pages, pageStudio]) {
  aliases.set(name, name)
  aliases.set(name + '.html', name)
}
aliases.set('index.html', pageStudio)
aliases.set('', rootHub ? 'hub' : pageStudio)
if (rootHub) {
  aliases.set('flighttrace', 'hub')
  aliases.set('flighttrace/', 'hub')
}

const pagePaths = (name) => (name === 'index' ? ['index.html'] : [name + '.html', name])

async function complete(cache) {
  const paths = new Set((await cache.keys()).map((req) => req.url))
  for (const path of assets) if (!paths.has(absolute(path))) return false
  return [...pages, pageStudio].every((page) =>
    pagePaths(page).some((path) => paths.has(absolute(path)))
  )
}

let pending
async function save() {
  const cache = await caches.open(cacheName)
  if (await complete(cache)) return
  const options = { mode: 'same-origin', credentials: 'omit' }
  // Capture the actual public route. A redirect response cannot satisfy an
  // offline navigation with redirect mode manual on every browser.
  const probe = await fetch(absolute('hub.html'), {
    ...options,
    method: 'HEAD',
    redirect: 'manual',
    cache: 'no-store',
  })
  const clean = probe.type === 'opaqueredirect'
  const routes = [...pages, pageStudio].map((name) => {
    const choices = pagePaths(name)
    return clean ? choices.at(-1) : choices[0]
  })
  const requests = [...routes, ...assets].map(
    (name) =>
      new Request(absolute(name), {
        ...options,
        redirect: 'error',
        cache: assets.has(name) && name !== 'teton-project.json' ? 'default' : 'reload',
      })
  )
  // A redirect, missing file or quota error fails the entire transaction.
  await cache.addAll(requests)
  if (!(await complete(cache))) throw Error('Incomplete offline release')
}

function prepare() {
  if (!pending)
    pending = save().finally(() => {
      pending = undefined
    })
  return pending
}

async function install() {
  let previous
  try {
    previous = (await caches.keys()).filter((key) => key.startsWith(prefix) && key !== cacheName)
  } catch {
    // Shared memory headers must still work when site storage is disabled.
    return self.skipWaiting()
  }
  // Ordinary visits never preload CAD, the map or electronics. If this device
  // already saved a full release, do not replace it until the new copy succeeds.
  for (const key of previous) {
    if ((await (await caches.open(key)).keys()).length) {
      await prepare()
      break
    }
  }
  await self.skipWaiting()
}

self.addEventListener('install', (e) => e.waitUntil(install()))
self.addEventListener('activate', (e) => e.waitUntil(activate()))
async function activate() {
  await self.clients.claim()
  try {
    if ((await caches.has(cacheName)) && (await complete(await caches.open(cacheName)))) {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key)
    }
  } catch {
    // Retain the old copy if storage becomes unavailable.
  }
}

self.addEventListener('message', (event) => {
  const reply = event.ports[0]
  if (!reply || event.origin !== scope.origin || !event.source?.url?.startsWith(scope.href)) return
  const action = event.data?.type
  if (action !== 'save-shell' && action !== 'check-shell') return
  event.waitUntil(
    (async () => {
      try {
        if (action === 'save-shell') await prepare()
        const ok = (await caches.has(cacheName)) && (await complete(await caches.open(cacheName)))
        reply.postMessage(ok ? 'ready' : 'missing')
      } catch {
        reply.postMessage('unavailable')
      }
    })()
  )
})

async function cached(paths) {
  try {
    if (!(await caches.has(cacheName))) return
    const cache = await caches.open(cacheName)
    for (const path of paths) {
      const copy = await cache.match(absolute(path))
      if (copy) return copy
    }
  } catch {
    // A browser can disable or evict the cache.
  }
}

// No external scripts, offline cache, or storage access required to recover.
function recoveryPage() {
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Connection interrupted | SWORT FlightTrace</title>
<style>
:root{color-scheme:dark;background:#101113;color:#ecedef;font:16px/1.55 system-ui,sans-serif}
body{max-width:29rem;margin:0 auto;padding:clamp(3rem,15vh,10rem) 1.5rem}
header{font-size:.85rem;font-weight:650;letter-spacing:.08em}
h1{font-size:1.6rem;line-height:1.15;margin:2rem 0 .75rem}
p{color:#c6cbd1}a{display:inline-block;padding:.7rem 1.4rem;background:#ecedef;color:#101113;
font-weight:600;text-decoration:none;border-radius:3px;margin:.5rem 0}a:focus-visible{outline-offset:5px}
</style>
<header>SWORT / FlightTrace</header>
<main>
<h1>Connection interrupted</h1>
<p>This page couldn’t load and there’s no offline copy available. Check your connection and try again.</p>
<a href="">Try again</a>
<p>Keep your site data. Clearing it can remove projects stored on this device.</p>
</main>
</html>`
  return new Response(html, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

async function pageResponse(request, name, isolate) {
  let response
  try {
    response = await fetch(request)
  } catch {
    // The transport failed. Never reject a navigation on a cache miss.
  }
  if (!response || [502, 503, 504].includes(response.status)) {
    const saved = await cached(pagePaths(name))
    if (!saved) return response || recoveryPage()
    // Without this normal redirect, relative assets would resolve under
    // /flighttrace/static/ instead of /static/ in the offline document.
    if (new URL(request.url).pathname === scope.pathname + 'flighttrace/')
      return Response.redirect(scope.href, 302)
    response = saved
  }
  if (!isolate || !response.ok || !response.headers.get('content-type')?.includes('text/html'))
    return response
  const headers = new Headers(response.headers)
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless')
  return new Response(response.body, { headers, status: response.status })
}

const studioParams = {
  coach: ['best'],
  study: ['power', 'flight', 'joint', 'bench'],
  example: ['teton'],
  studio: ['', '1'],
  desk: ['freecad', 'kicad', 'board', 'library', 'layout', 'schematic', 'assembly'],
}
self.addEventListener('fetch', (e) => {
  const request = e.request
  const u = new URL(request.url)
  if (
    request.method !== 'GET' ||
    u.origin !== scope.origin ||
    !u.pathname.startsWith(scope.pathname) ||
    request.headers.has('authorization') ||
    request.headers.has('range')
  )
    return
  const local = u.pathname.slice(scope.pathname.length)
  const asset = local + u.search
  if (assets.has(asset)) {
    e.respondWith(cached([asset]).then((copy) => copy || fetch(request)))
    return
  }
  if (request.mode !== 'navigate' || !aliases.has(local)) return
  let name = aliases.get(local)
  if (u.search) {
    if (local === '' && ['coach', 'desk', 'study'].some((k) => u.searchParams.has(k)))
      name = pageStudio
    for (const [key, value] of u.searchParams) {
      if (key === 'v' && value === version) continue
      if (
        name !== pageStudio ||
        !Object.hasOwn(studioParams, key) ||
        !studioParams[key].includes(value)
      )
        return
    }
  }
  e.respondWith(pageResponse(request, name, name === pageStudio && u.searchParams.has('desk')))
})
