// Generate the editable reference layout. Two signal layers, through vias and
// inner supply zones. Validate the resulting artwork separately in KiCad.
const L = require('../layout'),
  fs = require('node:fs')
const b = L.demo(),
  pads = L.pads(b),
  grid = 10,
  N = 401,
  T = N * N
const id = (x, y) => Math.round(x * grid) + N * Math.round(y * grid)
const xy = (i) => [(i % N) / grid, Math.floor((i % T) / N) / grid]
function route(a, target) {
  const net = a.net,
    start = id(a.x, a.y),
    goal = target ? id(target.x, target.y) : -1
  const block = new Uint8Array(T * 2),
    noVia = new Uint8Array(T)
  function area(x, y, w, h, r, other, layer, exclude = true) {
    const margin = r + 0.56
    for (
      let i = Math.max(0, Math.floor((x - w - margin) * grid));
      i <= Math.min(N - 1, (x + w + margin) * grid);
      i++
    )
      for (
        let j = Math.max(0, Math.floor((y - h - margin) * grid));
        j <= Math.min(N - 1, (y + h + margin) * grid);
        j++
      ) {
        const d =
          Math.hypot(
            Math.max(0, Math.abs(x - i / grid) - w),
            Math.max(0, Math.abs(y - j / grid) - h)
          ) - r
        const k = j * N + i
        if ((other || exclude) && d < 0.47) noVia[k] = 1
        if (other && d < 0.235) {
          if (layer !== 1) block[k] = 1
          if (layer !== 0) block[k + T] = 1
        }
      }
  }
  for (const p of pads) area(p.x, p.y, p.w / 2, p.h / 2, 0, p.net !== net, 0)
  for (const p of b.holes) area(p.x, p.y, 0, 0, p.diameter / 2 + 0.3, true)
  for (const p of b.vias) area(p.x, p.y, 0, 0, 0.3, p.net !== net)
  for (const tr of b.routes)
    if (tr.net !== net)
      for (let i = 1; i < tr.path.length; i++) {
        const u = tr.path[i - 1],
          v = tr.path[i]
        const steps = Math.ceil(L.dist(u, v) * 10)
        for (let s = 0; s <= steps; s++)
          area(
            u[0] + ((v[0] - u[0]) * s) / steps,
            u[1] + ((v[1] - u[1]) * s) / steps,
            0,
            0,
            tr.width / 2,
            true,
            tr.layer === 'F.Cu' ? 0 : 1
          )
      }
  const queue = [],
    score = new Float64Array(T * 2).fill(Infinity),
    prev = new Int32Array(T * 2).fill(-1)
  const to = target ? xy(goal) : null
  function push(i, s, from) {
    if (block[i] || s >= score[i]) return
    const [x, y] = xy(i)
    if (
      x < 0.75 ||
      y < 0.75 ||
      x > 39.25 ||
      y > 39.25 ||
      Math.min(x, 40 - x) + Math.min(y, 40 - y) < 4.2
    )
      return
    score[i] = s
    prev[i] = from
    const f = s + (target ? L.dist([x, y], to) * grid : 0)
    let k = queue.length
    while (k > 0 && queue[(k - 1) >> 1][0] > f) {
      queue[k] = queue[(k - 1) >> 1]
      k = (k - 1) >> 1
    }
    queue[k] = [f, i, s]
  }
  function pop() {
    const top = queue[0],
      last = queue.pop()
    if (queue.length) {
      let k = 0
      while (2 * k + 1 < queue.length) {
        let j = k * 2 + 1
        if (j + 1 < queue.length && queue[j + 1][0] < queue[j][0]) j++
        if (queue[j][0] >= last[0]) break
        queue[k] = queue[j]
        k = j
      }
      queue[k] = last
    }
    return top
  }
  push(start, 0, -1)
  while (queue.length) {
    const [, i, s] = pop()
    if (score[i] !== s) continue
    if (target ? i === goal : !noVia[i]) {
      const list = [i]
      while (prev[list.at(-1)] >= 0) list.push(prev[list.at(-1)])
      list.reverse()
      let path = []
      function end(layer) {
        if (path.length > 1)
          b.routes.push({ net, width: 0.15, layer: layer ? 'B.Cu' : 'F.Cu', path })
      }
      if (!target) {
        const [x, y] = xy(i)
        b.vias.push({ net, x, y })
      }
      for (let n = 0; n < list.length; n++) {
        const j = list[n]
        if (n && Math.abs(j - list[n - 1]) === T) {
          end(list[n - 1] >= T)
          path = []
          const [x, y] = xy(j)
          b.vias.push({ net, x, y })
        }
        if (n && list[n + 1] - j === j - list[n - 1]) continue
        path.push(xy(j))
      }
      end(false)
      return true
    }
    for (const d of [1, -1, N, -N, N - 1, N + 1, -N - 1, 1 - N])
      push(
        i + d,
        s +
          ([1, N].includes(Math.abs(d)) ? 1 : Math.SQRT2) +
          (prev[i] >= 0 && i - prev[i] !== d ? 2 : 0),
        i
      )
    if (target && !noVia[i % T]) push(i >= T ? i - T : i + T, s + 60, i)
  }
  return false
}
const todo = []
for (const net of new Set(pads.map((p) => p.net).filter(Boolean))) {
  const items = pads.filter((p) => p.net === net)
  if (['GND', '3V3'].includes(net)) {
    items.forEach((p) => todo.push([p, null, 0]))
    continue
  }
  const done = [items.shift()]
  while (items.length) {
    let pick
    for (const a of done)
      for (const c of items) {
        const d = Math.hypot(a.x - c.x, a.y - c.y)
        if (!pick || d < pick[2]) pick = [a, c, d]
      }
    todo.push(pick)
    done.push(items.splice(items.indexOf(pick[1]), 1)[0])
  }
}
let order = todo.sort((a, b) => a[2] - b[2]),
  best = Infinity,
  saved
for (let i = 0; i < 12; i++) {
  b.routes = []
  b.vias = []
  const missed = order.filter(([p, q]) => !route(p, q))
  console.log(
    'attempt',
    i,
    missed.map(([p]) => p.net)
  )
  if (missed.length < best) {
    best = missed.length
    saved = { routes: b.routes, vias: b.vias }
  }
  if (!best) break
  order = [...missed, ...order.filter((pair) => !missed.includes(pair))]
}
Object.assign(b, saved)
console.log('segments', b.routes.length, 'vias', b.vias.length, L.inspect(b).errors.slice(0, 6))
// A requested board is a user-owned output. Never create a predictable shared scratch file.
if (process.argv[2]) {
  const destination = require('node:path').resolve(process.argv[2])
  if (!destination.endsWith('.kicad_pcb')) throw Error('Choose a new .kicad_pcb output file.')
  fs.writeFileSync(destination, L.file(b), { flag: 'wx', mode: 0o600 })
}
fs.writeFileSync(
  'data/controller-routes.js',
  'const ControllerRoutes=' +
    JSON.stringify({ routes: b.routes, vias: b.vias }) +
    '\nif(typeof module!=="undefined")module.exports=ControllerRoutes\n'
)
