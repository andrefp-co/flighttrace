'use strict'
const names = {
  volts: 'Full pack · V',
  ah: 'Capacity · Ah',
  resistance: 'Pack resistance · mΩ',
  efficiency: 'Efficiency · %',
  computer: 'Computer · W',
  sensors: 'Sensors · W',
  radio: 'Radio · W',
  servos: 'Servos peak · W',
  limit: 'Current limit · A',
  threshold: 'Low voltage · V',
}
const busInputs = {},
  scripts = [Compute.script, '', '', '']
let mode = 'fly',
  power,
  output,
  external,
  sourceIndex = 0,
  columns,
  worksheet
const sampleNames = {
  t: 'Time · s',
  v: 'True airspeed · m/s',
  h: 'Altitude · m',
  mass: 'Mass · kg',
  bank: 'Bank · deg',
  alpha: 'AoA · deg',
  lift: 'Lift · N',
  drag: 'Drag · N',
  thrust: 'Thrust · N',
  climb: 'Climb · m/s',
  n: 'Load · g',
  q: 'Pressure · Pa',
  soc_pct: 'Charge · %',
  ocv_v: 'Open circuit · V',
  bus_v: 'Bus · V',
  current: 'Bus · A',
  remaining_ah: 'Charge · Ah',
  warning: 'Monitor flag',
}
function downloadText(filename, text) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
function csvText(data) {
  const keys = Object.keys(data[0])
  return [keys.join(','), ...data.map((r) => keys.map((k) => r[k]).join(','))].join('\n')
}
function desk(next) {
  if (next !== 'fly') setRunning(false)
  if (next === 'fly' && ready) Designer.flightStatus()
  mode = next
  $('drawingDesk').hidden = mode !== 'drawing'
  if (mode === 'drawing' && ready) Drawing.open()
  $('sim').hidden = mode !== 'fly'
  $('designer').hidden = mode !== 'model'
  if (mode === 'model' && ready) requestAnimationFrame(() => Designer.open())
  $('bench').hidden = mode === 'drawing' || mode === 'model' || mode === 'fly'
  for (const k of ['power', 'code', 'lab']) $(k + 'Desk').hidden = k !== next
  for (const k of ['drawing', 'model', 'fly', 'power', 'code', 'lab'])
    $(k + 'Tab').setAttribute('aria-pressed', k === mode)
  document.body.classList.toggle('model', mode === 'model')
  $('purpose').textContent = {
    drawing: 'Drawing',
    fly: 'Fly the design and compare recorded runs.',
    model: 'Assembly',
    lab: 'Test circuits and motion.',
    power: 'Size the accessory supply and test monitor logic against the run.',
    code: 'Turn recorded signals into new measurements.',
  }[mode]
  $('scope').textContent =
    mode === 'model'
      ? 'X RIGHT   /   Y FORWARD   /   Z UP'
      : mode === 'fly'
        ? 'LOCAL PROJECT'
        : rows.length + (rows.length === 1 ? ' FLIGHT SAMPLE' : ' FLIGHT SAMPLES')
  $('relief').hidden = mode !== 'fly'
  $('demoRun').hidden = mode === 'lab'
  if (mode === 'lab') {
    $('scope').textContent = ''
    Lab.open()
  }
  if (mode === 'power') testPower()
  if (mode === 'code') loadSource()
  if (
    mode === 'fly' &&
    ready &&
    location.hash !== '#world' &&
    (activeStudio || location.hash === '#flight')
  )
    Scenery.showPhotos()
  $('chartTip').hidden = true
  if (!$('sim').hidden)
    requestAnimationFrame(() => {
      previewSettings()
      dirty = true
    })
}
$('drawingTab').onclick = () => desk('drawing')
$('flyTab').onclick = () => setView(0)
$('modelTab').onclick = () => setView(3)
$('powerTab').onclick = () => desk('power')
$('codeTab').onclick = () => desk('code')
for (const [key, label] of Object.entries(names)) {
  const input = (busInputs[key] = add(add($('busFields'), 'label', label), 'input'))
  const [value, min, max] = Compute.fields[key]
  Object.assign(input, { type: 'number', min, max, step: 'any', value })
  input.oninput = testPower
}
const harness = add(add($('busFields'), 'label', 'Harness loop · mΩ'), 'input')
Object.assign(harness, { id: 'harness', type: 'number', min: 0, max: 5000, step: 'any', value: 0 })
harness.oninput = testPower
const profile = add(add($('busFields'), 'label', 'Pack model'), 'select')
profile.add(new Option('Fixed OCV', 'fixed'))
profile.add(new Option('Li-ion curve', 'li-ion'))
const charge = add(add($('busFields'), 'label', 'Initial charge · %'), 'input')
Object.assign(charge, { type: 'number', min: 0, max: 100, value: 100 })
profile.onchange = charge.oninput = testPower
const standby = {}
for (const [key, title, initial] of [
  ['transfer', 'Transfer · s', 30],
  ['volts', 'Backup · V', 24],
  ['ah', 'Capacity · Ah', 2],
  ['resistance', 'Pack · mΩ', 90],
]) {
  const el = add(add($('standby'), 'label', title), 'input')
  Object.assign(el, { id: 'backup_' + key, type: 'number', step: 'any', value: initial })
  el.oninput = testPower
  standby[key] = { el, initial }
}
$('backupEnable').onchange = testPower
function setBus(b) {
  $('backupEnable').checked = !!b.backup
  for (const [key, { el, initial }] of Object.entries(standby))
    el.value = b.backup ? (b.backup[key] ?? '') : initial
  harness.value = b.harness === null ? '' : (b.harness ?? 0)
  profile.value = b.profile ?? 'fixed'
  charge.value = b.initialPct ?? 100
  for (const k in busInputs) busInputs[k].value = b[k]
}
function busValues(includeBoards = true) {
  return {
    ...(includeBoards ? globalThis.ProjectBoards?.loads() : {}),
    ...Object.fromEntries(Object.entries(busInputs).map(([k, input]) => [k, input.valueAsNumber])),
    ...($('backupEnable').checked
      ? {
          backup: Object.fromEntries(
            Object.entries(standby).map(([key, { el }]) => [key, el.valueAsNumber])
          ),
        }
      : {}),
    harness: harness.valueAsNumber,
    profile: profile.value,
    initialPct: charge.valueAsNumber,
  }
}
$('firmware').value = Compute.firmware
$('editor').value = Compute.script
let processInputs
// Drawing and the full editor start from exactly the same geometry.
function initialDesign(base) {
  const parts = structuredClone(base.assembly || Assembly.initial())
  if (!base.assembly) for (const item of parts) item.mass *= base.mass / 930
  return {
    parts,
    selected: -1,
    params: Object.fromEntries(Object.keys(Aero.defaults).map((k) => [k, base[k]])),
  }
}
function projectState(compact = false) {
  scripts[sourceIndex] = $('editor').value
  const design = Designer.save()
  // Derived PCB triangles are regenerated on restore. Avoid serializing them on every autosave.
  if (compact && globalThis.LayoutDesk?.save())
    for (const part of design?.parts || []) if (part.layoutLink) delete part.shape
  return {
    lab: Lab.save(),
    processInputs,
    review: globalThis.ReviewSettings?.save(),
    design,
    browser: globalThis.BrowserDesk?.save(),
    name: $('projectName').value,
    bus: busValues(false),
    boards: globalThis.ProjectBoards?.save(),
    multilayer: globalThis.LayoutDesk?.save(),
    boardRevision: globalThis.LayoutDesk?.revision(),
    analogLink: globalThis.LayoutDesk?.link(),
    monitor: $('firmware').value,
    scripts,
    draft: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, siInput(k)])),
  }
}
function validateProject(raw) {
  if (raw == null)
    return {
      name: 'Imported flight',
      monitor: Compute.firmware,
      bus: Compute.defaults,
      scripts: [Compute.script, '', ''],
    }
  if (raw.processInputs !== undefined) ProcessLab.solve(raw.processInputs)
  if (raw.boards && !globalThis.ProjectBoards) throw Error('Board editor not loaded.')
  globalThis.ProjectBoards?.validate(raw.boards)
  if (raw.multilayer) Layout.validate(raw.multilayer)
  if (raw.analogLink) {
    const { id, ids } = raw.analogLink
    if (
      !Number.isInteger(id) ||
      !Array.isArray(ids) ||
      ids.length > 24 ||
      !ids.every(
        ([ref, uid]) =>
          typeof ref === 'string' &&
          /^[VRLCD]\w{0,19}$/.test(ref) &&
          typeof uid === 'string' &&
          raw.multilayer?.parts.some((p) => p.uid === uid)
      )
    )
      throw Error('Invalid analog link')
  }
  if (raw.boardRevision) {
    if (
      !raw.multilayer ||
      typeof raw.boardRevision.name !== 'string' ||
      raw.boardRevision.name.length > 64
    )
      throw Error('Invalid board baseline')
    Layout.validate(raw.boardRevision.board)
  }
  // The layout owns package indices. Rebuild older CAD caches for picking.
  if (raw.multilayer && Array.isArray(raw.design?.parts)) {
    const linked = raw.design.parts.filter((part) => part?.layoutLink)
    if (linked.length > 1) throw Error('Multiple CAD parts own the same layout')
    if (linked.length)
      linked[0].shape = Layout.mesh(raw.multilayer, Layout.capacity(raw.design.parts))
  }
  if (raw.design) Designer.validate(raw.design)
  const { name, bus, monitor, scripts, draft } = raw
  if (
    typeof name !== 'string' ||
    name.length > 60 ||
    !Array.isArray(scripts) ||
    ![3, 4].includes(scripts.length) ||
    [monitor, ...scripts].some((v) => typeof v !== 'string' || v.length > 4096)
  )
    throw Error('Invalid project source')
  for (const k in inputs)
    if (typeof draft?.[k] !== 'string' || draft[k].length > 80)
      throw Error('Invalid aircraft editor value')
  for (const k in busInputs)
    if (bus?.[k] !== null && !Number.isFinite(bus?.[k])) throw Error('Invalid electrical value')
  if (bus.harness != null && !Number.isFinite(bus.harness))
    throw Error('Invalid harness resistance')
  if (raw.lab) Lab.validate(raw.lab)
  return raw
}
function restoreProject(data) {
  // A CAD part may point at a board that is no longer in the project. Drop the link.
  const ids = new Set((data.boards?.items || []).map((q) => q.id))
  for (const part of data.design?.parts || [])
    if (part.boardId != null && !ids.has(part.boardId)) {
      delete part.boardId
      delete part.boardStamp
    }
  globalThis.BrowserDesk?.restore(data.browser)
  Designer.restore(data.design)
  processInputs = data.processInputs
  globalThis.LayoutDesk?.restore(data.multilayer, data.boardRevision, data.analogLink)
  $('projectName').value = data.name
  globalThis.ProjectBoards?.restore(data.boards)
  if (
    !data.multilayer &&
    data.boards?.items?.length === 1 &&
    data.boards.items[0].sheet &&
    !data.boards.pendingSheet &&
    !data.design?.parts?.some((p) => p.layoutLink)
  )
    globalThis.LayoutDesk?.migrate()
  setBus(data.bus)
  $('firmware').value = data.monitor
  Lab.restore(data.lab)
  globalThis.ReviewSettings?.restore(data.review)
  if (data.lab?.linkedMass)
    Lab.syncMass((Designer.save()?.parts || []).reduce((total, p) => total + p.mass, 0))
  scripts.splice(0, 4, ...data.scripts.slice(0, 3), data.scripts[3] || '')
  $('dataset').selectedIndex = sourceIndex = 0
  $('editor').value = scripts[0]
  $('dataset').options[2] = new Option('Imported log')
  $('dataset').options[2].disabled = true
  external = null
  Designer.flightStatus()
}
function metrics(id, items) {
  $(id).replaceChildren()
  for (const [title, value, state] of items) {
    const el = add(add($(id), 'div', title), 'strong', value)
    if (state) el.dataset.state = state
  }
}
function plotData(id, data, k, options) {
  const [c, w, h] = canvas(id)
  if (!data?.length) return
  graph(c, w, h, [data], 't', k, data[0].t, data.at(-1).t || 1, options?.mark ?? null, 1, options)
}
// Status lines carry a state so colour never stands alone: the text always says what happened.
const reporters = {
  console: ['Code', 'editor'],
  powerStatus: ['Electrical', 'firmware'],
  solver: ['Bench', 'controller'],
}
function status(id, text, state = '', errors) {
  $(id).textContent = text
  $(id).dataset.state = state
  const [source, area] = reporters[id]
  window.Shell?.report(source, text, state, errors)
  window.MoveCoach?.status(source, text, state, errors?.[0])
  if (typeof CodeEditor !== 'undefined')
    CodeEditor.mark($(area), state === 'error' ? (errors || []).map((e) => e.line) : [])
}
// Extra traces drawn beside the selected one. Chips toggle them and name their colour.
function traceChips(host, keys, primary, extra, redraw) {
  host.replaceChildren()
  for (const key of [...extra]) if (!keys.includes(key)) extra.delete(key)
  if (keys.length < 2) return
  add(host, 'small', 'Compare')
  const shown = [primary, ...keys.filter((k) => k !== primary && extra.has(k))]
  for (const key of keys) {
    const b = add(host, 'button', key),
      i = shown.indexOf(key)
    b.setAttribute('aria-pressed', i >= 0)
    b.disabled = key === primary
    if (i >= 0) b.style.setProperty('--trace', traceColors[i % traceColors.length])
    b.onclick = () => {
      if (extra.has(key)) extra.delete(key)
      else if (extra.size < 5) extra.add(key)
      redraw()
    }
  }
}
const extraSeries = (keys, primary, extra) =>
  keys.filter((k) => k !== primary && extra.has(k)).map((key) => ({ key }))
