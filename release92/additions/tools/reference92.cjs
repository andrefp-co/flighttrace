'use strict'
// The 90 benchmark needs only the local solver's dependency closure. Generate
// this subset from the verified unmodified 91 tree before applying 92 edits.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const crypto = require('node:crypto')
const manifest = require('./reference92.json')
const fixture = 'tests/fixtures/review92'
const digest = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

function reconstruct(input, item) {
  if (digest(input) !== (item.source91 || item.sha256)) throw Error('Expected the pinned 91 source')
  const file = item.ops
    ? Buffer.concat(
        item.ops.map((p) => {
          if (typeof p === 'string') return Buffer.from(p)
          if (
            !Array.isArray(p) ||
            p.length !== 2 ||
            !p.every(Number.isSafeInteger) ||
            p[0] < 0 ||
            p[1] > input.length ||
            p[1] <= p[0]
          )
            throw Error('Invalid reverse source range')
          return input.subarray(p[0], p[1])
        })
      )
    : input
  if (digest(file) !== item.sha256) throw Error('Reconstructed bytes differ from 90')
  return file
}

function names() {
  const keys = Object.keys(manifest)
  if (
    keys.length !== 16 ||
    keys.some(
      (name) =>
        !/^(?:[a-z0-9-]+\.js|data\/(?:article-14\.json|article-14-source\.zip|xr89\.bin))$/.test(
          name
        )
    )
  )
    throw Error('Unexpected reference manifest')
  return keys
}

function stage(root) {
  const out = path.join(root, fixture)
  if (fs.existsSync(out)) throw Error('Use a fresh unmodified 91 tree')
  const sources = names().map((name) => [
    name,
    reconstruct(fs.readFileSync(path.join(root, name)), manifest[name]),
  ])
  fs.mkdirSync(out, { recursive: true, mode: 0o700 })
  for (const [name, data] of sources) {
    if (!name.startsWith('data/'))
      fs.writeFileSync(path.join(out, name), data, { flag: 'wx', mode: 0o600 })
  }
}

async function withReference(root, work) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'flighttrace-90-'))
  try {
    fs.mkdirSync(path.join(temp, 'data'), { mode: 0o700 })
    for (const file of names()) {
      const folder = file.startsWith('data/') ? root : path.join(root, fixture)
      const bytes = fs.readFileSync(path.join(folder, file))
      if (digest(bytes) !== manifest[file].sha256) throw Error('90 reference mismatch for ' + file)
      fs.writeFileSync(path.join(temp, file), bytes, { flag: 'wx', mode: 0o600 })
    }
    return await work(temp)
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
}

if (require.main === module) {
  if (process.argv.length !== 4 || process.argv[2] !== '--stage')
    throw Error('Expected --stage and a pinned, unmodified 91 root')
  stage(path.resolve(process.argv[3]))
}
module.exports = { withReference, reconstruct }
