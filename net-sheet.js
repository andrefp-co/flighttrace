'use strict'
// Schematic symbols share the pad numbers of the active footprint.
// Absolute positions in paper units are independent of board millimetres.
const NetSheet = (() => {
  const pins = (b, d) => [...new Set(Layout.library(b, d).pads.map((p) => p[0]))]
  const height = (b, d) =>
    pins(b, d).length <= 2 ? 86 : 66 + Math.ceil(pins(b, d).length / 2) * 21
  function arrange(b, force = false) {
    const y = [26, 26, 26]
    for (const d of b.parts) {
      const col =
        force || !d.symbol
          ? y.indexOf(Math.min(...y))
          : Math.min(2, Math.max(0, Math.floor(d.symbol[0] / 416)))
      if (force || !d.symbol) d.symbol = [20 + col * 416, y[col]]
      y[col] = Math.max(y[col], d.symbol[1] + height(b, d) + 22)
    }
  }
  let previous
  function render(root, b, o) {
    const key = JSON.stringify([o.zoom, o.selected, o.net, o.start])
    if (previous?.board === b && previous.key === key && root.firstChild?.tagName === 'svg') return
    previous = { board: b, key }
    const ns = 'http://www.w3.org/2000/svg'
    function svg(parent, tag, attrs = {}, value) {
      const e = document.createElementNS(ns, tag)
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
      if (value !== undefined) e.textContent = value
      parent.append(e)
      return e
    }
    root.replaceChildren()
    const w = Math.max(620, ...b.parts.map((d) => d.symbol[0] + 408)),
      h = Math.max(350, ...b.parts.map((d) => d.symbol[1] + height(b, d) + 30))
    const page = svg(root, 'svg', {
      width: w * o.zoom,
      height: h * o.zoom,
      viewBox: '0 0 ' + w + ' ' + h,
      role: 'group',
      'aria-label': 'Schematic symbols',
    })
    const txt = (g, x, y, value, cls = '', anchor = 'start') =>
      svg(g, 'text', { x, y, class: cls, 'text-anchor': anchor }, value)
    const path = (g, d, cls = '') => svg(g, 'path', { d, class: cls })
    const links = [],
      wires = svg(page, 'g')
    if (!b.parts.length)
      txt(page, 40, 60, 'Choose a component, then place it on this sheet.', 'title')
    b.parts.forEach((d, i) => {
      const [x, y] = d.symbol,
        k = Layout.library(b, d),
        p = pins(b, d),
        short = p.length <= 2,
        H = height(b, d)
      const g = svg(page, 'g', {
        transform: 'translate(' + x + ' ' + y + ')',
        'data-ref': d.ref,
        class: i === o.selected ? 'active' : '',
      })
      const head = svg(g, 'g', { class: 'handle' })
      svg(head, 'rect', { x: 78, y: 1, width: 224, height: 29, rx: 3 })
      txt(head, 87, 20, d.ref, 'ref')
      txt(head, 292, 20, d.value.slice(0, 22), 'value', 'end')
      svg(head, 'title', {}, d.value + ' · ' + k.fp)
      head.onpointerdown = (e) => {
        if (e.button) return
        e.preventDefault()
        head.setPointerCapture(e.pointerId)
        const start = [e.clientX, e.clientY]
        let next
        head.onpointermove = (ev) => {
          next = start.map((v, j) =>
            Math.max(
              0,
              Math.round((d.symbol[j] + ([ev.clientX, ev.clientY][j] - v) / o.zoom) / 5) * 5
            )
          )
          g.setAttribute('transform', 'translate(' + next.join(' ') + ')')
        }
        head.onpointerup = (ev) => {
          head.onpointermove = null
          if (next && Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) > 3) o.move(i, next)
          else o.select(i)
        }
        head.onpointercancel = () => {
          head.onpointermove = null
          g.setAttribute('transform', 'translate(' + x + ' ' + y + ')')
        }
      }
      if (!short) {
        const rect = svg(g, 'rect', { x: 96, y: 31, width: 188, height: H - 31, class: 'package' })
        rect.onclick = () => o.select(i)
      } else {
        const symbol =
          k.prefix === 'C'
            ? 'M96 57H185M185 43v28M195 43v28M195 57H284'
            : k.prefix === 'R'
              ? 'M96 57H153v-10h74v20h-74v-10M227 57H284'
              : 'M96 57H157v-14h66v28h-66v-14M223 57H284'
        path(g, symbol, 'device').onclick = () => o.select(i)
      }
      p.forEach((n, j) => {
        const right = j >= Math.ceil(p.length / 2),
          py = short ? 57 : 53 + 21 * (right ? p.length - 1 - j : j),
          px = right ? 310 : 70
        const net = d.nets[n],
          active = net && net === o.net
        const port = svg(g, 'g', {
          'data-pin': n,
          class:
            'port' +
            (active ? ' hot' : '') +
            (o.start?.[0] === i && o.start[1] === n ? ' start' : ''),
          role: 'button',
          tabindex: 0,
          'aria-label': d.ref + ' pin ' + n + ' ' + (net || 'unassigned'),
        })
        svg(port, 'rect', {
          x: right ? 192 : 0,
          y: py - 10,
          width: 188,
          height: 20,
          fill: 'transparent',
        })
        path(port, 'M' + px + ' ' + py + 'H' + (right ? 284 : 96))
        svg(port, 'circle', { cx: px, cy: py, r: 3.5 })
        txt(port, right ? 290 : 90, py - 4, n, 'number', right ? 'start' : 'end')
        if (!short)
          txt(
            port,
            right ? 278 : 102,
            py + 4,
            String(k.pins[n] || n).slice(0, 12),
            'signal',
            right ? 'end' : 'start'
          )
        const t = txt(
          port,
          right ? 317 : 63,
          py + 4,
          net || (d.openPins?.[n] ? '×' : '○'),
          'net',
          right ? 'start' : 'end'
        )
        if (net?.length > 9) {
          t.setAttribute('textLength', 61)
          t.setAttribute('lengthAdjust', 'spacingAndGlyphs')
        }
        svg(
          port,
          'title',
          {},
          d.ref + '.' + n + ' · ' + (k.pins[n] || '') + ' · ' + (net || d.openPins?.[n] || 'No net')
        )
        if (active) links.push([x + px, y + py])
        port.onclick = () => o.pin(i, n)
        port.onkeydown = (e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            o.pin(i, n)
          }
        }
      })
    })
    for (let i = 1; i < links.length; i++) {
      const [x, y] = links[i - 1],
        [u, v] = links[i],
        mx = (x + u) / 2
      path(wires, 'M' + x + ' ' + y + 'H' + mx + 'V' + v + 'H' + u, 'connection')
    }
    page.onclick = (e) => {
      if (e.target === page) o.blank(e.offsetX / o.zoom, e.offsetY / o.zoom)
    }
  }
  return { arrange, render }
})()
