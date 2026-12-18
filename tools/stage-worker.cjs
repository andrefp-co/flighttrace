'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { files, resolvePublic } = require('./public-assets.cjs')
const root = fs.realpathSync(path.join(__dirname, '..'))
// Never follow a symlink in a writable cache when clearing a previous build.
let out = root
for (const dir of ['node_modules', '.cache', 'flighttrace-assets']) {
  out = path.join(out, dir)
  const stat = fs.lstatSync(out, { throwIfNoEntry: false })
  if (stat && !stat.isDirectory()) throw Error('Unexpected path in asset build directory')
}
fs.rmSync(out, { recursive: true, force: true })
for (const name of files()) {
  const source = resolvePublic(name)
  if (!source) throw Error('Missing or unsafe asset: ' + name)
  const dest = path.join(out, name)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(source, dest, fs.constants.COPYFILE_EXCL)
}
fs.writeFileSync(
  path.join(out, '_headers'),
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Content-Security-Policy: frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Strict-Transport-Security: max-age=31536000
`
)
