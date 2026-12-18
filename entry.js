// The GitHub directory is the public entry. Keep explicit Studio and tool links intact.
if (
  location.hostname === 'andrefp-co.github.io' &&
  location.pathname === '/flighttrace/' &&
  !location.hash &&
  !['desk', 'coach', 'study', 'studio'].some((k) => new URL(location.href).searchParams.has(k))
) {
  location.replace('hub.html' + location.search)
}
