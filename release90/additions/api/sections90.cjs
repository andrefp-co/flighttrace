'use strict'
// Half-open 32-plane survey. One contiguous range per triangle. A single
// range also represents misses (start === end). Every bound is checked.
const side = [
  15.5, 50.5, 90.5, 130.5, 180.5, 220.5, 260.5, 300.5, 350.5, 390.5, 430.5, 480.5, 530.5, 580.5,
  630.5, 680.5,
]
const standard = () =>
  Float32Array.from([
    ...side
      .slice()
      .reverse()
      .map((y) => -y),
    ...side,
  ])
function need(ok, reason) {
  if (!ok) throw Error('Section survey · ' + reason)
}
function validate(stations) {
  need(stations instanceof Float32Array && stations.length === 32, '32 binary32 stations required')
  for (let i = 0; i < 32; i++)
    need(
      Number.isFinite(stations[i]) && (!i || stations[i - 1] < stations[i]),
      'use strictly increasing finite stations'
    )
}
function capture(parts) {
  need(Array.isArray(parts) && parts.length > 0 && parts.length <= 256, 'invalid assembly')
  const ids = new Set(),
    blocks = []
  let triangles = 0
  for (const p of parts) {
    need(typeof p?.id === 'string' && p.id && !ids.has(p.id), 'duplicate or invalid part')
    ids.add(p.id)
    need([undefined, false, true].includes(p.edit?.omit), 'invalid suppression')
    if (p.edit?.omit) continue
    const v = p.pos
    need(
      v instanceof Float32Array && v.buffer instanceof ArrayBuffer && v.length && !(v.length % 9),
      'requires binary32 triangles'
    )
    triangles += v.length / 9
    need(triangles <= 1000000, 'exceeds triangle limit')
    const xyz = v.slice()
    for (let j = 0; j < xyz.length; j++) need(Number.isFinite(xyz[j]), 'invalid coordinate')
    blocks.push({ id: p.id, xyz })
  }
  need(triangles, 'empty assembly')
  const y = new Float32Array(3 * triangles)
  let k = 0
  for (const { xyz: v } of blocks) for (let i = 1; i < v.length; i += 3) y[k++] = v[i]
  return { parts: parts.length, blocks, triangles, y }
}
function lower(stations, x) {
  let a = 0,
    b = 32
  while (a < b) {
    const m = (a + b) >>> 1
    if (stations[m] >= x) b = m
    else a = m + 1
  }
  return a
}
function cpu(y, stations) {
  validate(stations)
  need(
    y instanceof Float32Array && y.length % 3 === 0 && y.length <= 3000000,
    'invalid span coordinates'
  )
  const packed = new Uint16Array(y.length / 3)
  for (let i = 0, k = 0; i < y.length; i += 3, k++) {
    const a = y[i],
      b = y[i + 1],
      c = y[i + 2]
    packed[k] = lower(stations, Math.min(a, b, c)) | (lower(stations, Math.max(a, b, c)) << 8)
  }
  return packed
}
// Verify both insertion positions against y coordinates from the immutable
// private snapshot, independently of the buffer sent to the GPU.
function bound(s, v, n) {
  return n <= 32 && (!n || s[n - 1] < v) && (n === 32 || s[n] >= v)
}
function checked(snapshot, stations, packed) {
  validate(stations)
  need(
    packed instanceof Uint16Array && packed.length === snapshot.triangles,
    'invalid interval count'
  )
  const cuts = Array.from(stations, (y) => ({
    y,
    x0: Infinity,
    x1: -Infinity,
    z0: Infinity,
    z1: -Infinity,
    raw: [],
    ids: [],
  }))
  let k = 0,
    hits = 0
  for (const { id, xyz: v } of snapshot.blocks) {
    for (let i = 0; i < v.length; i += 9) {
      const a = v[i + 1],
        b = v[i + 4],
        c = v[i + 7],
        range = packed[k++]
      const start = range & 255,
        end = range >>> 8
      need(
        start <= end &&
          bound(stations, Math.min(a, b, c), start) &&
          bound(stations, Math.max(a, b, c), end),
        'interval failed verification'
      )
      for (let t = start; t < end; t++) {
        need(++hits <= 500000, 'exceeds segment limit')
        const cut = cuts[t],
          s = cut.y
        if (cut.ids.at(-1) !== id) cut.ids.push(id)
        let edges = 0
        // Binary64 interpolation in the original edge order, never fast math.
        for (let k = 0; k < 9; k += 3) {
          const m = i + k,
            n = k === 6 ? i : m + 3
          if (v[m + 1] > s === v[n + 1] > s) continue
          const f = (s - v[m + 1]) / (v[n + 1] - v[m + 1])
          const x = v[m] + (v[n] - v[m]) * f,
            z = v[m + 2] + (v[n + 2] - v[m + 2]) * f
          need(Number.isFinite(x) && Number.isFinite(z), 'invalid intersection')
          cut.raw.push(x, z)
          cut.x0 = Math.min(cut.x0, x)
          cut.x1 = Math.max(cut.x1, x)
          cut.z0 = Math.min(cut.z0, z)
          cut.z1 = Math.max(cut.z1, z)
          edges++
        }
        need(edges === 2, 'invalid edge count')
      }
    }
  }
  const result = cuts.map(({ y, x0, x1, z0, z1, raw, ids }) => {
    const chordMm = x1 - x0,
      midZmm = (z1 + z0) / 2
    need(
      Number.isFinite(chordMm) && chordMm > 0 && Number.isFinite(midZmm),
      'no usable section at ' + y + ' mm'
    )
    for (let j = 0; j < raw.length; j += 2) {
      raw[j] = (raw[j] - x0) / chordMm
      raw[j + 1] = (raw[j + 1] - midZmm) / chordMm
      need(Number.isFinite(raw[j]) && Number.isFinite(raw[j + 1]), 'invalid normalized section')
    }
    return {
      yMm: y,
      x0,
      chordMm,
      midZmm,
      segments: raw.length / 4,
      ids,
      values: Float64Array.from(raw),
    }
  })
  return { results: result, segments: hits, coordinates: hits * 4 }
}
function compare(result, reference) {
  const assert = require('node:assert/strict')
  assert.equal(result.results.length, reference.length)
  for (const [i, cut] of result.results.entries()) {
    const section = reference[i]
    assert.equal(cut.yMm, section.sectionYmm)
    assert.equal(cut.chordMm, section.chordMm)
    assert.equal(cut.x0, section.x0)
    assert.equal(cut.midZmm, section.midZmm)
    assert.deepEqual(cut.ids, section.ids)
    assert.equal(cut.segments, section.segments.length)
    let k = 0
    for (const pair of section.segments)
      for (const point of pair) for (const n of point) assert.equal(cut.values[k++], n)
    assert.equal(k, cut.values.length)
  }
  return result.coordinates
}
module.exports = { standard, validate, capture, cpu, checked, compare }
