// Only public, application-owned files may enter the offline cache. Never
// store browser responses, authenticated requests or arbitrary URLs.
const scope = new URL(self.registration.scope)
const version = new URL(self.location.href).searchParams.get('v') || '61'
const prefix = 'swort-public:' + encodeURIComponent(scope.pathname) + ':'
const cacheName = prefix + version
const pages = ['hub.html', 'learn.html', 'validate.html']
const assets = [
  'studio.webmanifest',
  'hub.css',
  'identity.js',
  'airframe.js',
  'assembly.js',
  'fleet.js',
  'exhibit.js',
  'portal.css',
  'review-board.css',
  'review-board.js',
  'review-evidence.js',
  'passkeys.js',
  'quote.css',
  'quote.js',
  'explore.css',
  'explore.js',
  'suite-detail.css',
  'suite-detail.js',
  'ecad.js',
  'hardware.js',
  'distribution.js',
  'board-data.js',
  'vendor/clipper.js',
  'data/layout-parts.js',
  'data/package-meshes.js',
  'layout.js',
  'circuit.js',
  'review.js',
  'move-search.js',

  'hub.js',
  'revisions.js',
  'process-lab.js',
  'engineering-guide.js',
  'compute.js',
  'components.js',
  'dynamics.js',
  'profiles.js',
  'vendor/earcut.js',
  'learn.css',
  'learn.js',
  'validation-lab.css',
  'validation-lab.js',
  'engine.js',
  'data/fixture.js',
  'brand/favicon-32x32.png',
  'brand/emblem.webp',
  'brand/wordmark-light-72h.png',
  'brand/deck.jpg',
  'brand/plex-sans.woff2',
  'brand/plex-mono.woff2',
]
const files = new Set(
  [
    ...pages,
    'brand/studio.svg',
    'teton-project.json',
    ...assets.map((path) => path + '?v=' + encodeURIComponent(version)),
  ].map((path) => new URL(path, scope).href)
)

// Workers Assets may use extensionless HTML routes. Only these three known
// aliases are accepted, with no query parameters and no arbitrary redirects.
const aliases = new Map()
for (const page of pages) {
  const url = new URL(page, scope).href
  const pretty = url.slice(0, -5)
  aliases.set(url, pretty)
  aliases.set(pretty, url)
}

// Only the hosted apex serves the Hub at /. The GitHub Pages root serves Studio.
if (scope.href === 'https://swort.org/') aliases.set(scope.href, new URL('hub.html', scope).href)

async function prepare() {
  const cache = await caches.open(cacheName)
  // addAll is atomic. A failed update cannot leave a mixture of releases.
  const probe = await fetch(new URL(pages[0], scope).href, {
    method: 'HEAD',
    mode: 'same-origin',
    credentials: 'omit',
    redirect: 'manual',
  })
  const cleanRoutes = probe.type === 'opaqueredirect'
  const requests = [...files].map(
    (url) =>
      new Request(cleanRoutes && aliases.has(url) ? aliases.get(url) : url, {
        mode: 'same-origin',
        credentials: 'omit',
        redirect: 'error',
        cache: 'reload',
      })
  )
  await cache.addAll(requests)
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    Promise.all([
      self.skipWaiting(),
      prepare().catch(() =>
        console.warn('Public offline files unavailable. Online use remains available.')
      ),
    ])
  )
})
self.addEventListener('activate', (e) => {
  e.waitUntil(Promise.all([self.clients.claim(), clean()]))
})
async function clean() {
  try {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key)
    }
  } catch {
    // Private sessions can deny cache storage. Workbench isolation still works.
  }
}

async function onlineFirst(request) {
  try {
    return await fetch(request)
  } catch (error) {
    const cache = await caches.open(cacheName)
    const alias = aliases.get(request.url)
    const copy = (await cache.match(request.url)) || (alias && (await cache.match(alias)))
    if (copy) return copy
    throw error
  }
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

  if (files.has(u.href) || aliases.has(u.href)) {
    e.respondWith(onlineFirst(request))
    return
  }
  // Keep shared memory isolation confined to the desktop workbench. API
  // endpoints must bypass this handler even when they have a desk parameter.
  const local = u.pathname.slice(scope.pathname.length)
  if (
    request.mode !== 'navigate' ||
    !u.searchParams.has('desk') ||
    (local !== '' && local !== 'index.html')
  )
    return
  e.respondWith(
    fetch(request).then((res) => {
      if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) return res
      const headers = new Headers(res.headers)
      headers.set('Cross-Origin-Opener-Policy', 'same-origin')
      headers.set('Cross-Origin-Embedder-Policy', 'credentialless')
      return new Response(res.body, { headers, status: res.status })
    })
  )
})