// Contiguous time spans where the monitor raised its warning output.
function flaggedSpans(data) {
  const spans = []
  let start = null
  for (const [i, r] of data.entries()) {
    if (r.values.warning !== 0) start ??= r.t
    if (start != null && (r.values.warning === 0 || i === data.length - 1)) {
      spans.push([start, r.t])
      start = null
    }
  }
  return spans
}
function testPower() {
  $('powerCSV').disabled = $('cpp').disabled = true
  $('outputs').textContent = $('tests').textContent = ''
  $('readouts').replaceChildren()
  globalThis.ProjectBoards?.summary()
  try {
    const b = busValues()
    power = Compute.circuit(b, rows, $('firmware').value)
    const { data } = power,
      r = data.at(-1)
    DCStudy.load(data, b)
    const peak = data.reduce((a, r) => Math.max(a, r.current), 0)
    const flags = data.filter((r) => r.values.warning !== 0),
      offline = data.filter((r) => !r.online)
    metrics('readouts', [
      ['Peak current', peak.toFixed(2) + ' A', peak > b.limit ? 'error' : ''],
      ['Final demand', r.demand_w.toFixed(2) + ' W'],
      [
        'Reserve',
        r.remaining_ah.toFixed(3) + ' Ah · ' + r.soc_pct.toFixed(1) + '%',
        r.remaining_ah <= 0 ? 'error' : '',
      ],
      [
        'Flagged frames',
        flags.length + ' of ' + data.length,
        offline.length || r.cut_w > 0 ? 'error' : flags.length ? 'warn' : 'ok',
      ],
    ])
    status(
      'powerStatus',
      offline.length
        ? 'No supply solution or empty pack at ' + offline[0].t.toFixed(2) + ' s'
        : r.cut_w > 0
          ? 'Board protection open · ' + r.cut_w.toFixed(3) + ' W disconnected'
          : flags.length
            ? 'Warning raised. First flag at ' + flags[0].t.toFixed(2) + ' s'
            : 'Within limits. No flags in this run.',
      offline.length || r.cut_w > 0 ? 'error' : flags.length ? 'warn' : 'ok'
    )
    window.MoveCoach?.electrical(b, data, peak, flags.length, offline.length)
    delete $('build').dataset.stale
    $('powerCSV').disabled = $('cpp').disabled = false
  } catch (e) {
    DCStudy.clear()
    status('powerStatus', e.message, 'error', e.errors)
  }
}
$('powerCSV').onclick = () =>
  downloadText(
    'bus.csv',
    csvText(
      power.data.map(({ values, ...r }) => ({
        ...r,
        ...Object.fromEntries(Object.entries(values).map(([k, v]) => ['monitor_' + k, v])),
      }))
    )
  )
