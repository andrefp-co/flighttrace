'use strict'
const fs = require('node:fs')
const Forest = require('../forest')
const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const faults = data.filter((d) => d.onset != null)
const hit = (times, t) => times.some((p) => Math.abs(p - t) <= 2)
// Negative control for endpoint placement. No telemetry, no same-parent labels.
function prior(d) {
  let offsets = faults.filter((f) => f.group !== d.group).map((f) => f.end - f.onset)
  const times = []
  for (let j = 0; j < 3; j++) {
    let best = 0,
      count = 0
    for (let t = 0; t <= d.end; t += 0.25) {
      const c = offsets.filter((o) => Math.abs(o - t) <= 2).length
      if (c > count) {
        count = c
        best = t
      }
    }
    if (!count) break
    times.push(d.end - best)
    offsets = offsets.filter((o) => Math.abs(o - best) > 2)
  }
  return times
}
const methods = ['picks', 'changes', 'fusion', 'prior']
const records = data.map((d) => {
  const r = Forest.rank(d.signals, Object.keys(d.signals), 0, d.end)
  return {
    id: d.id,
    group: d.group,
    onset: d.onset,
    end: d.end,
    frames: r.accepted,
    ...Object.fromEntries(
      methods.map((m) => [m, m === 'prior' ? prior(d) : r[m].slice(0, 3).map((p) => p.time)])
    ),
  }
})
const labeled = records.filter((d) => d.onset != null)
const groups = [...new Set(labeled.map((d) => d.group))]
const tally = (list, m, offset = 0) => list.filter((d) => hit(d[m], d.onset - offset)).length
const totals = Object.fromEntries(
  methods.map((m) => [
    m,
    {
      hits: tally(labeled, m),
      placebo: tally(labeled, m, 30),
      controls: records.filter((d) => d.onset == null && d[m].length).length,
    },
  ])
)
let seed = 7319
function sample() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return groups[Math.floor((seed / 4294967296) * groups.length)]
}
const draws = Array.from({ length: 2000 }, () =>
  groups.flatMap(() => {
    const g = sample()
    return labeled.filter((d) => d.group === g)
  })
)
for (const m of methods) {
  const diff = draws.map((a) => (tally(a, m) - tally(a, 'picks')) / a.length).sort((a, b) => a - b)
  totals[m].delta95 = [diff[49], diff[1949]]
}
console.log(JSON.stringify({ groups: groups.length, totals, records }, null, 2))
