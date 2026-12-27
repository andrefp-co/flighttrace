'use strict'
// Generate a private, version-bound seed using the unmodified numerical kernels.
// Run with --write to update the embedded payload, or --check to verify it.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')
const M = require('../r14-mesh')
const P = require('../r14-properties')
const root = path.resolve(__dirname, '..')
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex')
const filename = path.join(root, 'r14-properties.js')
const original = fs.readFileSync(filename, 'utf8')
const normalized = original.replace(/^(  const seed(?:Hash|Data)88 = )'.*'$/gm, "$1''")
function record(g, model) {
  const p = g.part
  const confirmed = M.checked866(g)
  const held = model.held
  const elevon = p.group === 'elevons' && p.material === 'LWPLA'
  const fin = p.group === 'fins' && p.material === 'LWPLA'
  const wing = elevon || (['airframe', 'hatches', 'edf'].includes(p.group) && p.material === 'LWPLA')
  const slice = wing || fin ? P.strips(g, fin ? 2 : 1) : null
  // Derive the input sheet flag from the original registration rules, not
  // from any later fallback to surface moments during integration.
  const marked = !p.watertight || !p.consistentWinding ||
    !!(p.badEdges || p.openEdges || p.windingFaults || p.triangleContacts || p.degenerateTriangles)
  const flag = (marked && !confirmed) || !!g.degenerate
  const data = { ...P.integrate(g, flag), elevon, fin, wing, slice, held:flag, confirmed }
  assert.equal(held, flag || data.sheet)
  const key = [confirmed,flag,false,p.group,p.material,0,...g.minMm,...g.maxMm]
  return { key, sha256: sha(g.pos), data }
}
async function main() {
  const source = await M.load(undefined,{ precompute:false })
  // The authenticated loader has already checked the register and the ZIP.
  // Read each original STL once and store a sequential local I/O accelerator.
  const archive = fs.readFileSync(path.join(root,'data/article-14-source.zip'))
  assert.equal(sha(archive),M.sourceHash)
  const originals = new Map()
  let p=0
  while (archive.readUInt32LE(p)===0x04034b50) {
    const length=archive.readUInt32LE(p+18)
    const n=archive.readUInt16LE(p+26), extra=archive.readUInt16LE(p+28)
    const key=archive.toString('utf8',p+30,p+30+n)
    const start=p+30+n+extra
    originals.set(key,archive.subarray(start,start+length))
    p=start+length
  }
  const localCopy = Buffer.concat(source.map(({part})=>{
    const stl=require('node:zlib').inflateRawSync(originals.get(part.sourceName))
    assert.equal(sha(stl),part.sha256)
    return stl
  }))
  const storage=path.join(root,'data/xr88.bin')
  if(process.argv[2]==='--write') fs.writeFileSync(storage,localCopy,{mode:0o600})
  else assert.ok(localCopy.equals(fs.readFileSync(storage)),'Local mesh copy differs')
  const repaired = M.build(source, M.repairedEdits(source))
  assert.equal(source.length,96)
  assert.equal(repaired.filter(M.checked866).length,9)
  const items = {}
  for (const parts of [source,repaired]) {
    const model = P.computeFresh(parts)
    for (const [i,g] of parts.entries()) {
      if (parts === repaired && !M.checked866(g)) continue
      items[g.id + (M.checked866(g) ? '+' : '')] = record(g,model.parts[i])
    }
  }
  const version = sha(normalized + fs.readFileSync(path.join(root,'r14-mesh.js'),'utf8'))
  const payload = JSON.stringify({format:1,source:M.sourceHash,version,items}, (_, v) => {
    if (ArrayBuffer.isView(v)) return Array.from(v)
    if (v === Infinity) return '#inf'
    if (v === -Infinity) return '#-inf'
    if (Object.is(v,-0)) return '#-0'
    if (typeof v === 'number') assert.ok(Number.isFinite(v))
    return v
  })
  assert.ok(!/[\\']/.test(payload))
  const updated = normalized.replace("const seedHash88 = ''", "const seedHash88 = '" + sha(payload) + "'")
    .replace("const seedData88 = ''", "const seedData88 = '" + payload + "'")
  if (process.argv[2] === '--write') fs.writeFileSync(filename,updated)
  else assert.ok(original === updated, 'Stale seed. Run node tools/build-cold88.cjs --write')
  console.log(JSON.stringify({entries:Object.keys(items).length,version,bytes:Buffer.byteLength(payload),sha256:sha(payload)}))
}
main().catch(e=>{console.error(e);process.exitCode=1})