$('cpp').onclick = () => downloadText('monitor.hpp', power.monitor.header())
$('build').onclick = testPower
$('firmware').oninput = () => {
  $('cpp').disabled = $('powerCSV').disabled = true
  DCStudy.clear()
  $('powerStatus').textContent = 'Monitor edited. Test to recalculate.'
  $('tests').textContent = 'Edited. Test the monitor to update results.'
  $('build').dataset.stale = 'true'
}
$('resetBus').onclick = () => {
  setBus(Compute.defaults)
  testPower()
}
$('defaultMonitor').onclick = () => {
  $('firmware').value = Compute.firmware
  testPower()
}
const codeTraces = new Set()
$('result').insertAdjacentHTML('afterend', '<div id="resultTraces" class="traces"></div>')
function clearResults() {
  $('resultTraces').replaceChildren()
  $('derived').replaceChildren()
  $('statsLine').replaceChildren()
  $('resultCsv').disabled = true
  canvas('result')
  output = null
}
function activeData() {
  if (sourceIndex === 3) return Lab.data().map((r) => ({ ...r }))
  if (!sourceIndex) {
    const bus = Compute.circuit(busValues(), rows, $('firmware').value).data
    return rows.map((r, i) => ({
      ...r,
      mass: p.mass,
      bus_v: bus[i].bus_v,
      current: bus[i].current,
      remaining_ah: bus[i].remaining_ah,
      warning: bus[i].values.warning,
    }))
  }
  const log = sourceIndex === 1 ? px4Sample : external
  const signals = Object.entries(columns)
    .slice(1)
    .filter(([k]) =>
      new RegExp('\\b' + k + '\\b').test(
        $('editor')
          .value.split('\n')
          .map((l) => l.split('//')[0])
          .join('\n')
      )
    )
  if (!signals.length) throw Error('Insert at least one recorded signal')
  if (signals.length > 12) throw Error('Use up to twelve recorded inputs')
  const base = log.signals[signals[0][1]],
    data = []
  const stride = Math.max(1, Math.ceil(base.t.length / 20000))
  for (let i = 0; i < base.t.length; i += stride) {
    const t = base.t[i],
      row = { t }
    let valid = true
    for (const [key, label] of signals) {
      const ch = log.signals[label]
      let lo = 0,
        hi = ch.t.length
      while (lo < hi) {
        const j = (lo + hi) >> 1
        if (ch.t[j] < t) lo = j + 1
        else hi = j
      }
      if (lo === ch.t.length || (lo && t - ch.t[lo - 1] < ch.t[lo] - t)) lo--
      if (Math.abs(ch.t[lo] - t) > 0.125) {
        valid = false
        break
      }
      row[key] = ch.v[lo]
    }
    if (valid) data.push(row)
  }
  if (!data.length) throw Error('No aligned samples within 125 ms')
  $('sourceInfo').textContent =
    data.length +
    ' aligned rows · ' +
    Math.ceil(base.t.length / stride) +
    ' candidate times · 125 ms tolerance'
  return data
}
function example() {
  if (sourceIndex === 3) return 'work_j = energy_j\nkinetic_j = 0.5 * mass * velocity * velocity'
  if (!sourceIndex) return Compute.script
  return '// Square the first recorded channel\nsquared = x1 * x1'
}
function loadSource() {
  const log = sourceIndex === 1 ? px4Sample : external
  columns =
    sourceIndex === 3
      ? Object.fromEntries(Object.keys(Lab.result()?.rows[0] || {}).map((k) => [k, Lab.unit(k)]))
      : sourceIndex
        ? {
            t: 'Time · s',
            ...Object.fromEntries(
              Object.keys(log.signals).map((label, i) => ['x' + (i + 1), label])
            ),
          }
        : sampleNames
  $('sourceInfo').textContent =
    sourceIndex === 3
      ? 'Last Bench solution'
      : sourceIndex
        ? 'Nearest samples within 125 ms'
        : rows.length + ' frames · applied flight'
  $('symbols').replaceChildren()
  for (const [key, label] of Object.entries(columns)) {
    const b = add($('symbols'), 'button', key)
    add(b, 'small', label)
    b.onclick = () => {
      const e = $('editor')
      e.setRangeText(key, e.selectionStart, e.selectionEnd, 'end')
      e.focus()
      e.oninput()
    }
  }
  $('editor').value = scripts[sourceIndex] || example()
  execute()
}
function drawOutput() {
  if (!output) return
  const k = $('derived').value,
    values = output.map((r) => r[k]),
    keys = [...$('derived').options].map((o) => o.value)
  traceChips($('resultTraces'), keys, k, codeTraces, drawOutput)
  plotData('result', output, k, { series: extraSeries(keys, k, codeTraces) })
  metrics(
    'statsLine',
    [
      ['Minimum', Math.min(...values)],
      ['Mean', values.reduce((a, b) => a + b, 0) / values.length],
      ['Maximum', Math.max(...values)],
    ].map(([n, v]) => [n, sig(v, 5)])
  )
}
function execute() {
  clearResults()
  try {
    const source = $('editor').value,
      compiled = Compute.compile(source, Object.keys(columns))
    const data = activeData()
    output = data.map((r) => ({ t: r.t, ...compiled.run(r) }))
    for (const key of compiled.keys) $('derived').add(new Option(key, key))
    $('derived').selectedIndex = compiled.keys.length - 1
    status(
      'console',
      'Up to date · ' +
        output.length +
        ' samples · ' +
        compiled.keys.length +
        ' outputs' +
        (data.length === 1 ? ' · Record a flight for a time series' : ''),
      'ok'
    )
    $('resultCsv').disabled = false
    window.MoveCoach?.queue('Code', {
      context: $('dataset').value,
      samples: output.length,
      outputs: compiled.keys.length,
    })
    delete $('execute').dataset.stale
    drawOutput()
  } catch (err) {
    problems(err)
  }
}
// List every reported line. Selecting a problem moves the caret to that line in the editor.
function problems(err) {
  const list = err.errors
  if (!list) return status('console', err.message, 'error')
  status('console', list.length + (list.length === 1 ? ' problem' : ' problems'), 'error', list)
  for (const { line, message } of list) {
    const b = add($('console'), 'button', message)
    b.title = 'Go to line ' + line
    b.onclick = () => CodeEditor.goto($('editor'), line)
  }
}
$('editor').oninput = () => {
  scripts[sourceIndex] = $('editor').value
  clearResults()
  status('console', 'Edited · run to recalculate', 'warn')
  $('execute').dataset.stale = 'true'
}
$('editor').onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault()
    execute()
  }
}
$('execute').onclick = execute
$('derived').onchange = drawOutput
$('example').onclick = () => {
  $('editor').value = example()
  $('editor').oninput()
  execute()
}
$('resultCsv').onclick = () => downloadText('derived.csv', csvText(output))
$('saveScript').onclick = () => downloadText('analysis.ft', $('editor').value)
$('dataset').onchange = () => {
  scripts[sourceIndex] = $('editor').value
  sourceIndex = $('dataset').selectedIndex
  loadSource()
}
$('importLog').onclick = () => $('logSource').click()
$('logSource').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  try {
    if (file.size > 32000000) throw Error('Use a log under 32 MB')
    external = /\.(ulog|ulg|bin)$/i.test(file.name)
      ? Flight.binary(await file.arrayBuffer())
      : Flight.csv(await file.text())
    $('dataset').options[2] = new Option(file.name)
    $('dataset').selectedIndex = 2
    $('dataset').onchange()
  } catch (err) {
    status('console', err.message, 'error')
  }
}
window.addEventListener('resize', () => {
  if (mode === 'code') drawOutput()
  if (mode === 'power') testPower()
})
// One reproducible manoeuvre on the applied aircraft. Preserve the original run for comparison.
$('demoRun').onclick = () => exampleFlight()
function exampleFlight(play = true) {
  if (!ready) return
  const currentMode = mode
  if (rows.length > 1 && !pin) pin = { p: { ...p }, rows: rows.slice() }
  else if (
    rows.length > 1 &&
    pin &&
    !confirm(
      'Replace the active trajectory with a simulated example? Your pinned reference stays available.'
    )
  )
    return
  launch(p)
  const level = Aero.trim(p),
    maxBank = Math.min(28, (Math.acos(clamp(level.stall ** 2 / p.speed ** 2, 0, 1)) / rad) * 0.85)
  const initial = Aero.start(p)
  for (let i = 0; i < 3000; i++) {
    const t = i * Aero.dt,
      bank = maxBank * Math.sin((t * Math.PI) / 30) * Math.sin((t * Math.PI) / 60)
    const trim = Aero.trim(p, initial.h, initial.v, bank)
    s = Aero.step(p, s, {
      bank,
      alpha: clamp(trim.alpha, -7, 23),
      throttle: Math.min(1, trim.throttle),
    })
    const end = Aero.stop(s, Scenery.ground(s))
    if (end) break
    if (i % 5 === 4) rows.push(capture(s))
  }
  seek(rows.length - 1)
  window.MoveCoach?.flight()
  if (currentMode === 'model') setView(0)
  else desk(currentMode)
  if (currentMode === 'fly' || currentMode === 'model') {
    $('channel').value = 'bank'
    if (play) $('replay').click()
  }
}
$('readScript').onclick = () => $('scriptFile').click()
$('scriptFile').onchange = async (e) => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  if (file.size > 16384) {
    status('console', 'Script too large', 'error')
    return
  }
  const text = await file.text()
  if (text.length > 4096) {
    status('console', 'Maximum script length is 4096 characters', 'error')
    return
  }
  $('editor').value = text
  $('editor').oninput()
}
function busStudy() {
  $('projectName').value = 'Teton - Bus margin'
  busInputs.limit.value = 2.2
  scripts[0] =
    '// Accessory input power and current reserve\ninput_w = current * bus_v\nmargin_a = 2.2 - current'
  $('editor').value = scripts[0]
  desk('power')
  $('demoRun').click()
}
