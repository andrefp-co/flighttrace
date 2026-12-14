'use strict'
const vm = require('node:vm')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const Flight = require('../engine')
const Review = require('../analysis')

async function checkWorker(paths) {
  // Exercise the actual worker handler, including detached buffers, in Node.
  const load = (path) => fs.readFileSync(path, 'utf8')
  let result
  const context = vm.createContext({
    TextDecoder,
    onmessage: null,
    importScripts(path) {
      vm.runInContext(load(path.split('?')[0]), context)
    },
    postMessage(message, transfer) {
      result = structuredClone(message, { transfer })
    },
  })
  vm.runInContext(load('reader.js'), context)
  for (const path of paths) {
    const binary = /\.(ulg|ulog|bin)$/i.test(path)
    const file = new Blob([fs.readFileSync(path)])
    result = undefined
    await context.onmessage({ data: { binary, file } })
    const direct = binary ? Flight.binary(await file.arrayBuffer()) : Flight.csv(await file.text())
    assert.deepEqual(result, direct)
    console.log('Worker harness matched', path)
  }
  await context.onmessage({ data: { binary: true, file: new Blob(['invalid']) } })
  assert.match(result.error, /Invalid PX4/)
}

function checkRowLimit() {
  const rows = Array.from({ length: 500000 }, (_, i) => [i, i, -i].join(','))
  const csv = 'time_ms,x,y\n' + rows.join('\n')
  const big = Flight.csv(csv)
  assert.equal(big.duration, 499.999)
  assert.equal(Review.measure(big.signals['CSV · x'], 0, big.duration).mean, 249999.5)
  assert.throws(() => Flight.csv(csv + '\n500000,1,2'), /500,000/)
  console.log('CSV row limit passed')
}

function checkWindows() {
  const series = {
    t: Array.from({ length: 1000 }, (_, i) => Math.floor(i / 3)),
    v: Array.from({ length: 1000 }, (_, i) => i % 71),
    gap: 5,
  }
  for (let i = 0; i < 1000; i++) {
    const start = i % 334,
      end = start + ((i * 57) % 200)
    const values = series.v.filter((_, j) => series.t[j] >= start && series.t[j] <= end)
    const stats = Review.measure(series, start, end)
    assert.equal(stats.count, values.length)
    assert.equal(stats.max, Math.max(...values))
    assert.equal(stats.min, Math.min(...values))
    assert.equal(stats.mean, values.reduce((x, y) => x + y, 0) / values.length)
  }
  console.log('1,000 interval comparisons passed')
}

async function main() {
  await checkWorker(['example.csv', ...process.argv.slice(2)])
  checkRowLimit()
  checkWindows()
}
main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
