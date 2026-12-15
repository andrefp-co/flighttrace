const fs = require('node:fs')
const assert = require('node:assert/strict')
const stamps = new Set()
for (const page of ['index.html', 'analyzer.html', 'research.html']) {
  const src = fs.readFileSync(page, 'utf8')
  const ids = Array.from(src.matchAll(/\bid="([^"]+)"/g), (m) => m[1])
  assert.equal(new Set(ids).size, ids.length, 'Duplicate ID in ' + page)
  for (const [, file, stamp] of src.matchAll(
    /(?:src|href)="([^":?]+\.(?:css|js|svg|jpg|webp|png))(\?v=\d+)?"/g
  )) {
    assert(fs.existsSync(file), file)
    assert(stamp, 'Missing cache stamp for ' + file)
    stamps.add(stamp)
  }
}
for (const file of ['reader.js', 'app.js', 'designer.js', 'scenery.js']) {
  const source = fs.readFileSync(file, 'utf8')
  for (const [, stamp] of source.matchAll(/(\?v=\d+)/g)) stamps.add(stamp)
}
assert.equal(stamps.size, 1)
assert(!fs.readFileSync('index.html', 'utf8').includes('data/tetons.js'))
console.log('Asset paths, cache stamps and IDs passed')
