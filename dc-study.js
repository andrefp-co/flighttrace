'use strict'
// E01 is a projection of the accessory solver. Loads are constant-power demands,
// not resistors or an inferred secondary voltage.
const DCStudy = (() => {
  const desk = $('powerDesk'),
    signal = $('busSignal'),
    slider = $('dcIndex')
  const fields = $('busFields'),
    svg = $('dcSvg')
  let data = [],
    settings,
    bands,
    starts,
    selection = null,
    track = null
  const fixed = (v, unit, digits = 3) => v.toFixed(digits) + ' ' + unit
  const watts = (v) => fixed(v, 'W')
  const volts = (v) => fixed(v, 'V')
  const group = (title, list) => {
    add(fields, 'h2', title)
    for (const input of list) fields.append(input.parentElement)
  }
  group('BT1   Primary source', [
    profile,
    busInputs.volts,
    busInputs.ah,
    charge,
    busInputs.resistance,
  ])
  group('Feeder and converter', [harness, busInputs.efficiency])
  group('Base loads', [busInputs.computer, busInputs.sensors, busInputs.radio, busInputs.servos])
  group('Monitor thresholds', [busInputs.limit, busInputs.threshold])
  for (const [key, label] of Object.entries({
    servo_w: 'Servos · W',
    boards_w: 'Board demand · W',
    cut_w: 'Disconnected · W',
    computer: 'Computer · W',
    sensors: 'Sensors · W',
    radio: 'Radio · W',
    margin_a: 'Current margin · A',
    margin_v: 'Voltage margin · V',
    source_w: 'Source · W',
  }))
    signal.add(new Option(label, key))
  const parts = [
    ['computer', 'A1', 'Computer'],
    ['sensors', 'A2', 'Sensors'],
    ['radio', 'A3', 'Radio'],
    ['servo_w', 'M1', 'Servos'],
    ['boards_w', 'X1', 'PCB feeds'],
  ]
  const probe = (key, title, body) =>
    `<g role="button" tabindex="0" aria-label="${title}" data-probe="${key}"><title>${title}</title>${body}</g>`
  const pin = (x, id, key) =>
    probe(
      key,
      'Probe ' + id,
      `<path d="M${x} 172v-58"/><circle cx="${x}" cy="110" r="5"/><circle class="dot" cx="${x}" cy="172" r="4"/>
    <text x="${x}" y="73">${id}</text><text x="${x}" y="94" id="dc_${key}"/>`
    )
  const resistor = (x, id, key) =>
    probe(
      key,
      'Inspect ' + id,
      `<rect x="${x - 31}" y="161" width="62" height="22"/><text x="${x}" y="148">${id}</text>
      <text x="${x}" y="207" id="dc_${id}"/><text x="${x}" y="231" id="dc_${key}"/>`
    )
  svg.innerHTML = `
    <path d="M69 230V172H541V50H602 M541 172V338H602"/>
    ${probe(
      'ocv_v',
      'Inspect active source',
      `
      <path class="symbol" d="M44 230h50M55 240h28M44 250h50M55 260h28"/>
      <path d="M69 260v46m-17 0h34m-28 6h22m-16 6h10"/>
      <text x="35" y="221">+</text><text x="69" y="201" id="dcSupply"/>
      <text x="69" y="346" id="dc_ocv_v"/>`
    )}
    ${resistor(151, 'R1', 'pack_loss_w')}${pin(217, 'TP1', 'pack_v')}
    ${resistor(282, 'R2', 'harness_loss_w')}${pin(348, 'TP2', 'bus_v')}
    ${probe(
      'converter_loss_w',
      'Inspect converter loss',
      `
      <rect x="404" y="124" width="99" height="96"/>
      <path class="symbol" d="M404 220l99-96M419 147h30m-30 6h30m10 38h30m-30 6h30"/>
      <text x="454" y="110">U1</text><text x="454" y="246" id="dcEfficiency"/>
      <text x="454" y="268" id="dc_converter_loss_w"/>`
    )}
    ${probe('current', 'Probe feeder current', `<path d="M159 289H326l-10 -6m10 6l-10 6"/><text x="242" y="279" id="dc_current"/>`)}
    <text x="241" y="346" id="dcFeed"/>
    ${parts
      .map(([key, id, name], i) => {
        const y = 50 + 72 * i
        return probe(
          key,
          'Inspect ' + name,
          `<g transform="translate(0 ${y})">
        <path d="M541 0h61"/><circle class="dot" cx="541" cy="0" r="3.7"/>
        <rect x="602" y="-21" width="221" height="42"/>
        <text x="574" y="-10">${id}</text><text x="614" text-anchor="start" y="5">${name}</text>
        <text x="811" text-anchor="end" y="5" id="dc_${key}"/></g>`
        )
      })
      .join('')}`
  const bindings = {
    ocv_v: busInputs.volts,
    pack_loss_w: busInputs.resistance,
    harness_loss_w: harness,
    converter_loss_w: busInputs.efficiency,
    current: busInputs.limit,
    bus_v: busInputs.threshold,
    computer: busInputs.computer,
    sensors: busInputs.sensors,
    radio: busInputs.radio,
    servo_w: busInputs.servos,
  }
  for (const node of svg.querySelectorAll('[data-probe]')) {
    node.onclick = () => {
      if (!data.length) return
      signal.value = node.dataset.probe
      inspect()
      const input = bindings[signal.value]
      if (
        input &&
        !(data[+slider.value].on_backup && ['ocv_v', 'pack_loss_w'].includes(signal.value))
      )
        input.focus({ preventScroll: true })
      if (signal.value === 'boards_w') $('boardBudget').scrollIntoView({ block: 'nearest' })
    }
    node.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        node.onclick()
      }
    }
  }
  function values(id, items) {
    const el = $(id)
    el.replaceChildren()
    for (const [label, value, bad] of items) {
      const line = add(el, 'div', label)
      const val = add(line, 'strong', value)
      if (bad) val.dataset.state = 'error'
    }
  }
  function inspect() {
    if (!data.length) return
    const i = +slider.value,
      r = data[i],
      b = settings,
      k = signal.value
    selection = r.t
    const source = r.on_backup ? b.backup : b
    $('dcSupply').textContent = r.on_backup ? 'BT2' : 'BT1'
    $('dc_R1').textContent = source.resistance + ' mΩ'
    $('dc_R2').textContent = b.harness + ' mΩ'
    $('dcEfficiency').textContent = b.efficiency + ' %'
    $('dcFeed').textContent = r.online
      ? 'ΔV cable   ' + volts(r.harness_drop_v)
      : 'No supply solution'
    for (const node of svg.querySelectorAll('[data-probe]')) {
      const key = node.dataset.probe
      node.setAttribute('aria-pressed', key === k)
      $('dc_' + key).textContent = key.endsWith('_v')
        ? volts(r[key])
        : key === 'current'
          ? fixed(r.current, 'A')
          : watts(r[key])
    }
    $('tests').textContent = 'Monitor outputs at ' + fixed(r.t, 's', 2)
    $('outputs').textContent = Object.entries(r.values)
      .map(([name, value]) => name + '   ' + sig(value))
      .join('\n')
    $('dcTime').textContent = fixed(r.t, 's', 2)
    $('dcCount').textContent = i + 1 + ' / ' + data.length
    $('dcValue').textContent =
      r[k].toFixed(4) + ' ' + (signal.selectedOptions[0].textContent.split(' · ')[1] || '')
    values('dcPoint', [
      [
        'Source',
        (r.on_backup ? 'BT2' : 'BT1') + (r.online ? ' / online' : ' / offline'),
        !r.online,
      ],
      ['Pack terminals', volts(r.pack_v)],
      ['DC input', volts(r.bus_v)],
      ['Feeder current', fixed(r.current, 'A')],
      ['Current margin', fixed(r.margin_a, 'A'), r.margin_a < 0],
      ['Voltage margin', volts(r.margin_v), r.margin_v < 0],
      ['Charge', fixed(r.soc_pct, '%', 2)],
      ['Monitor', r.warning ? 'Flagged' : 'Clear', r.warning],
    ])
    values('balance', [
      ['Source power', watts(r.source_w)],
      ['Pack loss', watts(r.pack_loss_w)],
      ['Harness loss', watts(r.harness_loss_w)],
      ['Converter loss', watts(r.converter_loss_w)],
      ['Branch loss', watts(r.branch_loss_w)],
      ['Delivered', watts(r.delivered_w)],
      ['Unserved', watts(r.unserved_w), r.unserved_w > 0],
    ])
    plotData('powerGraph', data, k, {
      label: signal.selectedOptions[0].textContent,
      bands,
      mark: r.t,
      limits: {
        current: [{ value: b.limit, label: 'Limit ' + b.limit + ' A', side: 'above' }],
        bus_v: [{ value: b.threshold, label: 'Minimum ' + b.threshold + ' V', side: 'below' }],
      }[k],
    })
  }
  function jump(i) {
    if (!data.length) return
    slider.value = i
    inspect()
  }
  function extreme(key, sign) {
    return data.reduce((best, r, i) => (sign * r[key] > sign * data[best][key] ? i : best), 0)
  }
  function report() {
    const box = $('dcReport')
    box.replaceChildren()
    const heading = add(box, 'div')
    heading.className = 'dcHead'
    add(heading, 'b', 'Energy and load analysis')
    const summary = []
    add(heading, 'button', 'Energy CSV').onclick = () =>
      downloadText('load-study.csv', csvText(summary))
    add(box, 'p', 'Power held from each sample to the next. Select a row to inspect its peak.')
    const table = add(box, 'table')
    const head = add(table, 'tr')
    for (const title of ['Channel', 'Peak W', 'At s', 'Mean W', 'Wh']) add(head, 'th', title)
    const span = data.at(-1).t - data[0].t
    for (const [key, label] of [
      ...parts.map(([k, , n]) => [k, n]),
      ['demand_w', 'Total demand'],
      ['delivered_w', 'Delivered'],
      ['unserved_w', 'Unserved'],
      ['pack_loss_w', 'Pack loss'],
      ['harness_loss_w', 'Harness loss'],
      ['converter_loss_w', 'Converter loss'],
      ['branch_loss_w', 'Branch loss'],
      ['source_w', 'Source power'],
    ]) {
      const i = extreme(key, 1)
      let energy = 0
      for (let n = 1; n < data.length; n++) energy += data[n - 1][key] * (data[n].t - data[n - 1].t)
      summary.push({
        channel: key,
        peak_w: data[i][key],
        peak_t_s: data[i].t,
        mean_w: span ? energy / span : '',
        energy_wh: energy / 3600,
      })
      const row = add(table, 'tr')
      add(add(row, 'td'), 'button', label).onclick = () => {
        signal.value = key
        jump(i)
      }
      for (const val of [
        data[i][key].toFixed(3),
        data[i].t.toFixed(2),
        span ? (energy / span).toFixed(3) : 'N/A',
        (energy / 3600).toFixed(5),
      ])
        add(row, 'td', val)
    }
    add(
      box,
      'p',
      'Demand includes disconnected loads. Source power includes pack, cable, conversion and branch losses.'
    )
  }
  function load(samples, b) {
    if (!samples.length) throw Error('No recorded samples')
    settings = b
    data = samples.map((r) => ({
      ...r,
      computer: b.computer,
      sensors: b.sensors,
      radio: b.radio,
      margin_a: b.limit - r.current,
      margin_v: r.bus_v - b.threshold,
      source_w: r.ocv_v * r.current,
      warning: r.values.warning,
    }))
    bands = flaggedSpans(data)
    starts = []
    data.forEach((r, i) => {
      if (r.warning && !data[i - 1]?.warning) starts.push(i)
    })
    $('dcNext').disabled = !starts.length
    $('dcCompare').disabled = false
    slider.max = data.length - 1
    const change = data.find((r) => r.on_backup)
    $('wiringDrop').textContent =
      (change ? 'Backup from ' + change.t.toFixed(2) + ' s   /   ' : '') +
      'R1  Pack resistance    ·    R2  Harness loop    ·    U1  Converter    ·    Loads show demand'
    svg.style.visibility = ''
    slider.disabled = false
    report()
    jump(
      selection == null || track !== rows
        ? extreme('current', 1)
        : data.indexOf(nearest(data, selection))
    )
    track = rows
  }
  function clear() {
    data = []
    svg.style.visibility = 'hidden'
    $('dcCompare').disabled = true
    $('tests').textContent = 'No current results'
    slider.disabled = $('dcNext').disabled = true
    for (const id of [
      'dcPoint',
      'balance',
      'readouts',
      'dcTime',
      'dcValue',
      'dcCount',
      'dcReport',
      'wiringDrop',
      'outputs',
    ])
      $(id).replaceChildren()
    Plot.state('powerGraph').args = null
    canvas('powerGraph')
  }
  function monitor(open) {
    desk.querySelector('.firmware').hidden = !open
    $('dcInspection').hidden = open
    $('dcFirmware').setAttribute('aria-pressed', open)
    if (open && innerWidth <= 1050)
      desk.querySelector('.firmware').scrollIntoView({ block: 'nearest' })
    inspect()
  }
  $('dcFirmware').onclick = () => monitor(desk.querySelector('.firmware').hidden)
  for (const id of ['dcView', 'dcLedger'])
    $(id).onclick = () => {
      $('dcSheet').hidden = id !== 'dcView'
      $('dcReport').hidden = id !== 'dcLedger'
      for (const k of ['dcView', 'dcLedger']) $(k).setAttribute('aria-pressed', k === id)
    }
  $('dcCircuit').onclick = () => {
    $('labTab').click()
    $('schematic').click()
  }
  $('dcMin').onclick = () => jump(extreme(signal.value, -1))
  $('dcMax').onclick = () => jump(extreme(signal.value, 1))
  $('dcNext').onclick = () => jump(starts.find((n) => n > +slider.value) ?? starts[0])
  signal.onchange = slider.oninput = inspect
  $('powerGraph').onclick = (e) => {
    if (!data.length || e.shiftKey) return
    const ratio = clamp(
      (e.offsetX - chartLeft) / (e.target.clientWidth - chartLeft - chartRight),
      0,
      1
    )
    jump(data.indexOf(nearest(data, data[0].t + ratio * (data.at(-1).t - data[0].t))))
  }
  // Use the same copper model as PCB feeds. Repeat the whole pack simulation
  // because a different feeder changes current and charge at subsequent samples.
  function compare() {
    const box = $('dcComparison')
    box.replaceChildren()
    $('dcApply').disabled = true
    try {
      if (!data.length) throw Error('Recalculate the bus first.')
      const cfg = {
        ...Distribution.defaults,
        route: 'manual',
        gauge: $('dcGauge').valueAsNumber,
        length: $('dcLength').valueAsNumber,
        ambient: $('dcTemp').valueAsNumber,
        contact: $('dcContact').valueAsNumber,
      }
      const loop = Number((1000 * Distribution.solve(cfg, 0).ohm).toFixed(5))
      if (loop > 5000) throw Error('Loop exceeds the 5000 mΩ model range.')
      const trial = Compute.circuit({ ...settings, harness: loop }, rows, $('firmware').value).data
      const table = add(box, 'table')
      const header = add(table, 'tr')
      for (const name of ['Run results', 'Existing', 'Trial', 'Change']) add(header, 'th', name)
      function line(title, a, b, digits = 3) {
        const row = add(table, 'tr')
        add(row, 'th', title)
        for (const n of [a, b]) add(row, 'td', n.toFixed(digits))
        const delta = +(b - a).toFixed(digits)
        add(row, 'td', (delta > 0 ? '+' : '') + delta.toFixed(digits))
      }
      line('Loop · mΩ', settings.harness, loop)
      for (const [label, read, digits] of [
        ['Peak current · A', (d) => d.reduce((a, r) => Math.max(a, r.current), 0)],
        ['Minimum bus · V', (d) => d.reduce((a, r) => Math.min(a, r.bus_v), Infinity)],
        ['Peak drop · V', (d) => d.reduce((a, r) => Math.max(a, r.harness_drop_v), 0)],
        ['Peak loss · W', (d) => d.reduce((a, r) => Math.max(a, r.harness_loss_w), 0)],
        ['Monitor flags', (d) => d.filter((r) => r.values.warning).length, 0],
        ['Offline samples', (d) => d.filter((r) => !r.online).length, 0],
      ])
        line(label, read(data), read(trial), digits)
      $('dcApply').disabled = false
      return loop
    } catch (e) {
      box.textContent = e.message
    }
  }
  $('dcCompare').onclick = () => {
    compare()
    $('dcCable').showModal()
  }
  $('dcCable').oninput = compare
  $('dcApply').onclick = () => {
    const result = compare()
    if (result == null) return
    harness.value = result
    signal.value = 'harness_drop_v'
    harness.dispatchEvent(new Event('input', { bubbles: true }))
    $('dcCable').close()
    jump(extreme('harness_drop_v', 1))
  }
  return { load, clear, monitor }
})()
