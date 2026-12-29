'use strict'
// Generate local binary32 point dictionaries from the authenticated, full STL path.
// The release pins the entire packet. No floats are rounded or re-welded.
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto')
const M = require('../r14-mesh')
const hash = (x) => crypto.createHash('sha256').update(x).digest('hex')
function encode(rows, source) {
  const payload = []
  const items = rows.map((g) => {
    const a = new Uint32Array(g.pos.buffer, g.pos.byteOffset, g.pos.length)
    const map = new Map(),
      words = [],
      indices = []
    for (let i = 0; i < a.length; i += 3) {
      const key = a[i] + ',' + a[i + 1] + ',' + a[i + 2]
      let j = map.get(key)
      if (j === undefined) {
        j = map.size
        map.set(key, j)
        words.push(a[i], a[i + 1], a[i + 2])
      }
      indices.push(j)
    }
    assert.ok(map.size <= 65536)
    payload.push(
      Buffer.from(Uint32Array.from(words).buffer),
      Buffer.from(Uint16Array.from(indices).buffer)
    )
    if (indices.length % 2) payload.push(Buffer.alloc(2))
    return [g.id, map.size, indices.length, g.repair || null]
  })
  const header = Buffer.from(JSON.stringify({ format: 1, source, items }))
  const h = Buffer.alloc(4 + Math.ceil(header.length / 4) * 4)
  h.writeUInt32LE(header.length)
  header.copy(h, 4)
  return Buffer.concat([h, ...payload])
}
async function main() {
  assert.equal(require('node:os').endianness(), 'LE')
  const source = await M.load(null, { precompute: false })
  const repairs = M.build(source, M.repairedEdits(source)).filter(M.checked866)
  const packet = encode([...source, ...repairs], M.sourceHash)
  const id = hash(packet),
    file = path.join(__dirname, '../data/xr89.bin')
  if (process.argv[2] === '--write') {
    if (M.cacheDigest89 !== id) throw Error('Decoder pin differs. Reviewed packet digest: ' + id)
    fs.writeFileSync(file, packet, { mode: 0o600 })
  } else if (process.argv[2] === '--check') {
    assert.equal(id, M.cacheDigest89)
    assert.deepEqual(fs.readFileSync(file), packet)
  } else if (process.argv[2] !== '--digest') throw Error('Use --write or --check')
  console.log(JSON.stringify({ id, bytes: packet.length, repairs: repairs.length }))
}
if (require.main === module)
  main().catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
