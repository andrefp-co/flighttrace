'use strict'
globalThis.LayoutDesk = (() => {
  const L = Layout,
    $ = (s) => document.getElementById('ml' + s),
    desk = $('Desk'),
    c = $('Canvas'),
    ctx = c.getContext('2d'),
    copy = structuredClone
  const el = (par, type, text = '') => {
    let a = document.createElement(type)
    a.textContent = text
    par.append(a)
    return a
  }
  const btn = (par, s, f, active = false) => {
    let a = el(par, 'button', s)
    a.onclick = f
    a.setAttribute('aria-pressed', active)
    return a
  }
  const xy = (p) => [p.x, p.y],
    coords = ([x, y]) => ({ x, y })
  let saved,
    b,
    undo = [],
    redo = [],
    sel,
    mode,
    layer,
    tab = 'Check',
    scale = 12,
    ox = 0,
    oy = 0,
    drag,
    cursor,
    path = [],
    pp,
    planes,
    check,
    placing,
    catalog,
    options
  const color = (l) =>
    l === 'F.Cu'
      ? '#ea796d'
      : l === 'B.Cu'
        ? '#66cbbd'
        : ['#d8bf68', '#bc9de7', '#85c680', '#ed9cb3', '#a1cadd', '#efac7b'][+l[2] - 1]
  function message(s, bad = false) {
    $('Message').textContent = s
    $('Message').classList.toggle('bad', bad)
  }
  function action(fn) {
    try {
      fn()
    } catch (e) {
      message(e.message, true)
    }
  }
  function commit(next, history = true) {
    L.validate(next)
    const test = L.inspect(next)
    Designer.syncLayout(L.mesh(next))
    if (history) {
      undo.push(b)
      if (undo.length > 40) undo.shift()
      redo = []
    }
    b = next
    saved = b
    check = test
    message('Layout updated · CAD linked')
    render()
  }
  function edit(fn) {
    action(() => {
      const next = copy(b)
      fn(next)
      commit(next)
    })
  }
  function travel(stack, other) {
    if (!stack.length) return
    action(() => {
      let prev = b
      sel = null
      tool('select')
      commit(stack.at(-1), false)
      stack.pop()
      other.push(prev)
      buttons()
    })
  }
  function replace(next) {
    if (
      saved &&
      !confirm(
        'Replace the current multilayer layout? Undo is available until you close this editor.'
      )
    )
      return
    action(() => {
      sel = null
      tool('select')
      commit(next)
      fit()
    })
  }
  function open() {
    if (desk.open) return
    b = saved || L.example()
    sel = null
    layer = 'F.Cu'
    mode = 'select'
    drag = null
    path = []
    undo = []
    redo = []
    check = L.inspect(b)
    $('Net').value = 'GND'
    desk.showModal()
    render()
    fit()
    search()
    message(
      saved
        ? 'Drag parts to move · Tracks stay fixed, check airwires after edits'
        : 'Example only · Edit or view in CAD to attach to this project'
    )
  }
  function buttons() {
    $('Undo').disabled = !undo.length
    $('Redo').disabled = !redo.length
    for (const a of desk.querySelectorAll('[data-mode]'))
      a.setAttribute('aria-pressed', mode === a.dataset.mode)
    $('Remove').disabled = !sel
    $('Rotate').disabled = sel?.key !== 'parts'
    $('Hint').textContent = {
      select:
        'Drag parts to move · R rotate · Wheel zoom · Right drag pan · Delete removes selection',
      route:
        'Start on a pad or via · Click bends · V drops via and switches side · Double-click ends · Esc cancels',
      via: 'Click to place a 0.6 mm through via with 0.3 mm drill on the active net',
      edge: 'Drag vertices · Click an edge to add a vertex · Delete selected vertex',
      hole: 'Click to place a mounting hole · Select to change its diameter',
      place: 'Click to place ' + placing?.name + ' · Esc cancels',
    }[mode]
  }
  function tool(t) {
    mode = t
    path = []
    drag = null
    buttons()
    draw()
  }
  function stack() {
    const ls = L.layers(b)
    if (!ls.includes(layer)) layer = 'F.Cu'
    $('Stack').replaceChildren()
    $('Layer').replaceChildren()
    for (const l of ls) {
      $('Layer').add(new Option(l, l))
      let a = btn(
        $('Stack'),
        '',
        () => {
          if (layer !== l) path = []
          layer = l
          stack()
          draw()
        },
        l === layer
      )
      el(a, 'i').style.background = color(l)
      el(a, 'b', l)
      el(a, 'span', b.zones.find((z) => z.layer === l)?.net || '')
    }
    $('Layer').value = layer
    $('Clear').disabled = !b.zones.some((z) => z.layer === layer)
  }
  function render() {
    pp = L.pads(b)
    planes = b.zones.map((z) => ({ ...z, polys: L.pour(b, z) }))
    $('Sync').textContent = saved ? 'Project · CAD linked' : 'Example preview'
    $('Layers').value = b.layers
    $('Thick').value = b.thickness
    $('Gap').value = b.clearance
    $('Count').textContent = ' · ' + b.parts.length
    $('Nets').replaceChildren(
      ...[...new Set([...pp, ...b.routes, ...b.vias, ...b.zones].map((p) => p.net).filter(Boolean))]
        .sort()
        .map((n) => new Option(n, n))
    )
    $('Parts').replaceChildren()
    b.parts.forEach((p, i) => {
      const a = btn($('Parts'), '', () => select('parts', i, true))
      el(a, 'b', p.ref)
      el(a, 'span', p.value)
    })
    stack()
    props()
    results()
    draw()
  }
  function select(key, i, center = false) {
    sel = i >= 0 ? { key, i } : null
    if (sel && center) {
      const d = b[key][i]
      focus(d.path?.[0] || xy(d))
    }
    props()
    draw()
  }
  function props() {
    const box = $('Props'),
      scroll = box.parentNode.scrollTop
    box.replaceChildren()
    const d = sel && b[sel.key][sel.i]
    if (!d) sel = null
    buttons()
    Array.from($('Parts').children).forEach((a, i) =>
      a.setAttribute('aria-pressed', sel?.key === 'parts' && sel.i === i)
    )
    $('Heading').textContent = d
      ? d.ref || { outline: 'Vertex', routes: 'Track', holes: 'Hole', vias: 'Via' }[sel.key]
      : 'Selection'
    if (!d) {
      el(box, 'p', 'Select a part to edit pin assignments. Coordinates and dimensions are in mm.')
      return
    }
    const { key, i } = sel
    function field(name, v, fn, net = false) {
      const input = el(el(box, 'label', name), 'input')
      input.value = v
      if (typeof v === 'number') {
        input.type = 'number'
        input.step = 'any'
      }
      if (net) input.setAttribute('list', 'mlNets')
      input.onchange = () => {
        const value = input.type === 'number' ? input.valueAsNumber : input.value.trim()
        input.value = v
        edit((n) => fn(n[key][i], value))
      }
    }
    if (key === 'outline') {
      field('X', d[0], (a, v) => (a[0] = v))
      field('Y', d[1], (a, v) => (a[1] = v))
    } else
      for (const k of ['x', 'y', 'diameter', 'width', 'net', 'ref', 'value'])
        if (Object.hasOwn(d, k)) field(k, d[k], (a, v) => (a[k] = v), k === 'net')
    if (key === 'parts') {
      const k = L.library(b, d)
      el(box, 'p', k.fp + ' · ' + 90 * d.r + '°')
      field('Height', d.height ?? k.z, (a, v) => (a.height = v))
      if (k.pads.length > 4) {
        const details = el(box, 'details')
        el(details, 'summary', 'Assign multiple pins')
        el(
          details,
          'p',
          'One pin and net per line, e.g. 12 GND. Use - to clear a pin. Other pins stay unchanged.'
        )
        const area = el(details, 'textarea')
        area.rows = 5
        area.setAttribute('aria-label', 'Pin assignments')
        btn(details, 'Apply pin map', () =>
          edit((n) => {
            const next = n.parts[i],
              seen = new Set()
            for (const line of area.value.trim().split(/\r?\n/)) {
              const [num, net, extra] = line.trim().split(/[\s,]+/)
              if (
                extra ||
                seen.has(num) ||
                !k.pads.some((p) => p[0] === num) ||
                !(net === '-' || L.netOK(net))
              )
                throw Error('Check pin assignment ' + line)
              seen.add(num)
              if (net === '-') delete next.nets[num]
              else next.nets[num] = net
            }
          })
        )
      }
      el(box, 'h3', 'Pin / signal   ·   Net')
      for (const n of new Set(k.pads.map((p) => p[0])))
        field(
          n + ' ' + (k.pins[n] || ''),
          d.nets[n] || '',
          (a, v) => {
            if (v) a.nets[n] = v
            else delete a.nets[n]
          },
          true
        )
    }
    box.parentNode.scrollTop = scroll
  }
  function results() {
    const box = $('Results')
    box.replaceChildren()
    for (const [name, num] of [
      ['Check', check.errors.length],
      ['Net', check.air.length],
      ['Route', b.routes.length],
    ]) {
      const a = $(name + 'Tab')
      a.setAttribute('aria-pressed', tab === name)
      a.textContent = { Check: 'Checks', Net: 'Airwires', Route: 'Tracks' }[name] + ' ' + num
    }
    $('Summary').textContent =
      pp.length + ' pads · ' + b.vias.length + ' vias · ' + check.unassigned + ' unassigned'
    if (tab === 'Check') {
      for (const s of check.errors) el(box, 'p', s)
      if (!check.errors.length)
        el(
          box,
          'p',
          'No local clearance or single-pad warnings. Verify in KiCad before fabrication.'
        )
      const seen = new Set()
      for (const p of pp)
        if (!p.net && p.n !== 'MP' && !seen.has(p.ref)) {
          seen.add(p.ref)
          btn(box, p.ref + ' · Review unassigned pins', () =>
            select(
              'parts',
              b.parts.findIndex((d) => d.ref === p.ref),
              true
            )
          )
        }
    } else if (tab === 'Net') {
      for (const a of check.air)
        btn(
          box,
          a.net + '   ' + a.from.ref + '.' + a.from.n + ' → ' + a.to.ref + '.' + a.to.n,
          () => {
            $('Net').value = a.net
            focus(xy(a.from))
            tool('route')
          }
        )
      if (!check.air.length) el(box, 'p', 'No open airwires on assigned nets.')
    } else
      b.routes.forEach((t, i) =>
        btn(box, t.net + '   ·   ' + t.layer + '   ·   ' + t.width + ' mm', () => {
          layer = t.layer
          stack()
          select('routes', i, true)
        })
      )
  }
  function focus([x, y]) {
    ox = c.clientWidth / 2 - x * scale
    oy = c.clientHeight / 2 - y * scale
  }
  function fit() {
    const xs = b.outline.map((p) => p[0]),
      ys = b.outline.map((p) => p[1])
    scale =
      0.91 *
      Math.min(
        c.clientWidth / (Math.max(...xs) - Math.min(...xs)),
        c.clientHeight / (Math.max(...ys) - Math.min(...ys))
      )
    focus([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2])
    draw()
  }
  function zoom(f, x = c.clientWidth / 2, y = c.clientHeight / 2) {
    const next = Math.max(0.1, Math.min(600, scale * f))
    ox = x - ((x - ox) * next) / scale
    oy = y - ((y - oy) * next) / scale
    scale = next
    draw()
  }
  function draw() {
    if (!desk.open || !scale) return
    const w = c.clientWidth,
      h = c.clientHeight,
      dpr = devicePixelRatio
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = w * dpr
      c.height = h * dpr
    }
    const g = ctx
    g.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy)
    g.clearRect(-ox / scale, -oy / scale, w / scale, h / scale)
    const px = 1 / scale
    g.lineCap = g.lineJoin = 'round'
    function poly(p, close = false) {
      p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
      if (close) g.closePath()
    }
    function line(p, col, size = px) {
      g.beginPath()
      poly(p)
      g.strokeStyle = col
      g.lineWidth = size
      g.stroke()
    }
    function dot(x, y, r, col) {
      g.beginPath()
      g.arc(x, y, r, 0, 2 * Math.PI)
      g.fillStyle = col
      g.fill()
    }
    function label(x, y, s, size, col) {
      g.font = size + 'px monospace'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = col
      g.fillText(s, x, y)
    }
    const edge = b.outline.map((p, i) => (drag?.key === 'outline' && drag.i === i ? cursor : p))
    g.beginPath()
    poly(edge, true)
    g.fillStyle = '#2b3436'
    g.fill()
    g.strokeStyle = '#e3ded0'
    g.lineWidth = 1.4 * px
    g.stroke()
    let step = +$('Grid').value
    while (step * scale < 11) step *= 2
    g.fillStyle = '#ffffff39'
    for (let x = Math.ceil(-ox / scale / step) * step; x < (w - ox) / scale; x += step)
      for (let y = Math.ceil(-oy / scale / step) * step; y < (h - oy) / scale; y += step)
        g.fillRect(x, y, px, px)
    for (const l of [...L.layers(b).filter((a) => a !== layer), layer]) {
      if (l !== layer && $('Solo').checked) continue
      for (const z of planes)
        if (z.layer === l) {
          g.beginPath()
          z.polys.forEach((p) => poly(p, true))
          g.fillStyle = color(l)
          g.globalAlpha = l === layer ? 0.46 : 0.055
          g.fill('evenodd')
        }
      g.globalAlpha = l === layer ? 1 : 0.35
      b.routes.forEach((t, i) => {
        if (t.layer === l)
          line(
            t.path,
            sel?.key === 'routes' && sel.i === i ? 'white' : color(l),
            Math.max(px, t.width)
          )
      })
    }
    g.globalAlpha = 1
    const delta = (key, i) =>
      drag?.key === key && drag.i === i
        ? [cursor[0] - drag.start[0], cursor[1] - drag.start[1]]
        : [0, 0]
    const front = !$('Solo').checked || layer === 'F.Cu'
    if (front)
      b.parts.forEach((d, i) => {
        const k = L.library(b, d),
          [a, t] = delta('parts', i)
        g.save()
        g.translate(d.x + a, d.y + t)
        g.rotate((d.r * Math.PI) / 2)
        g.strokeStyle = sel?.key === 'parts' && sel.i === i ? '#fff' : '#a1abaa'
        g.lineWidth = px
        g.fillStyle = '#121618df'
        g.fillRect(-k.w / 2, -k.h / 2, k.w, k.h)
        g.strokeRect(-k.w / 2, -k.h / 2, k.w, k.h)
        if (k.pads.length > 4) dot(-k.w * 0.35, -k.h * 0.35, 0.15, 'white')
        g.restore()
      })
    if (front)
      for (const p of pp) {
        const [a, t] =
          drag?.key === 'parts' && b.parts[drag.i].ref === p.ref ? delta('parts', drag.i) : [0, 0]
        g.fillStyle = p.net && p.net === $('Net').value ? '#fff7d3' : '#dbb981'
        g.fillRect(p.x + a - p.w / 2, p.y + t - p.h / 2, p.w, p.h)
        if (Math.min(p.w, p.h) * scale > 14)
          label(p.x + a, p.y + t, p.n, Math.min(11 * px, p.w * 0.39), '#24282a')
      }
    if (front)
      b.parts.forEach((d, i) => {
        const k = L.library(b, d),
          [a, t] = delta('parts', i)
        if (k.w * scale > 18 || (sel?.key === 'parts' && sel.i === i))
          label(d.x + a, d.y + t, d.ref, Math.min(13 * px, k.w * 0.4), '#fff')
      })
    for (const key of ['vias', 'holes'])
      b[key].forEach((p, i) => {
        const [a, t] = delta(key, i)
        dot(
          p.x + a,
          p.y + t,
          p.diameter ? p.diameter / 2 + px : 0.3,
          sel?.key === key && sel.i === i ? 'white' : '#cdb081'
        )
        dot(p.x + a, p.y + t, p.diameter ? p.diameter / 2 : 0.15, '#0e1213')
      })
    if ($('Air').checked) for (const a of check.air) line([xy(a.from), xy(a.to)], '#e6ffb5b3')
    if (mode === 'edge')
      edge.forEach(([x, y], i) => dot(x, y, 5 * px, sel?.i === i ? '#ef8851' : 'white'))
    if (path.length && cursor) line(extend(cursor), color(layer), +$('Width').value || 0.15)
    if (mode === 'place' && cursor) {
      const k = placing.k
      g.strokeStyle = 'white'
      g.lineWidth = px
      g.strokeRect(cursor[0] - k.w / 2, cursor[1] - k.h / 2, k.w, k.h)
    }
  }
  function point(e) {
    const r = c.getBoundingClientRect()
    return [(e.clientX - r.left - ox) / scale, (e.clientY - r.top - oy) / scale]
  }
  function snap(p) {
    const s = +$('Grid').value
    return p.map((v) => L.round(Math.round(v / s) * s))
  }
  function target([x, y]) {
    return (
      b.vias.find((d) => L.dist(xy(d), [x, y]) < 0.31) ||
      (layer === 'F.Cu' &&
        pp.find((p) => Math.abs(p.x - x) <= p.w / 2 && Math.abs(p.y - y) <= p.h / 2))
    )
  }
  function extend(p) {
    const pts = path.slice()
    if (pts.length) {
      const [x, y] = pts.at(-1),
        dx = p[0] - x,
        dy = p[1] - y,
        diagonal = Math.min(Math.abs(dx), Math.abs(dy))
      if ($('Angle').checked && diagonal > 0.0001 && Math.abs(Math.abs(dx) - Math.abs(dy)) > 0.0001)
        pts.push([L.round(x + Math.sign(dx) * diagonal), L.round(y + Math.sign(dy) * diagonal)])
    }
    if (!pts.length || L.dist(pts.at(-1), p) > 0.0001) pts.push(p)
    return pts
  }
  function finish(p, via = false) {
    const net = $('Net').value,
      width = +$('Width').value
    if (!L.netOK(net)) return message('Choose the active net first', true)
    const pts = extend(p)
    if (pts.length > 1 || via) {
      const before = b
      edit((n) => {
        if (pts.length > 1) n.routes.push({ net, width, layer, path: pts })
        if (via) n.vias.push({ ...coords(p), net })
      })
      if (before === b) return
    }
    path = via ? [p] : []
    if (via) {
      layer = layer === 'F.Cu' ? 'B.Cu' : 'F.Cu'
      stack()
    }
    draw()
  }
  c.onpointerdown = (e) => {
    e.preventDefault()
    c.setPointerCapture(e.pointerId)
    const p = point(e)
    cursor = snap(p)
    if (e.button) {
      drag = { pan: true, x: e.clientX, y: e.clientY, ox, oy }
      return
    }
    if (mode === 'place') {
      const { name, k, id } = placing
      edit((n) => {
        if (id && !n.custom.some((a) => a.id === id)) n.custom.push(copy(k))
        L.place(n, id || name, ...cursor, {}, name)
        sel = { key: 'parts', i: n.parts.length - 1 }
      })
      tool('select')
      return
    }
    if (mode === 'route') {
      const hit = target(p)
      if (hit && !hit.net) return message('Assign a net in Select before routing this pad', true)
      if (hit && path.length && hit.net !== $('Net').value)
        return message('Different net · ' + hit.net, true)
      if (hit) {
        $('Net').value = hit.net
        cursor = xy(hit)
      }
      if (!L.netOK($('Net').value)) return message('Choose an active net', true)
      if (path.length && hit) finish(cursor)
      else path = extend(cursor)
      draw()
      return
    }
    if (mode === 'hole' || mode === 'via') {
      const key = mode === 'via' ? 'vias' : 'holes'
      edit((n) => {
        n[key].push({
          ...coords(cursor),
          ...(mode === 'via' ? { net: $('Net').value } : { diameter: 3.2 }),
        })
        sel = { key, i: n[key].length - 1 }
      })
      return
    }
    function start(key, i) {
      select(key, i)
      drag = { key, i, start: cursor }
    }
    if (mode === 'edge') {
      let i = b.outline.findIndex((a) => L.dist(a, p) < 9 / scale)
      if (i >= 0) return start('outline', i)
      i = b.outline.findIndex(
        (a, j) => L.pointDist(p, a, b.outline[(j + 1) % b.outline.length]) < 8 / scale
      )
      if (i >= 0)
        edit((n) => {
          n.outline.splice(i + 1, 0, cursor)
          sel = { key: 'outline', i: i + 1 }
        })
      return
    }
    for (const key of ['holes', 'vias']) {
      const i = b[key].findIndex((d) => L.dist(xy(d), p) < (d.diameter / 2 || 0.3))
      if (i >= 0) return start(key, i)
    }
    const padHit = target(p)
    const i = b.parts.findLastIndex((d) => {
      const k = L.library(b, d)
      return (
        (Math.abs(p[0] - d.x) < (d.r % 2 ? k.h : k.w) / 2 &&
          Math.abs(p[1] - d.y) < (d.r % 2 ? k.w : k.h) / 2) ||
        padHit?.ref === d.ref
      )
    })
    if (i >= 0 && (!$('Solo').checked || layer === 'F.Cu')) return start('parts', i)
    select(
      'routes',
      b.routes.findIndex(
        (t) =>
          t.layer === layer &&
          t.path.some((a, j) => j && L.pointDist(p, a, t.path[j - 1]) < t.width / 2 + 4 / scale)
      )
    )
  }
  c.onpointermove = (e) => {
    const p = point(e)
    cursor = snap(p)
    if (drag?.pan) {
      ox = drag.ox + e.clientX - drag.x
      oy = drag.oy + e.clientY - drag.y
    }
    const hit = target(p)
    if (mode === 'route' && hit) cursor = xy(hit)
    $('XY').textContent =
      (hit ? [hit.ref, hit.n, hit.name, hit.net].filter(Boolean).join(' ') + ' · ' : '') +
      cursor.join(', ') +
      ' mm'
    if (drag || mode === 'place' || path.length) draw()
  }
  c.onpointerup = (e) => {
    if (!drag) return
    const { key, i, start, pan, x, y } = drag
    drag = null
    if (pan) {
      if (Math.hypot(e.clientX - x, e.clientY - y) < 3) tool('select')
      return
    }
    cursor = snap(point(e))
    if (L.dist(start, cursor))
      edit((n) => {
        if (key === 'outline') n.outline[i] = cursor
        else {
          let d = n[key][i]
          d.x = L.round(d.x + cursor[0] - start[0])
          d.y = L.round(d.y + cursor[1] - start[1])
        }
      })
    draw()
  }
  c.onpointercancel = () => {
    drag = null
    draw()
  }
  c.ondblclick = () => {
    if (mode === 'route' && path.length) finish(cursor)
  }
  c.oncontextmenu = (e) => e.preventDefault()
  c.onwheel = (e) => {
    e.preventDefault()
    zoom(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.offsetX, e.offsetY)
  }
  for (const a of desk.querySelectorAll('[data-mode]')) a.onclick = () => tool(a.dataset.mode)
  $('Rotate').onclick = () =>
    edit((n) => {
      let d = n.parts[sel.i]
      d.r = (d.r + 1) % 4
    })
  $('Remove').onclick = () =>
    edit((n) => {
      n[sel.key].splice(sel.i, 1)
      sel = null
    })
  $('Undo').onclick = () => travel(undo, redo)
  $('Redo').onclick = () => travel(redo, undo)
  $('In').onclick = () => zoom(1.35)
  $('Out').onclick = () => zoom(1 / 1.35)
  $('Fit').onclick = fit
  $('Layer').onchange = () => {
    layer = $('Layer').value
    path = []
    stack()
    draw()
  }
  for (const id of ['Solo', 'Air', 'Grid', 'Net', 'Angle'])
    $(id).onchange = () => {
      if (id === 'Net') path = []
      draw()
    }
  for (const [id, k] of [
    ['Layers', 'layers'],
    ['Thick', 'thickness'],
    ['Gap', 'clearance'],
  ])
    $(id).onchange = () => {
      const v = +$(id).value
      $(id).value = b[k]
      edit((n) => (n[k] = v))
    }
  for (const id of ['Fill', 'Clear'])
    $(id).onclick = () =>
      edit((n) => {
        n.zones = n.zones.filter((z) => z.layer !== layer)
        if (id === 'Fill') n.zones.push({ layer, net: $('Net').value })
      })
  for (const t of ['Check', 'Net', 'Route'])
    $(t + 'Tab').onclick = () => {
      tab = t
      results()
    }
  desk.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'Escape' && mode !== 'select') {
      e.preventDefault()
      tool('select')
      return
    }
    if (e.target.matches('input,select')) return
    if (e.key === 'Delete') $('Remove').click()
    if (e.key === 'r') $('Rotate').click()
    if (e.key === 'v' && path.length) finish(cursor, true)
    if ((e.metaKey || e.ctrlKey) && e.key === 'z') {
      e.preventDefault()
      $(e.shiftKey ? 'Redo' : 'Undo').click()
    }
  }
  async function data(name) {
    const a = await (await fetch('data/' + name + '.gz?v=47')).arrayBuffer()
    return new Response(
      new Uint8Array(a)[0] === 31
        ? new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))
        : a
    ).json()
  }
  async function load() {
    const [rows, fps] = await Promise.all([data('symbols'), data('footprints')])
    const symbols = new Map(rows.map((r) => [r[0], r])),
      all = new Map(fps)
    const list = []
    for (const [key, fp, pins, alias] of rows) {
      if (
        !/^(Package_(QFP|SO|DFN_QFN|LGA|SON|TO_SOT_SMD)|Resistor_SMD|Capacitor_SMD):[A-Za-z0-9_.+-]+$/.test(
          fp
        )
      )
        continue
      const raw = all.get(fp)?.filter((a) => a[0])
      if (
        !raw?.length ||
        !raw.every(
          ([n, s, x, y, w, h, r]) =>
            /^\w{1,16}$/.test(n) && ['rect', 'roundrect'].includes(s) && r % 90 === 0
        )
      )
        continue
      let pin = pins,
        parent = alias
      for (let j = 0; j < 6 && !pin.length && symbols.has(parent); j++)
        [, , pin, parent] = symbols.get(parent)
      if (!pin.length || !pin.every(([n]) => raw.some((a) => a[0] === n))) continue
      list.push({ key, fp, raw, pin })
    }
    return list
  }
  function convert({ key, fp, raw, pin }) {
    const pads = raw.map(([n, s, x, y, w, h, r]) => [n, x, y, r % 180 ? h : w, r % 180 ? w : h])
    const size = (i) => L.round(Math.max(...pads.map((p) => 2 * Math.abs(p[i]) + p[i + 2])))
    return {
      id: key,
      name: key.split(':')[1],
      k: {
        id: key,
        fp,
        pads,
        prefix: 'U',
        w: size(1),
        h: size(2),
        z: 1.2,
        pins: Object.fromEntries(pin.map(([n, name]) => [n, name])),
      },
    }
  }
  function describe() {
    const item = options[$('Library').selectedIndex]
    $('Place').disabled = !item
    $('LibInfo').textContent = item
      ? item.k.fp + ' · ' + item.k.pads.length + ' pads'
      : 'No compatible SMD match'
  }
  async function search() {
    const q = $('Find').value.trim().toLowerCase()
    let list = Object.entries(L.lib)
      .filter(([name, k]) => (name + ' ' + k.fp).toLowerCase().includes(q))
      .map(([name, k]) => ({ name, k }))
    function refresh() {
      options = list
      $('Library').replaceChildren(...list.map((a) => new Option(a.name, a.name)))
      $('Library').selectedIndex = list.length ? 0 : -1
      describe()
    }
    refresh()
    if (q.length < 2) return
    try {
      catalog ??= load()
      const all = await catalog
      if ($('Find').value.trim().toLowerCase() !== q) return
      list = list.concat(
        all
          .filter(
            (a) =>
              (a.key + ' ' + a.fp).toLowerCase().includes(q) &&
              !Object.hasOwn(L.lib, a.key.split(':')[1])
          )
          .slice(0, 150)
          .map(convert)
      )
      refresh()
    } catch {
      catalog = null
      message('Extended library unavailable · Quick parts still available', true)
    }
  }
  $('Find').oninput = search
  $('Library').onchange = describe
  $('Place').onclick = () => {
    placing = options[$('Library').selectedIndex]
    if (placing) tool('place')
  }
  $('Library').ondblclick = () => $('Place').click()
  $('New').onclick = () => replace(L.blank())
  $('Demo').onclick = () => replace(L.example())
  $('Load').onclick = () => $('File').click()
  $('File').onchange = async () => {
    let file = $('File').files[0]
    $('File').value = ''
    if (!file) return
    if (file.size > 1800000) return message('Maximum 1.8 MB', true)
    const s = await file.text()
    action(() => {
      const raw = JSON.parse(s)
      L.validate(raw)
      replace(raw)
    })
  }
  $('Export').onclick = () =>
    action(() => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(
        new Blob([Hardware.zip(L.files(b))], { type: 'application/zip' })
      )
      a.download = 'FlightTrace-layout.zip'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    })
  $('Cad').onclick = () =>
    action(() => {
      commit(b, false)
      desk.close()
      for (const id of ['sheetDesk', 'pcb']) document.getElementById(id).close()
      document.getElementById('modelTab').click()
      Designer.syncLayout(L.mesh(b), true)
    })
  $('Close').onclick = () => desk.close()
  for (const name of ['Power', 'Pcb', 'Sheet']) $(name).onclick = open
  new ResizeObserver(() => {
    if (desk.open) fit()
  }).observe(c)
  return {
    open,
    save: () => saved || undefined,
    restore(raw) {
      saved = raw ? copy(raw) : null
      if (desk.open) {
        desk.close()
        open()
      }
    },
  }
})()
