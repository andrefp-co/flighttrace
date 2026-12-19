'use strict'
;(() => {
  const hub = $('projectHub'),
    wire = $('wiring'),
    list = $('revisions'),
    msg = $('projectMessage'),
    note = $('wireMessage')
  const download = (name, text) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  if (DeviceProfile.cloud)
    hub.querySelector('p').textContent =
      'Revisions stay in this tab until sign-out. Upload a revision or export JSON to keep a copy.'
  const store = Revisions.store
  function save(name) {
    const json = saveProject()
    return store('readwrite', (s) => s.add({ name, time: Date.now(), json }))
  }
  const safe = (fn) => async () => {
    try {
      msg.textContent = ''
      await fn()
    } catch (e) {
      msg.textContent = e.message
    }
  }
  async function history() {
    const entries = await store('readonly', (s) => s.getAll())
    list.replaceChildren()
    if (!entries.length) add(list, 'p', 'No snapshots yet. Save this project to start a history.')
    for (const e of entries.reverse()) {
      const row = add(list, 'div')
      row.className = 'sysbar'
      const title = add(row, 'div')
      add(title, 'strong', e.name)
      add(
        title,
        'small',
        new Date(e.time).toLocaleString() + ' · ' + Math.ceil(e.json.length / 1024) + ' KB'
      )
      add(row, 'button', e.damaged ? 'Download original' : 'Export').onclick = safe(async () => {
        DeviceProfile.storage()
        if (e.damaged) {
          download('flighttrace-original-' + e.id + '.txt', e.json)
          return
        }
        download(
          'flighttrace-' + e.id + '.json',
          JSON.stringify(DeviceProfile.portable(JSON.parse(e.json)))
        )
      })
      if (!e.damaged)
        add(row, 'button', 'Restore').onclick = safe(async () => {
          if (window.StudioRecovery.needed) {
            if (await window.StudioRecovery.restore(e.id)) {
              hub.close()
              desk('fly')
            }
            return
          }
          await save('Before restore · ' + $('projectName').value)
          await Scenery.detail()
          try {
            const snapshot = JSON.parse(e.json)
            await globalThis.StudioModules?.prepare(snapshot)
            restoreRun(snapshot)
          } catch (err) {
            await history()
            throw err
          }
          hub.close()
          desk('fly')
        })
      add(row, 'button', 'Delete').onclick = safe(async () => {
        if (confirm('Delete this local snapshot?')) {
          await store('readwrite', (s) => s.delete(e.id))
          await history()
        }
      })
    }
  }
  $('versions').onclick = safe(async () => {
    hub.showModal()
    if (window.StudioRecovery.needed)
      msg.textContent = 'The saved project could not open. Choose an intact revision to recover it.'
    await history()
  })
  $('saveRevision').onclick = safe(async () => {
    await save($('revisionName').value.trim() || $('projectName').value || 'Untitled')
    $('revisionName').value = ''
    await history()
    msg.textContent = DeviceProfile.cloud
      ? 'Saved in this tab until sign-out.'
      : 'Saved on this device.'
  })
  $('closeHub').onclick = () => hub.close()
  $('bom').onclick = safe(() => {
    const state = projectState(),
      rows = [
        [
          'domain',
          'id',
          'component',
          'material_or_mode',
          'value',
          'unit',
          'parent_or_plus',
          'minus',
          'plies',
          'skin_mm',
          'mesh_m2',
        ],
      ]
    for (const p of state.design?.parts || [])
      rows.push([
        'CAD',
        p.uid,
        p.name,
        p.material || 'Manual',
        p.mass,
        'kg',
        p.datum || '',
        '',
        ...(Object.hasOwn(Components.plyMm, p.material)
          ? [p.plies ?? 1, (p.plies ?? 1) * Components.plyMm[p.material], Components.surface(p)]
          : ['', '', '']),
      ])
    const { nodes, parts } = Circuit.parse(state.lab.net)
    for (const p of parts)
      rows.push([
        'Bench',
        p.name,
        p.type,
        p.mode,
        p.v,
        { V: 'V', I: 'A', D: 'A (Is)', R: 'ohm', C: 'F', L: 'H', M: 'N/A' }[p.type],
        nodes[p.a] || 0,
        nodes[p.b] || 0,
        '',
        '',
        '',
      ])
    const quote = (v) =>
      '"' +
      String(v ?? '')
        .replace(/^([\s]*[=+@-])/, "'$1")
        .replaceAll('"', '""') +
      '"'
    download('flighttrace-components.csv', rows.map((row) => row.map(quote).join(',')).join('\n'))
  })
  let lines
  function diagram() {
    const box = $('wiringMap')
    box.replaceChildren()
    let parsed
    try {
      parsed = Circuit.parse(lines.join('\n'))
    } catch (e) {
      box.textContent = e.message
      return
    }
    const { nodes, parts } = parsed
    const names = [...nodes, '0']
    function shape(tag, attrs, parent = svg) {
      const item = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [k, v] of Object.entries(attrs)) item.setAttribute(k, v)
      parent.append(item)
      return item
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const width = Math.max(480, 160 + parts.length * 108),
      height = names.length * 72 + 22
    svg.setAttribute('width', width)
    svg.setAttribute('height', height)
    svg.setAttribute('aria-label', 'Connectivity diagram. Dots indicate connected nodes.')
    box.append(svg)
    const at = (i) => 24 + 72 * (i < 0 ? nodes.length : i)
    names.forEach((name, i) => {
      const y = at(i)
      shape('path', { d: 'M132 ' + y + 'H' + (width - 18), stroke: '#5f5f5f' })
      shape('text', { x: 9, y: y + 4, fill: '#c5c5c5' }).textContent =
        name === '0' ? '0 · GND' : name
    })
    parts.forEach((p, i) => {
      const x = 170 + 108 * i,
        ya = at(p.a),
        yb = at(p.b),
        dir = Math.sign(yb - ya),
        cy = ya + dir * 36
      const g = shape('g', {
        stroke: '#e0e0e0',
        fill: 'none',
        'stroke-width': 1.6,
        tabindex: 0,
        role: 'button',
        'aria-label': 'Edit ' + p.name,
      })
      g.onclick = () => document.querySelectorAll('.branchRow')[i]?.querySelector('input')?.focus()
      g.onkeydown = (e) => {
        if (e.key === 'Enter') g.onclick()
      }
      for (const y of [ya, yb]) shape('circle', { cx: x, cy: y, r: 3, fill: '#c7c7c7' }, g)
      shape(
        'path',
        {
          d:
            'M' + x + ' ' + ya + 'V' + (cy - dir * 12) + 'M' + x + ' ' + yb + 'V' + (cy + dir * 12),
        },
        g
      )
      const symbol = shape('g', { transform: 'translate(' + x + ' ' + cy + ')' }, g)
      if (p.type === 'R') shape('rect', { x: -5, y: -12, width: 10, height: 24 }, symbol)
      else if (p.type === 'C')
        shape('path', { d: 'M0 -12V-3 M-10 -3H10 M-10 3H10 M0 3V12' }, symbol)
      else if (p.type === 'L') shape('path', { d: 'M0 -12 q12 4 0 8 q12 4 0 8 q12 4 0 8' }, symbol)
      else if (p.type === 'D')
        // Triangle from the anode, bar at the cathode. The anode is the first node.
        shape(
          'path',
          {
            d:
              'M-8 ' +
              -dir * 7 +
              'H8L0 ' +
              dir * 7 +
              'Z M-8 ' +
              dir * 7 +
              'H8 M0 ' +
              -dir * 12 +
              'V' +
              -dir * 7 +
              ' M0 ' +
              dir * 7 +
              'V' +
              dir * 12,
          },
          symbol
        )
      else {
        shape('circle', { cx: 0, cy: 0, r: 12 }, symbol)
        shape(
          'text',
          { x: 0, y: 4, 'text-anchor': 'middle', stroke: 'none', fill: '#fff' },
          symbol
        ).textContent = p.type
      }
      shape('text', { x: -15, y: -dir * 17, fill: '#c7c7c7', stroke: 'none' }, symbol).textContent =
        '+'
      shape('text', { x: 17, y: -2, fill: '#fff', stroke: 'none' }, symbol).textContent = p.name
      shape('text', { x: 17, y: 13, fill: '#bcbcbc', stroke: 'none' }, symbol).textContent =
        p.type === 'D'
          ? 'IS ' + p.v.toExponential(1) + ' A, N ' + Number(p.n.toPrecision(3))
          : Number(p.v.toPrecision(4)) +
            { R: ' Ω', C: ' F', M: ' N/A', I: ' A', V: ' V', L: ' H' }[p.type]
    })
  }
  function render() {
    diagram()
    const box = $('branchList')
    box.replaceChildren()
    for (const [i, raw] of lines.entries()) {
      if (!raw.trim() || raw.trim().startsWith('*') || raw.trim().startsWith('//')) continue
      const [name, a, b, ...value] = raw.split('//')[0].trim().split(/\s+/)
      const row = add(box, 'div')
      row.className = 'branchRow'
      const edits = []
      const field = (label, v) => {
        const input = add(add(row, 'label', label), 'input')
        input.value = v || ''
        edits.push(input)
        input.oninput = () => {
          lines[i] =
            edits.map((e) => e.value.trim()).join(' ') +
            (raw.includes('//') ? ' ' + raw.slice(raw.indexOf('//')) : '')
          note.textContent = 'Modified · test to recalculate'
          symbol.textContent = glyph(edits[0].value)
          diagram()
        }
      }
      const glyph = (s) =>
        ({ V: '─(±)─', I: '─(→)─', D: '─▷|─', M: '─(M)─', L: '─∩∩∩─', C: '─┤├─', R: '─[ R ]─' })[
          s[0]
        ] || '?'
      field('Part', name)
      field('+ node', a)
      const symbol = add(row, 'code', glyph(name))
      field('− node', b)
      field('Value / drive', value.join(' '))
      add(row, 'button', 'Remove').onclick = () => {
        lines.splice(i, 1)
        note.textContent = 'Removed · test to recalculate'
        render()
      }
    }
  }
  $('schematic').onclick = () => {
    lines = Lab.save().net.split('\n')
    render()
    note.textContent = ''
    wire.showModal()
  }
  $('closeWire').onclick = () => wire.close()
  $('newBranch').onclick = () => {
    const type = $('addType').value
    let i = 1
    while (lines.some((x) => x.trim().split(/\s+/)[0] === type + i)) i++
    lines.push(
      type + i + ' out 0 ' + { R: '1k', C: '1u', L: '1m', V: '5', I: '1m', D: '1p', M: '8' }[type]
    )
    render()
    note.textContent = 'Connect the new branch before testing.'
  }
  function draft() {
    return { ...Lab.save(), net: lines.join('\n') }
  }
  function test(apply) {
    try {
      const cfg = draft(),
        r = Circuit.run(cfg)
      note.textContent =
        r.rows.length +
        ' samples · Final branch currents · ' +
        r.parts
          .map((p) => p.name + ' ' + r.rows.at(-1)['i_' + p.name].toPrecision(4) + ' A')
          .join('   /   ')
      if (apply) {
        Lab.restore(cfg)
        wire.close()
        Lab.open()
      }
    } catch (e) {
      note.textContent = e.message
    }
  }
  $('testWire').onclick = () => test(false)
  $('keepWire').onclick = () => test(true)
  $('compareMeasure').onclick = () => $('measureFile').click()
  $('measureFile').onchange = async (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      if (f.size > 16000000) throw Error('Select a measurement under 16 MB.')
      const cfg = draft(),
        r = Circuit.run(cfg),
        names = Object.keys(r.rows[0]).filter(
          (k) => /^[iv]_/.test(k) || (r.motor && ['x', 'velocity', 'current'].includes(k))
        )
      const sim = Flight.csv(
        [
          'time_s,' + names.join(','),
          ...r.rows.map((row) => [row.t, ...names.map((k) => row[k])].join(',')),
        ].join('\n')
      )
      const measured = Flight.csv(await f.text())
      if (measured.signals['Current · A'] && r.motor)
        measured.signals['CSV · current'] = measured.signals['Current · A']
      const diff = Diagnostics.compare(sim, measured)
      if (cfg.net !== draft().net) throw Error('Circuit changed. Repeat comparison.')
      note.textContent = diff.length
        ? 'Measured minus simulated · first samples aligned · ' +
          diff
            .map(
              (x) =>
                x.channel +
                ' · ' +
                x.n +
                ' pairs · bias ' +
                x.bias.toPrecision(4) +
                ' · RMSE ' +
                x.rmse.toPrecision(4)
            )
            .join(' / ')
        : 'Include time_s and one matching SI header such as ' + names.join(', ')
    } catch (err) {
      note.textContent = err.message
    }
  }
  $('spice').onclick = () => {
    try {
      download('flighttrace.cir', Circuit.spice(draft()))
      note.textContent =
        'Exported SI values. Check initialization and integration in the external solver.'
    } catch (e) {
      note.textContent = e.message
    }
  }
})()
