// Only the desktop workbench needs shared memory. Leave the studio and its resources alone.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (
    !u.searchParams.has('desk') ||
    e.request.mode !== 'navigate' ||
    u.origin !== self.location.origin ||
    !u.pathname.startsWith(new URL(self.registration.scope).pathname)
  )
    return
  e.respondWith(
    fetch(e.request).then((res) => {
      if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) return res
      const headers = new Headers(res.headers)
      headers.set('Cross-Origin-Opener-Policy', 'same-origin')
      headers.set('Cross-Origin-Embedder-Policy', 'credentialless')
      return new Response(res.body, { headers, status: res.status })
    })
  )
})
