// The only inline boot code in the opaque document. Its exact bytes are CSP-pinned.
'use strict'
addEventListener('message', async function init(event) {
  if (event.source !== parent || !event.ports[0] || self === parent) return
  removeEventListener('message', init)
  const { assets, fonts, modules, search } = event.data
  const port = event.ports[0]
  const pending = new Map()
  let seq = 0
  port.onmessage = ({ data }) => {
    const cb = pending.get(data.id)
    if (cb) {
      pending.delete(data.id)
      if (data.error) cb.reject(Error(data.error))
      else cb.resolve(data.value)
    }
  }
  const request = (type, value) =>
    new Promise((resolve, reject) => {
      const id = ++seq
      pending.set(id, { resolve, reject })
      port.postMessage({ id, type, value })
    })
  const say = (message) => (document.getElementById('message').textContent = message)
  window.deckBridge = Object.freeze({ request, assets, search })
  const script = (properties) =>
    new Promise((resolve, reject) => {
      const s = Object.assign(document.createElement('script'), properties)
      s.onload = resolve
      s.onerror = () => reject(Error('Flight engine unavailable. Check network access and reload.'))
      document.head.append(s)
    })
  const code = (source) => URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  try {
    for (const [name, url] of Object.entries(fonts)) {
      document.fonts.add(new FontFace(name, 'url(' + url + ')'))
    }
    for (const link of document.querySelectorAll('a'))
      link.onclick = (e) => {
        e.preventDefault()
        request(link.getAttribute('href') === 'hub.html' ? 'hub' : 'handbook').catch((e) =>
          say(e.message)
        )
      }
    const urls = {}
    for (const [name, source] of Object.entries(modules)) {
      urls[name] = code(
        source.replace(/from '\.\/(\w+)\.mjs[^']*'/g, (_, dep) => {
          if (!Object.hasOwn(urls, dep)) throw Error('Unknown renderer dependency')
          return "from '" + urls[dep] + "'"
        })
      )
    }
    await Promise.all([
      script({ src: urls.envelope }),
      script({
        src: 'https://cdn.jsdelivr.net/npm/cesium@1.131.0/Build/Cesium/Cesium.js',
        crossOrigin: 'anonymous',
        integrity: 'sha384-W0LzTQiWiURlw8LASwpRL4/0B+MXygEt8/AY25JrJMhqldeMm3EhD6XY+1K0LglH',
      }),
    ])
    await import(urls.app)
  } catch (err) {
    say(err.message)
  }
})
