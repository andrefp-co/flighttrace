'use strict'
// Build only in the reviewed public staging directory. The browser never
// discovers cache targets by crawling a rendered or authenticated page.
const fs = require('node:fs')
const path = require('node:path')
const { isPublic } = require('./public-assets.cjs')

module.exports = function offlineAssets(dir, extraAssets = []) {
  const files = new Set()
  const origin = 'https://build.invalid'
  const read = (file) => fs.readFileSync(path.join(dir, file), 'utf8')
  function include(href, relativeTo = origin) {
    if (href.startsWith('data:') || href.startsWith('#')) return
    const url = new URL(href, relativeTo)
    const name = url.pathname.slice(1)
    if (
      url.origin !== origin ||
      url.username ||
      url.password ||
      url.hash ||
      (url.search && !/^\?v=\d+$/.test(url.search)) ||
      (!isPublic(name) && !/^static\/v\d+\/[\w.-]+\.(js|css)$/.test(name)) ||
      !/\.(js|css|svg|woff2?|ttf|webmanifest|png|webp|jpg)$/.test(name) ||
      !fs.lstatSync(path.join(dir, name)).isFile()
    )
      throw Error('Invalid offline asset: ' + href)
    const key = name + url.search
    if (files.has(key)) return
    files.add(key)
    if (name.endsWith('.css'))
      for (const [, ref] of read(name).matchAll(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/gi))
        include(ref, url)
  }
  for (const page of [
    'hub',
    'studio',
    'learn',
    'validate',
    'research',
    'analyzer',
    'diagnosis',
    'telemetry',
  ]) {
    for (const [, ref] of read(page + '.html').matchAll(
      /<(?:script|link|img)\b[^>]*?\b(?:src|href)="([^"]+)"/gi
    )) {
      // Canonical metadata links are not shell dependencies.
      if (!ref.startsWith('https://swort.org/') && !ref.endsWith('sitemap.xml')) include(ref)
    }
  }
  for (const extra of extraAssets) include(extra)
  const worker = 'desktop-worker.js'
  fs.writeFileSync(
    path.join(dir, worker),
    'self.FLIGHTTRACE_OFFLINE=' + JSON.stringify([...files].sort()) + '\n' + read(worker)
  )
}
