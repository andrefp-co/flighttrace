'use strict'

// The browser and the regression tests use exactly the same comparison.
const ValidationLab = (() => {
  const parser = typeof module !== 'undefined' ? require('./engine.js') : Flight
  const supported = (n) => Number.isFinite(n) && Math.abs(n) <= 1e100

  function check(series, name) {
    if (!series?.t || series.t.length < 2 || series.v?.length !== series.t.length)
      throw Error(name + ' needs at least two timestamped values.')
    for (let i = 0; i < series.t.length; i++) {
      if (!supported(series.t[i]) || !supported(series.v[i]))
        throw Error(name + ' contains an invalid or unsupported number.')
      if (i && series.t[i] <= series.t[i - 1])
        throw Error(
          name + ' timestamps must increase strictly. Resolve duplicates before comparing.'
        )
    }
  }

  // Search the simulation once in order. Preserve exact samples at gap boundaries.
  function compare(sim, obs, { shift = 0, gap = null, simU = null, obsU = null } = {}) {
    check(sim, 'Simulation')
    check(obs, 'Measurement')
    gap ??= parser.gapLimit(sim.t, 0)
    if (!supported(shift)) throw Error('Enter a valid measurement shift in seconds.')
    if (!supported(gap) || gap <= 0) throw Error('Maximum interpolation gap must be positive.')
    for (const u of [simU, obsU])
      if (u != null && (!supported(u) || u < 0))
        throw Error('Standard uncertainty must be zero or positive.')
    const bound = simU == null || obsU == null ? null : 2 * Math.hypot(simU, obsU)
    const measurementGap = parser.gapLimit(obs.t, 0)
    const n = obs.t.length
    const time = new Float64Array(n),
      original = new Float64Array(n)
    const predicted = new Float64Array(n),
      measured = new Float64Array(n),
      residual = new Float64Array(n)
    const breaks = new Uint8Array(n)
    let count = 0,
      j = 0,
      offTime = 0,
      inGap = 0,
      outside = 0,
      peak = 0,
      disconnected = true
    let sum = 0,
      absolute = 0,
      squares = 0
    for (let i = 0; i < n; i++) {
      const t = obs.t[i] + shift
      const eps = 8 * Number.EPSILON * Math.max(1, Math.abs(t), Math.abs(shift))
      if (t < sim.t[0] - eps || t > sim.t.at(-1) + eps) {
        offTime++
        continue
      }
      while (j + 1 < sim.t.length && sim.t[j + 1] <= t + eps) {
        if (sim.t[j + 1] - sim.t[j] > gap + eps) disconnected = true
        j++
      }
      let value = sim.v[j]
      if (Math.abs(t - sim.t[j]) > eps) {
        const dt = sim.t[j + 1] - sim.t[j]
        if (dt > gap + eps) {
          disconnected = true
          inGap++
          continue
        }
        value += (sim.v[j + 1] - value) * ((t - sim.t[j]) / dt)
      }
      if (count && t <= time[count - 1])
        throw Error('The time shift exceeds available timestamp precision.')
      const delta = obs.v[i] - value
      time[count] = t
      original[count] = obs.t[i]
      predicted[count] = value
      measured[count] = obs.v[i]
      residual[count] = delta
      breaks[count] = disconnected || t - time[count - 1] > measurementGap + eps
      disconnected = false
      if (Math.abs(delta) > Math.abs(residual[peak])) peak = count
      if (bound != null && Math.abs(delta) > bound) outside++
      sum += delta
      absolute += Math.abs(delta)
      squares += delta * delta
      count++
    }
    if (count < 2)
      throw Error('Fewer than two matched samples. Check the time shift, channels and maximum gap.')
    const summary = {
      simulationSamples: sim.t.length,
      measurementSamples: n,
      matched: count,
      outsideTimeRange: offTime,
      skippedInGaps: inGap,
      shift_s: shift,
      maximumGap_s: gap,
      simulationStd: simU,
      measurementStd: obsU,
      expandedUncertainty: bound,
      outsideBand: bound == null ? null : outside,
      outsideFraction: bound == null ? null : outside / count,
      bias: sum / count,
      mae: absolute / count,
      rmse: Math.sqrt(squares / count),
      peakAbsolute: Math.abs(residual[peak]),
      peakTime_s: time[peak],
      start_s: time[0],
      end_s: time[count - 1],
    }
    return {
      summary,
      peak,
      time: time.subarray(0, count),
      original: original.subarray(0, count),
      predicted: predicted.subarray(0, count),
      measured: measured.subarray(0, count),
      residual: residual.subarray(0, count),
      breaks: breaks.subarray(0, count),
    }
  }

  function alignedCSV(result) {
    const { time, original, predicted, measured, residual, summary } = result
    const bound = summary.expandedUncertainty
    const lines = [
      'time_s,measurement_time_s,simulated,measured,residual,expanded_uncertainty,outside_band',
    ]
    for (let i = 0; i < time.length; i++) {
      const flag = bound == null ? null : Number(Math.abs(residual[i]) > bound)
      lines.push(
        [time[i], original[i], predicted[i], measured[i], residual[i], bound, flag].join(',')
      )
    }
    return lines.join('\r\n') + '\r\n'
  }

  // Reproducible tutorial data. There is no claim of physical validation.
  function example() {
    function generate(observed) {
      const lines = ['time_s,bus_v,current_a']
      const hz = observed ? 25 : 50
      for (let i = 0; i <= hz * 16; i++) {
        const t = i / hz
        const pulse = (a, b, k) => 0.5 * (Math.tanh(k * (t - a)) - Math.tanh(k * (t - b)))
        const load = 2 + 5 * pulse(1.6, 6, 3) + 9 * pulse(8, 12.5, 2.5) + Math.sin(t * 3) * 0.18
        const noise = observed ? Math.sin(t * 19) * 0.014 + Math.cos(t * 9) * 0.011 : 0
        const volts =
          12.52 -
          load * 0.072 -
          t * 0.008 +
          noise -
          (observed ? 0.02 + 0.23 * pulse(9.3, 11.7, 3) : 0)
        lines.push([t, volts.toFixed(5), (load + 12 * noise).toFixed(4)].join(','))
      }
      return parser.csv(lines.join('\n'))
    }
    return { sim: generate(false), obs: generate(true) }
  }

  // This checks internal consistency of the pinned PX4 excerpt. Both signals
  // share an estimator, so independent standard uncertainties are inapplicable.
  function px4Check(sample) {
    const key = 'Local height · m'
    const height = sample.signals[key]
    const climb = sample.signals['Climb · m/s']
    check(height, 'PX4 height')
    check(climb, 'PX4 climb')
    if (climb.t.length !== height.t.length || climb.t.some((t, i) => t !== height.t[i]))
      throw Error('The PX4 excerpt needs synchronous height and climb samples.')
    const values = [height.v[0]]
    const gap = parser.gapLimit(climb.t, 0)
    for (let i = 1; i < climb.t.length; i++) {
      const dt = climb.t[i] - climb.t[i - 1]
      if (dt > gap) throw Error('Cannot integrate across missing PX4 climb samples.')
      values.push(values[i - 1] + (dt * (climb.v[i] + climb.v[i - 1])) / 2)
    }
    return {
      sim: {
        signals: { [key]: { t: climb.t, v: values } },
        notes: ['The reconstruction integrates climb rate from the initial height.'],
      },
      obs: {
        signals: { [key]: height },
        notes: [
          'Both traces use the same PX4/pyulog sample_px4_events.ulg excerpt, so this checks consistency only.',
        ],
      },
    }
  }
  return { compare, alignedCSV, example, px4Check }
})()

