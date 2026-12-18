// Stage only browser assets. Never publish the repository root, dotfiles, backend or test fixtures.
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const out = path.join(root, 'node_modules', '.cache', 'flighttrace-assets')
const publicDirs = new Set(['brand', 'deck', 'vendor', 'data', 'docs'])
const publicFiles = new Set(['LICENSE', 'PX4-LICENSE.md', 'teton-project.json', 'example.csv'])
const topLevel = /\.(?:js|html|css|webmanifest|svg|jpg|webp|png)$/
const nested =
  /\.(?:js|mjs|css|svg|jpg|webp|png|csv|gz|woff2|ttf|txt|md|pdf|json|xml|FCStd|kicad_pcb|zip|wasm)$/

function stage(dir = '') {
  fs.mkdirSync(path.join(out, dir), { recursive: true })
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const name = entry.name
    if (name.startsWith('.') || entry.isSymbolicLink()) continue
    const rel = path.join(dir, name)
    if (entry.isDirectory()) {
      if (dir || publicDirs.has(name)) stage(rel)
      continue
    }
    if (
      !entry.isFile() ||
      !(dir ? nested.test(name) : topLevel.test(name) || publicFiles.has(name))
    )
      continue
    fs.copyFileSync(path.join(root, rel), path.join(out, rel))
  }
}
fs.rmSync(out, { recursive: true, force: true })
stage()
fs.writeFileSync(
  path.join(out, '_headers'),
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Content-Security-Policy: frame-ancestors 'self'; base-uri 'self'; object-src 'none'
`
)
