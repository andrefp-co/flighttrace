'use strict'
// Fresh FlightTrace extraction. Only a validated R14 edit recipe is accepted.
// Revisit all triangles, including parts which missed the plane last revision.
const M = require('../r14-mesh')
const fs = require('node:fs')

async function extract(recipe) {
  const source = await M.load()
  const design = M.parse(recipe, source)
  const parts = M.build(source, design.edits)
  const y = 350.5
  const segments = [], ids = []
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const part of parts) {
    if (part.edit?.omit) continue
    const v = part.pos, start = segments.length
    for (let i = 0; i < v.length; i += 9) {
      const hit = []
      for (let k = 0; k < 9; k += 3) {
        const a = i + k, b = i + (k + 3) % 9
        if ((v[a+1] > y) === (v[b+1] > y)) continue
        const t = (y - v[a+1]) / (v[b+1] - v[a+1])
        const x = v[a] + t * (v[b] - v[a])
        const z = v[a+2] + t * (v[b+2] - v[a+2])
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        z0 = Math.min(z0, z)
        z1 = Math.max(z1, z)
        hit.push([x,z])
      }
      if (hit.length === 2) segments.push(hit)
      if (segments.length > 1897) throw Error('XR section gained intersections.')
    }
    if (segments.length > start) ids.push(part.id)
  }
  const chordMm = x1 - x0, midZmm = (z0 + z1) / 2
  if (!(chordMm > 0) || segments.length !== 1897) throw Error('XR section lost intersections.')
  return {
    checkedRepairs: parts.filter(M.checked866).length,
    section: {
      source: M.sourceHash, sectionYmm: y, parts: parts.length, ids, x0, chordMm, midZmm,
      segments: segments.map(s => s.map(([x,z]) => [(x - x0) / chordMm, (z - midZmm) / chordMm]))
    }
  }
}

if (require.main === module) {
  extract(fs.readFileSync(0, 'utf8')).then(x => console.log(JSON.stringify(x))).catch(e => {
    console.error(e.message)
    process.exitCode = 1
  })
}
module.exports = { extract }
