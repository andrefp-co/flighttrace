'use strict'
// Same feature order and float32 split tests as onset.py. Trees use preorder.
function reviewHUD(text, trees) {
  const lines = text.trim().split(/\r?\n/)
  if (lines.shift().trim() !== 'time_s,airspeed_mps,groundspeed_mps,throttle,climb_mps')
    throw Error('Use the five column names in the order shown.')
  const trace = [[], [], [], [], []]
  let prev, zero
  for (const line of lines) {
    const row = line.split(',').map((s) => (s.trim() ? Number(s) : NaN))
    if (row.length !== 5 || !row.every(Number.isFinite) || row[3] < 0 || row[3] > 1)
      throw Error('Expected five numbers per row with throttle between 0 and 1.')
    zero ??= row[0]
    if (prev != null && (row[0] <= prev || row[0] - prev > 0.7))
      throw Error('Use increasing times with gaps of at most 0.7 s.')
    prev = row[0]
    row[0] -= zero
    row.forEach((x, j) => trace[j].push(x))
  }
  const t = trace[0],
    end = t.at(-1)
  if (!(end >= 15 && end <= 3600)) throw Error('Choose 15 to 3600 seconds of data.')
  function sample(q) {
    let lo = 0,
      hi = t.length - 1
    while (hi - lo > 1) {
      const mid = (hi + lo) >> 1
      if (t[mid] < q) lo = mid
      else hi = mid
    }
    return trace.slice(1).map((a) => a[lo] + ((a[hi] - a[lo]) / (t[hi] - t[lo])) * (q - t[lo]))
  }
  const scores = []
  for (let time = 4; time < end - 4; time += 0.25) {
    const raw = [-4, -2, -1, 0, 1, 2, 4].flatMap((dt) => sample(time + dt))
    const x = raw.concat(raw.slice(4).map((v, i) => v - raw[i])).map(Math.fround)
    let sum = 0
    for (const tree of trees) {
      let i = 0
      while (tree[i].length === 3) {
        const [feature, cut, right] = tree[i]
        i = x[feature] <= cut ? i + 1 : right
      }
      sum += tree[i][0]
    }
    scores.push({ time, score: sum / trees.length })
  }
  const learned = []
  for (const p of scores.slice().sort((a, b) => b.score - a.score)) {
    if (learned.every((t) => Math.abs(t - p.time) >= 2)) learned.push(p.time)
    if (learned.length === 3) break
  }
  return { trace, end, learned, scores, onset: null }
}
if (typeof module !== 'undefined') module.exports = reviewHUD
