'use strict'
// Jobs receive a snapshot, never a live document. Return packed buffers to the caller.
function geometry({ faces, board }) {
  const groups = new Map()
  function put(id, name, finish, v, n) {
    const key = id + '|' + finish
    if (!groups.has(key)) groups.set(key, { id, name, finish, p: [], n: [] })
    const g = groups.get(key)
    for (let i = 0; i < 3; i++) {
      g.p.push(...v[i])
      if (n) g.n.push(...n[i])
    }
  }
  if (board) {
    const { points, index, componentEnds, componentStart, parts } = board
    let part = 0
    for (let i = 0; i < index.length; i += 3) {
      while (part < parts.length && i / 3 >= componentEnds[part]) part++
      const owner = i / 3 < componentStart ? -1 : part < parts.length ? part : -2
      put(
        owner,
        owner < 0 ? (owner === -1 ? 'Substrate' : 'Surface copper') : parts[part],
        owner === -1 ? 'mask' : owner === -2 ? 'gold' : 'package',
        index.slice(i, i + 3).map((a) => points.slice(a * 3, a * 3 + 3))
      )
    }
  } else
    for (const f of faces) {
      const finish =
        f.color < 0 || f.part === 1
          ? 'glass'
          : f.part === 5
            ? 'graphite'
            : f.color < 110
              ? 'steel'
              : 'alloy'
      put(f.id, f.label, finish, f.v, f.n)
      if (f.v[2] !== f.v[3])
        put(f.id, f.label, finish, [f.v[0], f.v[2], f.v[3]], [f.n[0], f.n[2], f.n[3]])
    }
  if (!groups.size) throw Error('No visible solids. Show a component first.')
  return Array.from(groups.values(), (g) => ({
    ...g,
    p: Float32Array.from(g.p),
    n: Float32Array.from(g.n),
  }))
}
function spectrum({ time, values }) {
  if (time.length < 2 || time.length !== values.length || !values.every(Number.isFinite))
    throw Error('Record at least two numeric samples.')
  const dt = (time.at(-1) - time[0]) / (time.length - 1)
  if (!(dt > 0) || time.some((t, i) => !Number.isFinite(t) || (i && t <= time[i - 1])))
    throw Error('Time must increase.')
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const rms = Math.sqrt(values.reduce((s, y) => s + y * y, 0) / values.length)
  const n = 2 ** Math.floor(Math.log2(values.length))
  const result = { mean, rms, min: Math.min(...values), max: Math.max(...values), dt, n }
  if (n < 16 || time.some((t, i) => i && Math.abs(t - time[i - 1] - dt) > 0.01 * dt)) return result
  const x = values.slice(-n),
    y = new Float64Array(n),
    avg = x.reduce((a, b) => a + b, 0) / n
  for (let i = 0; i < n; i++) x[i] = (x[i] - avg) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    while (j & bit) {
      j ^= bit
      bit >>= 1
    }
    j ^= bit
    if (i < j) [x[i], x[j]] = [x[j], x[i]]
  }
  for (let len = 2; len <= n; len *= 2)
    for (let j = 0; j < n; j += len)
      for (let k = 0; k < len / 2; k++) {
        const a = (-2 * Math.PI * k) / len,
          i = j + k,
          r = i + len / 2,
          c = Math.cos(a),
          s = Math.sin(a),
          u = x[r] * c - y[r] * s,
          v = x[r] * s + y[r] * c
        x[r] = x[i] - u
        y[r] = y[i] - v
        x[i] += u
        y[i] += v
      }
  result.bins = x
    .slice(0, n / 2 + 1)
    .map((v, i) => (Math.hypot(v, y[i]) * (i === 0 || i === n / 2 ? 2 : 4)) / n)
  return result
}
const jobs = { geometry, spectrum }
if (typeof module !== 'undefined') module.exports = jobs
else
  self.onmessage = ({ data: { kind, input } }) => {
    try {
      const result = jobs[kind](input)
      self.postMessage(
        { result },
        kind === 'geometry' ? result.flatMap((g) => [g.p.buffer, g.n.buffer]) : []
      )
    } catch (e) {
      self.postMessage({ error: e.message })
    }
  }
