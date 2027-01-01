const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { Script } = require('node:vm')
const location114 = join(__dirname, '..', 'release114')
const read = (file) => readFileSync(join(location114, file))
const manifest = JSON.parse(read('release.json'))
test('Studio 114 release recipe covers each changed asset exactly once', () => {
  const generated = [
    'survey-xr113.json',
    'FlightTrace-Reference-77.zip',
    'xr/r23/twin115.js',
    'FlightTrace-Mason-DBF.html',
    'xr/r23/c113/paired114.csv',
  ]
  assert.deepEqual(
    [...Object.keys(manifest.copy), ...Object.keys(manifest.edits), ...generated].sort(),
    Object.keys(manifest.hashes).sort()
  )
  for (const { patch } of Object.values(manifest.edits)) {
    const edits = JSON.parse(read('patches/' + patch))
    assert.ok(
      edits.every(
        (e) =>
          typeof e === 'string' ||
          (Array.isArray(e) && e.length === 2 && e.every((v) => Number.isSafeInteger(v) && v >= 0))
      )
    )
  }
})
test('Studio 114 additions parse and match the tested hashes', () => {
  for (const [file, src] of Object.entries(manifest.copy)) {
    const bytes = read(src)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.hashes[file], src)
    if (file.endsWith('.js')) new Script(bytes.toString(), { filename: file })
  }
})
test('The Mason workshop includes both native pack exports, local case and report controls', () => {
  const html = read('additions/mason.html').toString()
  for (const id of ['Arec', 'Brec', 'save', 'file', 'csv'])
    assert.ok(html.includes('id="' + id + '"'), id)
  assert.match(html, /FlightTrace-Mason-DBF\.html/)
})