if (typeof module !== 'undefined') module.exports = ValidationLab
else
  DeviceProfile.ready.then(() => {
    if (!DeviceProfile.locked) installValidationLab()
  })

function installValidationLab() {
  const $ = (id) => document.getElementById(id)
  const narrow = window.matchMedia('(max-width:800px)')
  $('settings').open = !narrow.matches
  narrow.addEventListener('change', () => {
    if (!narrow.matches) $('settings').open = true
  })
  const records = { sim: null, obs: null }
  const pending = new Set()
  const order = { sim: 0, obs: 0 }
  const fields = ['shift', 'gap', 'simU', 'obsU']
  let demo = false,
    result = null,
    plots = [],
    current = 0,
    frame = 0
  const fmt = (n, digits = 5) => Number(n.toPrecision(digits)).toString()
  function message(text, error = false) {
    $('message').textContent = text
    $('message').classList.toggle('error', error)
  }
  const E = globalThis.ReviewEvidence
  let comparison = null
  function linkInputs() {
    $('paired').hidden = !records.sim?.ref
    $('sameNode').checked = false
    $('peerSignal').replaceChildren()
    $('lineage').value = 'unconfirmed'
    $('peerSimU').value = $('peerObsU').value = ''
    if (!records.sim?.ref) return
    const rev = records.sim.ref.revision.slice(0, 10)
    $('revisionNote').textContent = records.sim.ref.model + ' · ' + rev
    const peer = E.labels.find((key) => key !== $('simKey').value)
    $('peerLabel').textContent = 'Second measurement · ' + peer
    $('peerHint').textContent =
      'Standard uncertainty for ' + peer + '. Set primary values below under Alignment.'
    const input = $('peerSignal')
    input.add(new Option('Select ' + peer, ''))
    for (const k of Object.keys(records.obs?.signals || {})) {
      if (k === $('obsKey').value) continue
      if (k !== peer && !k.startsWith('CSV ·') && k !== 'Battery · V') continue
      if (k === 'Battery · V' && peer !== E.labels[1]) continue
      input.add(new Option(k, k))
      if (k === peer) input.value = k
    }
  }
  function pairedCheck(options) {
    if (!records.sim?.ref || !result) return
    const mode = $('lineage').value
    const a = $('simKey').value,
      b = $('obsKey').value,
      c = $('peerSignal').value
    try {
      if (a !== b && !b.startsWith('CSV ·') && !(a === E.labels[1] && b === 'Battery · V'))
        throw Error('Choose a compatible primary voltage or current channel.')
      if (!c) throw Error('Select the second measurement to compare power.')
      const peer = E.labels.find((k) => k !== a)
      const opt = { gap: options.gap, shift: options.shift }
      if (mode === 'independent') {
        for (const id of ['peerSimU', 'peerObsU']) {
          if (!$(id).validity.valid) throw Error('Check both uncertainty values.')
          if ($(id).value !== '') opt[id === 'peerSimU' ? 'simU' : 'obsU'] = $(id).valueAsNumber
        }
      }
      const other = ValidationLab.compare(records.sim.signals[peer], records.obs.signals[c], opt)
      const [current, voltage] = a === E.labels[0] ? [result, other] : [other, result]
      const keys = Object.keys(records.obs.signals)
      const channels = (a === E.labels[0] ? [b, c] : [c, b]).map((k) => keys.indexOf(k))
      comparison = E.create(
        records.sim.ref,
        records.obs.digest,
        mode,
        current,
        voltage,
        records.sim.eventS,
        channels
      )
      const w = comparison.power
      $('pairResult').textContent =
        w.paired +
        ' simultaneous samples · input power RMSE ' +
        fmt(w.rmseW) +
        ' W. Peak difference ' +
        fmt(w.peakW) +
        ' W at ' +
        fmt(w.peakS) +
        ' s.' +
        (mode === 'independent'
          ? ' Independence is user-declared.'
          : ' Consistency only. Independent uncertainty is unknown.')
      $('saveEvidence').disabled = !$('sameNode').checked
    } catch (e) {
      $('pairResult').textContent = e.message
    }
  }
  $('saveEvidence').onclick = () => {
    if (!comparison || !records.sim?.ref || !$('sameNode').checked) return
    try {
      const ref = records.sim.ref
      if (E.has(ref) && !confirm('Replace the saved comparison for this revision?')) return
      E.save(comparison, ref)
      $('saveEvidence').disabled = true
      $('pairResult').textContent =
        'Linked locally to ' + ref.revision.slice(0, 10) + '. Reopen checks to review the result.'
    } catch {
      $('pairResult').textContent =
        'Unable to link the comparison. Check local storage or export the validation report.'
    }
  }
  for (const field of ['peerSimU', 'peerObsU']) $(field).oninput = recalculate
  $('sameNode').onchange = recalculate
  $('peerSignal').onchange = $('lineage').onchange = () => {
    $('sameNode').checked = false
    $('peerSimU').value = $('peerObsU').value = ''
    recalculate()
  }
  function clear() {
    $('pairResult').textContent = ''
    $('saveEvidence').disabled = true
    comparison = null
    result = null
    plots = []
    for (const key of ['csv', 'json', 'peak', 'scrub']) $(key).disabled = true
    for (const key of ['rmse', 'bias', 'mae', 'outside', 'cursorTime']) $(key).textContent = '·'
    $('scrub').max = '0'
    $('scrub').removeAttribute('aria-valuetext')
    $('gap').placeholder = 'Auto'
    $('signal').textContent = 'Signal comparison'
    $('band').textContent = ''
    $('tip').replaceChildren()
    $('review').textContent = 'Open both files and select matching signals.'
    for (const id of ['trace', 'residual']) {
      const c = $(id)
      c.getContext('2d').clearRect(0, 0, c.width, c.height)
    }
  }

  function showRecord(side, data, name) {
    records[side] = data ? { ...data, name } : null
    const el = $(side + 'Key')
    el.replaceChildren()
    el.disabled = !data
    $(side + 'Name').textContent = data ? name : 'No file'
    $(side + 'Name').title = data ? name : ''
    if (data) {
      const keys = Object.keys(data.signals)
      for (const key of keys) el.add(new Option(key, key))
      const other = $(side === 'sim' ? 'obsKey' : 'simKey')
      if (keys.includes(other.value)) el.value = other.value
      else if (keys.includes('Altitude · m')) el.value = 'Altitude · m'
      if (other.length && !keys.includes(other.value)) {
        const common = keys.find((key) =>
          Array.from(other.options).some((opt) => opt.value === key)
        )
        if (common) el.value = other.value = common
      }
    }
    $('confirmed').checked = false
    for (const field of fields) $(field).value = field === 'shift' ? '0' : ''
    linkInputs()
  }

  function recalculate() {
    clear()
    const px4 = demo === 'px4'
    $('mode').textContent = px4
      ? 'PX4 consistency check'
      : demo
        ? 'Synthetic example'
        : 'Local files'
    $('mode').dataset.demo = String(!!demo)
    const linked = !!records.sim?.ref
    const shared = linked && $('lineage').value !== 'independent'
    if (linked) $('mode').textContent = 'Linked replay'
    $('pairUncertainty').hidden = !linked || shared
    $('simU').disabled = $('obsU').disabled = px4 || shared
    const a = $('simKey').value,
      b = $('obsKey').value
    $('unitGuard').hidden = !a || !b || a === b
    if (pending.size) return message('Reading local file…')
    if (!a || !b)
      return message('Open a ' + (!a ? 'simulation' : 'measurement') + ' file to compare.')
    if (!$('unitGuard').hidden && !$('confirmed').checked)
      return message('Confirm that the selected channels have compatible units.', true)
    try {
      const options = {}
      for (const field of fields) {
        if ($(field).disabled) continue
        if (!$(field).validity.valid) throw Error('Correct the highlighted numeric input.')
        if ($(field).value !== '') options[field] = $(field).valueAsNumber
      }
      result = ValidationLab.compare(records.sim.signals[a], records.obs.signals[b], options)
      const s = result.summary,
        u = s.expandedUncertainty
      for (const k of ['rmse', 'bias', 'mae']) $(k).textContent = fmt(s[k], 4)
      $('outside').textContent = u == null ? 'Unknown' : fmt(100 * s.outsideFraction, 3) + '%'
      $('signal').textContent = a === b ? a : a + ' / ' + b
      $('band').textContent =
        px4 || shared
          ? shared && $('lineage').value === 'unconfirmed'
            ? 'Unconfirmed source · no independent band'
            : 'Shared source · no independent band'
          : u == null
            ? 'No band · enter both σ'
            : '±' + fmt(u) + ' · k = 2'
      $('gap').placeholder = 'Auto ' + fmt(s.maximumGap_s, 3)
      message(
        s.matched.toLocaleString() +
          ' / ' +
          s.measurementSamples.toLocaleString() +
          ' matched · ' +
          s.outsideTimeRange +
          ' beyond overlap · ' +
          s.skippedInGaps +
          ' in gaps'
      )
      const unit = a.startsWith('CSV ·') ? '' : a.match(/ · (.+)$/)?.[1]
      const sign = result.residual[result.peak]
      const info =
        sign === 0
          ? 'All matched values coincide.'
          : 'Largest discrepancy at ' +
            fmt(s.peakTime_s, 7) +
            ' s. Measurement is ' +
            fmt(s.peakAbsolute) +
            (unit ? ' ' + unit : '') +
            (sign > 0 ? ' above' : ' below') +
            ' simulation.'
      const notes = ['sim', 'obs'].flatMap((side) =>
        records[side].notes.map((note) =>
          px4 ? note : (side === 'sim' ? 'Simulation · ' : 'Measurement · ') + note
        )
      )
      $('review').textContent = [
        info,
        px4 || shared
          ? ''
          : u == null
            ? 'Add uncertainty estimates to check the residuals.'
            : s.outsideBand + ' samples outside the reference band.',
        ...notes,
      ]
        .filter(Boolean)
        .join(' ')
      $('scrub').max = s.matched - 1
      for (const key of ['csv', 'json', 'peak', 'scrub']) $(key).disabled = false
      current = result.peak
      pairedCheck(options)
      draw()
    } catch (e) {
      clear()
      message(e.message, true)
    }
  }

  function loadExample(kind = 'synthetic') {
    const px4 = kind === 'px4'
    let data
    try {
      data = px4 ? ValidationLab.px4Check(px4Sample) : ValidationLab.example()
    } catch (e) {
      return message('Example unavailable. ' + e.message, true)
    }
    order.sim++
    order.obs++
    pending.clear()
    demo = kind
    showRecord('sim', data.sim, px4 ? 'Integrated PX4 climb' : 'Synthetic · bus model')
    showRecord('obs', data.obs, px4 ? 'PX4 · logged local height' : 'Synthetic · bench trace')
    if (!px4) {
      $('simU').value = '0.035'
      $('obsU').value = '0.025'
    }
    recalculate()
  }

  async function load(side, file) {
    if (!file) return
    if (demo) {
      demo = false
      showRecord('sim', null)
      showRecord('obs', null)
    }
    const stamp = ++order[side]
    pending.add(side)
    showRecord(side, null)
    recalculate()
    let error
    try {
      if (file.size > 24 * 1024 * 1024)
        throw Error('Open a file under 24 MiB or export a shorter interval.')
      const bytes = await file.arrayBuffer()
      const data = /\.(ulg|ulog|bin)$/i.test(file.name)
        ? Flight.binary(bytes)
        : Flight.csv(new TextDecoder().decode(bytes))
      if (side === 'obs' && records.sim?.ref) data.digest = await E.digest(bytes)
      if (stamp === order[side]) showRecord(side, data, file.name)
    } catch (e) {
      error = e.message
    }
    if (stamp !== order[side]) return
    pending.delete(side)
    recalculate()
    if (error) message(file.name + ' · ' + error, true)
  }

  for (const side of ['sim', 'obs']) {
    const input = $(side + 'File')
    $(side === 'sim' ? 'loadSim' : 'loadObs').onclick = () => input.click()
    input.onchange = () => {
      load(side, input.files[0])
      input.value = ''
    }
    $(side + 'Key').onchange = () => {
      $('simU').value = $('obsU').value = ''
      $('confirmed').checked = false
      $('gap').value = ''
      if (side === 'sim' && records.sim?.ref) {
        const match = $('simKey').value
        if (records.obs?.signals[match]) $('obsKey').value = match
      }
      linkInputs()
      recalculate()
    }
  }
  for (const field of fields) $(field).oninput = recalculate
  $('confirmed').onchange = recalculate
  $('example').onclick = () => loadExample()
  $('px4').onclick = () => loadExample('px4')
  $('peak').onclick = () => inspect(result.peak)
  $('scrub').oninput = () => inspect(+$('scrub').value)

  function save(data, ext, type) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data], { type }))
    a.download = (demo ? demo + '-' : '') + 'flighttrace-comparison.' + ext
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }
  $('json').onclick = () => {
    const metadata = (side) => ({
      name: records[side].name,
      channel: $(side + 'Key').value,
      notes: records[side].notes,
    })
    const report = {
      schema: 'swort.validation.v1',
      ...(comparison && $('sameNode').checked ? { pairedEvidence: comparison } : {}),
      synthetic: demo === 'synthetic',
      ...(demo === 'px4' ? { sourceFileSha256: px4Sample.sha256, consistencyCheck: true } : {}),
      simulation: metadata('sim'),
      measurement: metadata('obs'),
      method:
        'Measured minus linearly interpolated simulation at shifted measurement times, equal sample weights, no extrapolation.',
      uncertainty:
        demo === 'px4'
          ? 'Unknown. Both signals share a source.'
          : 'Expanded band = 2 × hypot(simulationStd, measurementStd). Independent standard uncertainties in common signal units. Null means unknown.',
      ...result.summary,
    }
    save(JSON.stringify(report, null, 2), 'json', 'application/json')
  }
  $('csv').onclick = () => save(ValidationLab.alignedCSV(result), 'csv', 'text/csv;charset=utf-8')

  // Cache the expensive static traces. Moving a cursor only composites two bitmaps.
  function chart(id) {
    const residual = id === 'residual',
      canvas = $(id),
      W = canvas.clientWidth,
      H = canvas.clientHeight
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const layer = document.createElement('canvas')
    layer.width = canvas.width = Math.round(W * ratio)
    layer.height = canvas.height = Math.round(H * ratio)
    const ctx = layer.getContext('2d')
    ctx.scale(ratio, ratio)
    const { summary: s, time, breaks } = result
    const u = s.expandedUncertainty
    const lines = residual
      ? [[result.residual, '#c5cbd1']]
      : [
          [result.predicted, '#ecedef'],
          [result.measured, '#72c6a1'],
        ]
    let lo = residual ? -(u ?? 0) : Infinity,
      hi = residual ? (u ?? 0) : -Infinity
    for (const [values] of lines)
      for (const v of values) {
        lo = Math.min(lo, v)
        hi = Math.max(hi, v)
      }
    const pad = (hi - lo) * 0.1 || Math.abs(hi) * 0.01 || 1
    lo -= pad
    hi += pad
    const left = 63,
      right = W - 18,
      top = 12,
      bottom = H - 29
    const x = (t) => left + ((t - s.start_s) / (s.end_s - s.start_s)) * (right - left)
    const y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top)
    function line(x0, y0, x1, y1, color) {
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.moveTo(x0, y0)
      ctx.lineTo(x1, y1)
      ctx.stroke()
    }
    ctx.font = '11px PlexMono, monospace'
    ctx.fillStyle = '#adb4bd'
    ctx.textAlign = 'right'
    function ticks(first, last, target) {
      const rough = (last - first) / target
      const scale = 10 ** Math.floor(Math.log10(rough))
      if (!scale || !Number.isFinite(scale)) return [first, last]
      const step = scale * [1, 2, 2.5, 5, 10].find((n) => n * scale >= rough)
      const begin = Math.ceil(first / step - 1e-10)
      // Use bounded iteration even when timestamps approach floating-point limits.
      const ticks = []
      for (let i = 0; i <= target + 1; i++) {
        const value = (begin + i) * step
        if (value > last + step * 1e-9) break
        ticks.push(value)
      }
      return ticks.length < 2 ? [first, last] : ticks
    }
    for (const v of ticks(lo, hi, residual ? 5 : 7)) {
      line(left, y(v), right, y(v), '#30343a')
      ctx.fillText(fmt(v, 7), left - 7, y(v) + 4, left - 8)
    }
    const cols = Math.max(2, Math.floor((right - left) / 80))
    for (const t of ticks(s.start_s, s.end_s, cols)) {
      line(x(t), top, x(t), bottom, '#2b2e33')
      ctx.textAlign = 'center'
      ctx.fillText(fmt(t, 7) + ' s', Math.min(x(t), W - 32), H - 9, ((right - left) / cols) * 0.8)
    }
    if (residual) {
      if (u != null) {
        ctx.fillStyle = 'rgba(114,198,161,.13)'
        ctx.fillRect(left, y(u), right - left, y(-u) - y(u))
        for (const v of [u, -u]) line(left, y(v), right, y(v), '#568570')
      }
      line(left, y(0), right, y(0), '#8d939b')
    }
    // Keep the temporal order and both extrema within every screen column.
    for (const [values, color] of lines) {
      ctx.strokeStyle = color
      ctx.lineWidth = residual ? 1.3 : 1.75
      ctx.lineJoin = 'round'
      ctx.beginPath()
      for (let i = 0; i < time.length; ) {
        const col = Math.floor(x(time[i]))
        let end = i,
          min = i,
          max = i
        while (end + 1 < time.length && !breaks[end + 1] && Math.floor(x(time[end + 1])) === col) {
          end++
          if (values[end] < values[min]) min = end
          if (values[end] > values[max]) max = end
        }
        if (breaks[i]) ctx.moveTo(x(time[i]), y(values[i]))
        else ctx.lineTo(x(time[i]), y(values[i]))
        if (end > i) {
          for (const index of [Math.min(min, max), Math.max(min, max), end])
            ctx.lineTo(x(time[index]), y(values[index]))
        }
        if (breaks[i] && end === i && (breaks[i + 1] || i === time.length - 1)) {
          ctx.fillStyle = color
          ctx.fillRect(x(time[i]) - 1, y(values[i]) - 1, 2, 2)
        }
        if (residual && u != null) {
          ctx.fillStyle = '#e4ad57'
          for (const k of min === max ? [min] : [min, max])
            if (Math.abs(values[k]) > u)
              ctx.fillRect(x(time[k]) - 1.25, y(values[k]) - 1.25, 2.5, 2.5)
        }
        i = end + 1
      }
      ctx.stroke()
    }
    return {
      canvas,
      nearest(clientX) {
        const fraction = (clientX - canvas.getBoundingClientRect().left - left) / (right - left)
        const t = s.start_s + (s.end_s - s.start_s) * fraction
        let a = 0,
          b = time.length - 1
        while (a + 1 < b) {
          const mid = (a + b) >> 1
          if (time[mid] < t) a = mid
          else b = mid
        }
        return t - time[a] < time[b] - t ? a : b
      },
      inspect(index) {
        const g = canvas.getContext('2d')
        g.setTransform(1, 0, 0, 1, 0, 0)
        g.clearRect(0, 0, canvas.width, canvas.height)
        g.drawImage(layer, 0, 0)
        g.scale(ratio, ratio)
        g.fillStyle = '#afb4bd'
        g.fillRect(x(time[index]), top, 1, bottom - top)
        for (const [values, color] of lines) {
          g.fillStyle = residual && u != null && Math.abs(values[index]) > u ? '#e4ad57' : color
          g.beginPath()
          g.arc(x(time[index]), y(values[index]), 3.5, 0, Math.PI * 2)
          g.fill()
        }
      },
    }
  }

  function inspect(index) {
    if (!result) return
    current = index
    const { time, predicted, measured, residual } = result
    $('scrub').value = index
    $('cursorTime').textContent = fmt(time[index], 7) + ' s'
    const readings = [
      'Sim ' + fmt(predicted[index], 7),
      'Measured ' + fmt(measured[index], 7),
      'Residual ' + fmt(residual[index], 6),
    ]
    $('scrub').setAttribute('aria-valuetext', [$('cursorTime').textContent, ...readings].join(', '))
    $('tip').replaceChildren(
      ...readings.map((text) => {
        const span = document.createElement('span')
        span.textContent = text
        return span
      })
    )
    for (const plot of plots) plot.inspect(index)
  }

  function draw() {
    if (!result) return
    plots = [chart('trace'), chart('residual')]
    inspect(current)
  }
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(draw)
  })
  for (const id of ['trace', 'residual']) {
    const canvas = $(id)
    resize.observe(canvas)
    canvas.onpointerdown = canvas.onpointermove = (event) => {
      if (!result) return
      const plot = plots.find((p) => p.canvas === canvas)
      if (plot) inspect(plot.nearest(event.clientX))
    }
  }
  document.fonts.ready.then(draw)

  if (location.hash === '#project') {
    const stamp = ++order.sim
    pending.add('sim')
    message('Opening the reviewed electrical run…')
    E.receive()
      .then((data) => {
        if (stamp !== order.sim) return
        pending.delete('sim')
        showRecord('sim', data, 'Reviewed bus · ' + data.ref.revision.slice(0, 10))
        recalculate()
      })
      .catch((error) => {
        if (stamp !== order.sim) return
        pending.delete('sim')
        clear()
        message(error.message, true)
      })
  } else if (location.hash === '#run') {
    try {
      const handoff = JSON.parse(
        sessionStorage.getItem(DeviceProfile.scope('swort.flighttrace.validation'))
      )
      if (typeof handoff?.csv !== 'string')
        throw Error('No Studio run in this tab. Send the run again or open a local CSV.')
      showRecord('sim', Flight.csv(handoff.csv), String(handoff.name || 'Studio run'))
      recalculate()
    } catch (e) {
      clear()
      message(e.message, true)
    }
  } else loadExample(location.hash === '#px4' ? 'px4' : 'synthetic')
}
