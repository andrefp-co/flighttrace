'use strict'
const Lab = (() => {
  const fields = {},
    cursor = $('cursorLab'),
    probe = $('probe')
  const traces = new Set()
  $('wave').insertAdjacentHTML('afterend', '<div id="waveTraces" class="traces"></div>')
  let result,
    frame,
    range,
    links = []
  const fmt = (x) => sig(x)
  const unit = (k) =>
    k.startsWith('i_')
      ? 'A'
      : k.startsWith('v_')
        ? 'V'
        : {
            current: 'A',
            velocity: 'm/s',
            x: 'm',
            source_w: 'W',
            energy_j: 'J',
            mass: 'kg',
            t: 's',
          }[k] || 'ratio'
  for (const [k, label] of Object.entries({
    duration: 'Duration · s',
    steps: 'Steps',
    mass: 'Load · kg',
    friction: 'Damping · N s/m',
    spring: 'Spring · N/m',
  })) {
    const el = (fields[k] = add(add($('loadSettings'), 'label', label), 'input'))
    el.type = 'number'
    el.step = k === 'steps' ? 1 : 'any'
  }
  function save() {
    return {
      ...(fields.mass.disabled ? { linkedMass: true } : {}),
      net: $('net').value,
      code: $('controller').value,
      ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, Number(v.value)])),
    }
  }
  function validate(cfg) {
    for (const k of ['net', 'code'])
      if (typeof cfg[k] !== 'string' || cfg[k].length > 4096) throw Error('Invalid Bench text')
    for (const k of Object.keys(fields))
      if (!Number.isFinite(cfg[k])) throw Error('Invalid Bench setting')
  }
  function stop() {
    cancelAnimationFrame(frame)
    frame = 0
    $('playLab').textContent = 'Play'
  }
  function clear() {
    stop()
    result = null
    $('traceCSV').disabled = $('analyze').disabled = cursor.disabled = $('playLab').disabled = true
    for (const id of ['solver', 'stamp', 'reading', 'branchLab', 'extrema', 'probe', 'waveTraces'])
      $(id).replaceChildren()
    canvas('motion')
    canvas('wave')
    status('solver', 'Edited · run to recalculate', 'warn')
    $('solve').dataset.stale = 'true'
  }
  function restore(cfg = Circuit.presets.stage) {
    validate(cfg)
    clear()
    fields.mass.disabled = cfg.linkedMass === true
    $('unlinkMass').hidden = !fields.mass.disabled
    $('net').value = cfg.net
    $('controller').value = cfg.code
    for (const k in fields) fields[k].value = cfg[k]
    $('cases').value =
      Object.keys(Circuit.presets).find((k) => Circuit.presets[k].net === cfg.net) || ''
  }
  function data() {
    if (!result) throw Error('Run a circuit in Bench first.')
    return result.rows
  }
  function update() {
    if (!result) return
    const r = data()[cursor.value],
      k = probe.value
    $('reading').textContent = eng(r[k], unit(k))
    $('stamp').textContent = eng(r.t, 's')
    links.forEach(([b, name]) => (b.textContent = eng(r[name], 'A')))
    const [c, w, h] = canvas('wave')
    const keys = [...probe.options].map((o) => o.value)
    traceChips($('waveTraces'), keys, k, traces, measure)
    graph(c, w, h, [data()], 't', k, 0, data().at(-1).t || 1, r.t, 1, {
      series: extraSeries(keys, k, traces),
    })
    if (!result.motor) return
    const [m, W, H] = canvas('motion'),
      x = 44 + ((W - 88) * (r.x - range.min)) / (range.max - range.min || 1)
    m.fillStyle = '#505050'
    m.fillRect(14, 62, W - 28, 8)
    m.fillStyle = '#999'
    for (let i = 0; i <= 20; i++) m.fillRect(44 + (i * (W - 88)) / 20, 74, 1, i % 5 ? 4 : 9)
    const g = m.createLinearGradient(0, 16, 0, 64)
    for (const [f, color] of [
      [0, '#777'],
      [0.16, '#fff'],
      [0.8, '#aaa'],
      [1, '#555'],
    ])
      g.addColorStop(f, color)
    m.fillStyle = g
    m.fillRect(x - 34, 24, 68, 38)
    m.fillStyle = 'black'
    m.font = '11px monospace'
    m.textAlign = 'center'
    m.fillText(r.mass + ' kg', x, 47)
    m.fillStyle = 'white'
    m.fillText(eng(r.x, 'm') + '   /   ' + eng(r.velocity, 'm/s'), W / 2, 101)
  }
  function measure() {
    const k = probe.value,
      values = data().map((r) => r[k])
    metrics('extrema', [
      ['Minimum', eng(Math.min(...values), unit(k))],
      ['Maximum', eng(Math.max(...values), unit(k))],
      ['Final', eng(values.at(-1), unit(k))],
    ])
    update()
  }
  function run(dc = false) {
    const key = probe.value
    clear()
    try {
      result = Circuit.run(save(), dc)
      const { motor, parts, nodes, rows, dt } = result
      $('motion').hidden = !motor
      status(
        'solver',
        (dc ? 'DC operating point' : rows.length + ' samples · Δt ' + eng(dt, 's')) +
          ' · ' +
          nodes.length +
          ' nodes',
        'ok'
      )
      window.MoveCoach?.queue('Bench', {
        samples: rows.length,
        nodes: nodes.length,
        step: dc ? null : dt,
      })
      delete $('solve').dataset.stale
      for (const k of Object.keys(rows[0])) {
        if (k === 't' || (!motor && ['x', 'velocity', 'current', 'mass'].includes(k))) continue
        probe.add(new Option(k + '  /  ' + unit(k), k))
      }
      probe.value =
        Object.hasOwn(rows[0], key) && [...probe.options].some((o) => o.value === key)
          ? key
          : motor
            ? 'x'
            : 'v_' + nodes.at(-1)
      links = parts.map((d) => {
        const b = add(
          $('branchLab'),
          'button',
          d.name + '   ' + (nodes[d.a] || 0) + ' → ' + (nodes[d.b] || 0)
        )
        b.onclick = () => {
          probe.value = 'i_' + d.name
          measure()
        }
        return [add(b, 'strong'), 'i_' + d.name]
      })
      const xs = rows.map((r) => r.x)
      range = { min: Math.min(0, ...xs), max: Math.max(0, ...xs) }
      cursor.max = rows.length - 1
      cursor.value = cursor.max
      cursor.disabled = $('playLab').disabled = dc
      $('traceCSV').disabled = $('analyze').disabled = false
      measure()
    } catch (e) {
      clear()
      status('solver', e.message, 'error', e.errors)
    }
  }
  $('solve').onclick = () => run()
  $('dc').onclick = () => run(true)
  $('cases').onchange = (e) => {
    restore(Circuit.presets[e.target.value])
    run()
  }
  for (const el of [$('net'), $('controller'), ...Object.values(fields)])
    el.oninput = () => {
      clear()
      $('cases').value = ''
    }
  for (const [k, val] of Object.entries({
    V: '5',
    I: '1m',
    R: '1k',
    C: '10u',
    L: '1m',
    M: '8',
  })) {
    add($('partsBar'), 'button', '+ ' + k).onclick = () => {
      const el = $('net')
      let i = 1
      while (el.value.includes(k + i + ' ')) i++
      el.value += '\n' + k + i + ' out 0 ' + val
      el.focus()
      el.setSelectionRange(el.value.length - val.length - 6, el.value.length)
      el.oninput()
    }
  }
  // Library diodes arrive with their model values and the annotation that names the part.
  add($('partsBar'), 'button', '+ D').onclick = (e) => {
    const box = e.target.getBoundingClientRect()
    ContextMenu.show(
      box.left,
      box.bottom + 2,
      Object.entries(Ecad.library.diodes).map(([name, d]) => ({
        label: name + ' · ' + d.text,
        run() {
          const el = $('net')
          let i = 1
          while (el.value.includes('D' + i + ' ')) i++
          el.value += '\nD' + i + ' in out ' + Ecad.library.lines[name]
          el.focus()
          el.oninput()
        },
      }))
    )
  }
  // Exports use the solved run when there is one, so ratings are checked against real stress.
  const ecadPlan = () => Ecad.plan(save(), result)
  function ecadSummary(plan) {
    const flagged = plan.issues.filter((i) => i.status === 'over' || i.status === 'select')
    return (
      plan.parts.length +
      ' parts. ' +
      (plan.checked ? '' : 'Ratings not checked: run the circuit first. ') +
      (flagged.length
        ? flagged.map((i) => i.ref + ': ' + i.text).join(' ')
        : plan.checked
          ? 'Every library part is inside its derated rating for this run.'
          : '')
    )
  }
  $('ecad').onclick = (e) => {
    const box = e.target.getBoundingClientRect()
    const guard = (work) => () => {
      try {
        const plan = ecadPlan()
        work(plan)
        status(
          'solver',
          ecadSummary(plan),
          plan.issues.some((i) => i.status === 'over') ? 'warn' : plan.checked ? 'ok' : ''
        )
      } catch (err) {
        status('solver', err.message, 'error')
      }
    }
    ContextMenu.show(box.left, box.bottom + 2, [
      { label: 'Check part ratings', run: guard(() => {}) },
      {
        label: 'Tolerance corners for ' + (probe.value || 'the selected signal'),
        disabled: !result,
        run() {
          try {
            const dc = result.rows.length === 1,
              t = Ecad.tolerance(save(), probe.value, dc),
              u = unit(probe.value),
              band = ([lo, hi]) => fmt(lo) + ' to ' + fmt(hi) + ' ' + u
            status(
              'solver',
              probe.value +
                ' with ' +
                t.varied.map((v) => v.ref + ' ±' + v.percent + '%').join(', ') +
                ' · ' +
                t.method +
                ', ' +
                t.runs +
                ' runs. Final ' +
                fmt(t.nominal.final) +
                ' ' +
                u +
                ' nominal, ' +
                band(t.span.final) +
                (dc ? '' : '. Peak ' + band(t.span.max)) +
                '. Tolerances are the library class values, not a measured spread.',
              'ok'
            )
          } catch (err) {
            status('solver', err.message, 'error')
          }
        },
      },
      null,
      {
        label: 'KiCad netlist (.net)',
        run: guard((plan) =>
          downloadText(
            'bench.net',
            Ecad.kicad(plan, { date: new Date().toISOString().slice(0, 10) })
          )
        ),
      },
      {
        label: 'Bill of materials (.csv)',
        run: guard((plan) => downloadText('bench-bom.csv', Ecad.bom(plan))),
      },
      {
        label: 'SPICE deck (.cir)',
        run: guard(() => downloadText('bench.cir', Circuit.spice(save()))),
      },
    ])
  }
  probe.onchange = measure
  cursor.oninput = () => {
    stop()
    update()
  }
  $('playLab').onclick = () => {
    if (frame) return stop()
    const start = performance.now(),
      duration = Math.max(1200, data().at(-1).t * 1000)
    function tick(now) {
      if (mode !== 'lab') return stop()
      cursor.value = Math.min(1, (now - start) / duration) * cursor.max
      update()
      if (+cursor.value >= +cursor.max) stop()
      else frame = requestAnimationFrame(tick)
    }
    $('playLab').textContent = 'Pause'
    frame = requestAnimationFrame(tick)
  }
  $('wave').onclick = (e) => {
    cursor.value =
      (cursor.max * (e.offsetX - chartLeft)) / (e.target.clientWidth - chartLeft - chartRight)
    cursor.oninput()
  }
  $('traceCSV').onclick = () =>
    downloadText('bench.csv', [Object.keys(data()[0]), ...data().map(Object.values)].join('\n'))
  $('analyze').onclick = () => {
    $('dataset').selectedIndex = 3
    $('dataset').onchange()
    desk('code')
  }
  $('labTab').onclick = () => desk('lab')
  window.addEventListener('resize', () => {
    if (mode === 'lab') update()
  })
  $('unlinkMass').onclick = () => {
    fields.mass.disabled = false
    $('unlinkMass').hidden = true
  }
  restore()
  return {
    syncMass(m) {
      if (fields.mass.disabled && Number(fields.mass.value) !== m) {
        fields.mass.value = m
        clear()
      }
    },
    save,
    restore,
    validate,
    data,
    result: () => result,
    unit,
    open: () => (result ? update() : run()),
    payload: (m, linked = false) => {
      fields.mass.disabled = linked
      $('unlinkMass').hidden = !linked
      fields.mass.value = m
      run()
      if (result && !result.motor)
        $('solver').textContent = 'Load stored. Add an M branch to simulate motion.'
    },
  }
})()
$('relief').onclick = () => {
  $('relief').textContent = Scenery.toggle() ? 'Relief' : 'Aerial'
  dirty = true
}
$('uhd').onclick = () => {
  const el = document.createElement('canvas'),
    b = $('uhd')
  el.width = 3840
  el.height = 2160
  const c = el.getContext('2d'),
    name = 'swort-' + mode + '-3840x2160.png'
  try {
    if (mode === 'model') Designer.paint(el)
    else if (mode === 'fly') {
      drawFlight(c, 3840, 2160, true)
      if (view <= 2) {
        c.fillStyle = '#0009'
        c.fillRect(0, 2100, 820, 60)
        c.fillStyle = 'white'
        c.font = '24px monospace'
        c.fillText(
          'Teton Range  /  Mapzen' +
            (Scenery.available() ? '  /  USDA, USGS The National Map' : ''),
          20,
          2140
        )
      }
    } else {
      const data =
        mode === 'lab'
          ? Lab.data()
          : mode === 'code'
            ? output
            : power?.data.map((r) => ({ ...r, warning: r.values.warning }))
      const key = $(mode === 'lab' ? 'probe' : mode === 'code' ? 'derived' : 'busSignal').value
      if (!data?.length || !Number.isFinite(data[0][key]))
        throw Error('Run a valid analysis first.')
      c.scale(3, 3)
      c.fillStyle = '#111'
      c.fillRect(0, 0, 1280, 720)
      c.fillStyle = 'white'
      c.font = '18px monospace'
      const mark = $('swPrint')
      if (mark.naturalWidth) c.drawImage(mark, 46, 31, 100, 20)
      c.fillText('/   ' + key + '    ·    ' + data.length + ' samples', 164, 48)
      c.translate(16, 75)
      graph(c, 1248, 620, [data], 't', key, 0, data.at(-1).t || 1, null)
      if (data.length === 1) c.fillText(String(data[0][key]), 200, 300)
    }
    b.disabled = true
    el.toBlob((blob) => {
      b.disabled = false
      if (!blob) return alert('PNG encoding failed')
      const a = document.createElement('a')
      a.download = name
      a.href = URL.createObjectURL(blob)
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    }, 'image/png')
  } catch (e) {
    alert(e.message)
  }
}
