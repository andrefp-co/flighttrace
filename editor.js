'use strict'
// Line numbers, colouring, problem markers and completion for the small expression
// editors. The textarea stays the real input, so every existing handler keeps working;
// a mirrored layer behind it draws the text.
globalThis.CodeEditor = (() => {
  const functions = ['abs', 'sqrt', 'sin', 'cos', 'exp', 'log', 'pow', 'min', 'max']
  const editors = new Map()
  const list = document.createElement('div')
  list.className = 'complete'
  list.hidden = true
  document.body.append(list)
  let open = null
  function escape(text) {
    return text.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch])
  }
  function paint(line, kind, inputs, outputs) {
    const cut = line.indexOf('//'),
      code = cut < 0 ? line : line.slice(0, cut),
      note = cut < 0 ? '' : line.slice(cut)
    let first = kind === 'netlist'
    const html = code.replace(
      /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[A-Za-zµ]*|[A-Za-z_]\w*|[&<>]/g,
      (token) => {
        if ('&<>'.includes(token)) return escape(token)
        let cls = ''
        if (/^[\d.]/.test(token)) cls = 'num'
        else if (kind === 'netlist') cls = first ? 'part' : ''
        else if (inputs.has(token)) cls = 'in'
        else if (functions.includes(token)) cls = 'fn'
        else if (outputs.has(token)) cls = 'out'
        first = false
        return cls ? '<span class="' + cls + '">' + token + '</span>' : token
      }
    )
    return html + (note ? '<span class="note">' + escape(note) + '</span>' : '')
  }
  function words(ed) {
    return ed.options.words ? ed.options.words() : []
  }
  function render(ed) {
    const { area, back } = ed,
      text = area.value
    ed.text = text
    const inputs = new Set(words(ed).map((w) => w.name)),
      lines = text.split('\n')
    const outputs = new Set(lines.map((l) => l.match(/^\s*([A-Za-z]\w*)\s*=/)?.[1]).filter(Boolean))
    back.innerHTML = lines
      .map(
        (line, i) =>
          '<div class="ln' +
          (ed.marks.has(i + 1) ? ' err' : '') +
          '">' +
          (paint(line, ed.options.kind, inputs, outputs) || '&#8203;') +
          '</div>'
      )
      .join('')
    back.scrollTop = area.scrollTop
  }
  // Screen position of a character offset, measured on the mirrored layer.
  function caret(ed, offset) {
    const before = ed.area.value.slice(0, offset).split('\n'),
      row = ed.back.children[before.length - 1]
    let left = before.at(-1).length
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode())) {
      if (left <= node.length) {
        const range = document.createRange()
        range.setStart(node, left)
        range.setEnd(node, left)
        const box = range.getClientRects()[0] || row.getBoundingClientRect()
        return [box.left, box.bottom]
      }
      left -= node.length
    }
    const box = row.getBoundingClientRect()
    return [box.left, box.bottom]
  }
  function close() {
    list.hidden = true
    open = null
  }
  function suggest(ed) {
    const { area } = ed
    if (ed.options.kind === 'netlist' || area.selectionStart !== area.selectionEnd) return close()
    const head = area.value.slice(0, area.selectionStart),
      line = head.split('\n').at(-1)
    const prefix = line.includes('//') ? null : line.match(/[A-Za-z_]\w*$/)?.[0]
    if (!prefix) return close()
    const lower = prefix.toLowerCase()
    const defined = head
      .split('\n')
      .slice(0, -1)
      .map((l) => l.match(/^\s*([A-Za-z]\w*)\s*=/)?.[1])
      .filter(Boolean)
    const all = [
      ...words(ed).map((w) => ({ ...w, kind: 'input' })),
      ...defined.map((name) => ({ name, detail: 'defined above', kind: 'result' })),
      ...functions.map((name) => ({ name, detail: 'function', kind: 'function' })),
    ]
    const seen = new Set()
    const matches = all
      .filter(
        (w) =>
          w.name.toLowerCase().startsWith(lower) &&
          w.name !== prefix &&
          !seen.has(w.name) &&
          seen.add(w.name)
      )
      .slice(0, 8)
    if (!matches.length) return close()
    open = { ed, matches, index: 0, from: area.selectionStart - prefix.length }
    draw()
    const [x, y] = caret(ed, open.from)
    list.hidden = false
    list.style.left = Math.max(4, Math.min(x, innerWidth - list.offsetWidth - 6)) + 'px'
    list.style.top = Math.min(y + 3, innerHeight - list.offsetHeight - 6) + 'px'
  }
  function draw() {
    list.replaceChildren()
    for (const [i, w] of open.matches.entries()) {
      const row = document.createElement('button')
      row.type = 'button'
      row.dataset.kind = w.kind
      row.setAttribute('aria-selected', i === open.index)
      const name = document.createElement('b'),
        detail = document.createElement('small')
      name.textContent = w.name
      detail.textContent = w.detail || ''
      row.append(name, detail)
      row.onpointerdown = (e) => {
        e.preventDefault()
        open.index = i
        accept()
      }
      list.append(row)
    }
  }
  function accept() {
    const { ed, matches, index, from } = open,
      w = matches[index]
    ed.area.setRangeText(
      w.name + (w.kind === 'function' ? '(' : ''),
      from,
      ed.area.selectionStart,
      'end'
    )
    close()
    ed.area.dispatchEvent(new Event('input', { bubbles: true }))
  }
  // options: { kind: 'expr' | 'netlist', words: () => [{ name, detail }] }
  function attach(area, options = {}) {
    const shell = document.createElement('div'),
      back = document.createElement('div')
    shell.className = 'code'
    shell.dataset.for = area.id
    back.className = 'codeBack'
    back.setAttribute('aria-hidden', 'true')
    area.before(shell)
    shell.append(back, area)
    const ed = { area, back, options, marks: new Set(), text: null, typed: false }
    editors.set(area, ed)
    area.addEventListener('scroll', () => (back.scrollTop = area.scrollTop))
    area.addEventListener('input', (e) => {
      // Line numbers move as soon as the text changes, so stale markers are dropped.
      ed.marks.clear()
      render(ed)
      if (e.isTrusted) suggest(ed)
    })
    area.addEventListener('blur', close)
    area.addEventListener('keydown', (e) => {
      if (!open || open.ed !== ed) return
      const n = open.matches.length
      if (e.key === 'ArrowDown') open.index = (open.index + 1) % n
      else if (e.key === 'ArrowUp') open.index = (open.index - 1 + n) % n
      else if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') {
        e.preventDefault()
        e.stopPropagation()
        return accept()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        return close()
      } else return
      e.preventDefault()
      draw()
    })
    render(ed)
    return ed
  }
  // Scripts are also replaced from code, which fires no input event.
  setInterval(() => {
    for (const ed of editors.values()) if (ed.area.value !== ed.text) render(ed)
  }, 200)
  function mark(area, lines) {
    const ed = editors.get(area)
    if (!ed) return
    ed.marks = new Set(lines)
    render(ed)
  }
  function goto(area, line) {
    const lines = area.value.split('\n'),
      from = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0)
    area.focus()
    area.setSelectionRange(from, from + (lines[line - 1] || '').length)
  }
  return { attach, mark, goto, functions }
})()
