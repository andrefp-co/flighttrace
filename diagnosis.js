'use strict'
;(() => {
  const $ = (id) => document.getElementById(id),
    put = (id, v) => ($(id).textContent = v),
    fmt = (x, n = 2) => (x == null ? 'n/a' : x.toFixed(n)),
    value = (id) => $(id).valueAsNumber
  const mint = '#8fd6b7',
    gold = '#efb46e'
  const get = async (name) => {
    const r = await fetch(name, { credentials: 'omit' })
    if (!r.ok) throw Error('Unable to open ' + name)
    return r.json()
  }
  const research = (name) => get('data/' + name + '.json?v=65')
  const option = (el, title, key) => el.add(new Option(title, key))
  const choice = (node, list) => {
    node.replaceChildren()
    for (const s of list) option(node, s.replaceAll('_', ' '), s)
  }
  const file = (id, limit, receive, error) => {
    $(id).onchange = async (e) => {
      const f = e.target.files[0]
      e.target.value = ''
      if (!f) return
      try {
        if (f.size > limit)
          throw Error('File too large. Maximum ' + Math.floor(limit / 1024) + ' KiB.')
        const raw = await f.text()
        if (!DeviceProfile.locked) receive(raw, f.name)
      } catch (ex) {
        put(error, ex.message)
      }
    }
  }
  // One calibrated canvas for the three investigations. Frequencies and states are never interpolated for verdicts.
  function draw(id, xs, series, index, unit, range, marker) {
    const canvas = $(id),
      w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const g = canvas.getContext('2d'),
      dpr = Math.min(devicePixelRatio || 1, 2)
    canvas.width = w * dpr
    canvas.height = h * dpr
    g.scale(dpr, dpr)
    let lo = Infinity,
      hi = -Infinity
    for (const { values, bound = 0 } of series)
      for (const v of values)
        if (Number.isFinite(v)) {
          lo = Math.min(lo, v - bound)
          hi = Math.max(hi, v + bound)
        }
    if (!Number.isFinite(lo)) return
    const pad = Math.max(0.001, (hi - lo) * 0.12)
    const [min, max] = range || [lo - pad, hi + pad],
      left = 62,
      right = w - 23
    const x = (t) => left + ((t - xs[0]) / (xs.at(-1) - xs[0] || 1)) * (right - left),
      y = (v) => h - 32 - ((v - min) / (max - min)) * (h - 59)
    g.font = '11px PlexMono, monospace'
    g.fillStyle = '#bac1c5'
    g.fillText(unit, 3, 14)
    for (let i = 0; i <= 4; i++) {
      const v = min + (i * (max - min)) / 4
      g.strokeStyle = '#34393e'
      g.beginPath()
      g.moveTo(left, y(v))
      g.lineTo(right, y(v))
      g.stroke()
      g.fillText(v.toFixed(max - min < 1 ? 3 : 2), 3, y(v) + 3)
      const t = xs[0] + (i * (xs.at(-1) - xs[0])) / 4
      g.textAlign = 'center'
      g.fillText(fmt(t, 1) + 's', x(t), h - 10)
      g.textAlign = 'left'
    }
    for (const { values, color, bound, dash } of series) {
      if (bound) {
        g.beginPath()
        for (let i = 0; i < xs.length; i++) g.lineTo(x(xs[i]), y(values[i] + bound))
        for (let i = xs.length - 1; i >= 0; i--) g.lineTo(x(xs[i]), y(values[i] - bound))
        g.fillStyle = color + '23'
        g.fill()
      }
      if (dash) g.setLineDash([5, 4])
      g.beginPath()
      let move = true
      for (let i = 0; i < xs.length; i++) {
        const v = values[i]
        if (!Number.isFinite(v)) {
          move = true
          continue
        }
        if (move || (id === 'coefficient' && i && active?.ticks && xs[i] - xs[i - 1] > 0.120000001))
          g.moveTo(x(xs[i]), y(v))
        else g.lineTo(x(xs[i]), y(v))
        move = false
      }
      g.strokeStyle = color
      g.lineWidth = 1.8
      g.stroke()
      g.setLineDash([])
      if (Number.isFinite(values[index])) {
        g.beginPath()
        g.arc(x(xs[index]), y(values[index]), 3, 0, Math.PI * 2)
        g.fillStyle = color
        g.fill()
      }
    }
    for (const t of [marker, xs[index]])
      if (Number.isFinite(t)) {
        g.lineWidth = 1
        g.strokeStyle = t === marker ? gold : '#d6dadc'
        g.beginPath()
        g.moveTo(x(t), 19)
        g.lineTo(x(t), h - 30)
        g.stroke()
      }
  }
  function scrub(id, input, source) {
    const move = (e) => {
      const c = $(id),
        a = source()
      if (!a?.length) return
      const p = Math.max(
        0,
        Math.min(1, (e.clientX - c.getBoundingClientRect().left - 62) / (c.clientWidth - 85))
      )
      let lo = 0,
        hi = a.length - 1
      const v = a[0] + p * (a[hi] - a[0])
      while (lo < hi) {
        const k = (lo + hi) >> 1
        if (a[k] < v) lo = k + 1
        else hi = k
      }
      $(input).value = lo
      $(input).oninput()
    }
    $(id).onpointerdown = move
    $(id).onpointermove = (e) => {
      if (e.buttons === 1) move(e)
    }
  }
  let trace = [],
    times = [],
    total = 0,
    peak = 0,
    ref = null,
    channel = 'bus',
    job = 0,
    worker,
    baseline,
    record,
    csv = '',
    native = null,
    nativeText = '',
    runs,
    active,
    chart,
    selection = 0
  async function init() {
    const rev = ++job
    worker?.terminate()
    trace = []
    record = null
    $('study').hidden = true
    put('powerMessage', '')
    put('project', 'Reading project…')
    try {
      await DeviceProfile.ready
      if (DeviceProfile.locked) throw Error('Sign in again to access this project.')
      const saved = $('source').value === 'saved'
      const project = saved
        ? JSON.parse(DeviceProfile.storage().getItem(Revisions.key))
        : await get('teton-project.json')
      if (rev !== job) return
      if (!project?.rows?.length)
        throw Error('Open Studio and record a flight first, or select the Teton example.')
      const supply = project.workspace?.bus
      if (!supply || supply.backup)
        throw Error('Use a single supply without a transfer switch for this analysis.')
      const resistance = supply.resistance + (supply.harness ?? 0)
      Isolation.hypotheses({ total: resistance })
      const data = await new Promise((resolve, reject) => {
        const w = (worker = new Worker('review-board.js?v=65'))
        const end = setTimeout(() => {
          w.terminate()
          reject(Error('Project review timed out.'))
        }, 30000)
        w.onerror = () => {
          clearTimeout(end)
          reject(Error('Review unavailable. Reopen the workspace.'))
        }
        w.onmessage = (e) => {
          clearTimeout(end)
          w.terminate()
          resolve(e.data)
        }
        w.postMessage(project)
      })
      if (rev !== job || DeviceProfile.locked) return
      if (data.error) throw Error(data.error)
      const m = data.report.metrics
      if (!m?.trace?.length || m.offline || m.cut_w)
        throw Error(
          'Fix missing inputs, offline loads or interrupted feeds in Engineering checks first.'
        )
      total = resistance
      trace = m.trace
      ref = data.ref
      times = trace.map((r) => r.t)
      peak = trace.reduce((k, r, i) => (r.current > trace[k].current ? i : k), 0)
      put(
        'project',
        data.report.name + ' · ' + trace.length + ' frames · ' + m.exceptions + ' outside limits'
      )
      put(
        'identity',
        ref
          ? 'Project ID ' + ref.revision.slice(0, 14) + ' · captured snapshot'
          : 'Unverified project identity'
      )
      put(
        'model',
        'Simulated ' +
          fmt(total, 2) +
          ' mΩ series path. Both models preserve the total. Tap a point to see where the predictions separate.'
      )
      $('a').value = total * 0.25
      $('b').value = total * 0.75
      $('base').value = total * 0.25
      $('cursor').max = trace.length - 1
      $('cursor').value = peak
      $('study').hidden = false
      render()
    } catch (e) {
      if (rev === job) {
        put('powerMessage', e.message)
        put('project', 'Replay unavailable')
      }
    }
  }
  function settings() {
    const h = Isolation.hypotheses({ total, a: value('a'), b: value('b'), error: value('error') })
    return {
      ...h,
      current: trace[value('cursor')].current,
      pathError: value('pathError'),
      available: { path: $('hasPath').checked, pack: $('hasPack').checked },
      minutes: { path: value('pathTime'), pack: value('packTime') },
    }
  }
  let memo = null
  function measure(h) {
    if (!csv) {
      put('measurement', 'No measured evidence loaded.')
      put('trend', '')
      return null
    }
    const linked = $('linked').checked
    const key = [h.a, h.b, h.pathError, value('base'), value('drift'), linked].join(',')
    if (memo?.key === key) return memo.result
    const { rows, ...summary } = Isolation.evidence({
      ...h,
      csv,
      error: h.pathError,
      rowsOut: true,
      ...(linked ? { jsonl: nativeText } : {}),
    })
    const drift = Isolation.track(csv, value('base'), value('drift'), rows)
    const c = summary.counts
    put(
      'measurement',
      {
        A: 'Only A fits all retained samples',
        B: 'Only B fits all retained samples',
        inconsistent: 'Neither model explains the full run',
        insufficient: 'No usable synchronized evidence',
        ambiguous: 'Both models remain possible',
      }[summary.verdict] +
        '. A only ' +
        c.A +
        ' · B only ' +
        c.B +
        ' · both ' +
        c.both +
        ' · neither ' +
        c.neither +
        ' · held ' +
        c.held
    )
    put(
      'trend',
      (drift.last
        ? 'Latest ' +
          fmt(drift.last.value) +
          ' mΩ · local reference ' +
          fmt(drift.last.prior) +
          ' mΩ · ' +
          drift.drift +
          ' outside reference tolerance · ' +
          drift.frozen +
          ' updates frozen. '
        : 'No usable resistance estimate. ') +
        (linked
          ? 'Held for timing ' +
            summary.reasons.unpaired +
            ', trust ' +
            summary.reasons.trust +
            ', health ' +
            summary.reasons.health +
            '.'
          : 'No CSIA trust gate applied.')
    )
    const result = {
      ...summary,
      reference: value('base'),
      threshold: value('drift'),
      drift,
      source: $('fileInfo').textContent,
    }
    memo = { key, result }
    return result
  }
  function render() {
    if (!trace.length || DeviceProfile.locked) return
    record = null
    try {
      const s = settings(),
        p = Isolation.plan(s),
        idx = value('cursor'),
        r = trace[idx],
        bus = channel === 'bus',
        path = channel === 'drop'
      const predict = (row, a) =>
        bus ? row.bus_v : path ? (row.current * a) / 1000 : row.bus_v + (row.current * a) / 1000
      const bound = bus ? 0 : (path ? s.pathError : s.error) / 1000
      const av = trace.map((row) => predict(row, s.a)),
        bv = trace.map((row) => predict(row, s.b))
      const distinct = p.gap > bound * 2000 + 1e-9
      for (const k of ['bus', 'tap', 'drop'])
        $(k).setAttribute('aria-pressed', String(k === channel))
      put(
        'series',
        bus
          ? 'A + B · identical bus voltage'
          : (path ? 'Path drop' : 'Terminal voltage') + ' · A solid / B dashed'
      )
      put('va', fmt(av[idx], 4) + ' V')
      put('vb', fmt(bv[idx], 4) + ' V')
      put('gap', fmt(bus ? 0 : p.gap, 1) + ' mV')
      put('amps', fmt(r.current, 4) + ' A')
      put('at', fmt(r.t, 2) + ' s')
      $('cursor').setAttribute('aria-valuetext', $('at').textContent)
      const available = path ? s.available.path : s.available.pack
      put(
        'decision',
        bus
          ? 'The bus cannot identify where the loss occurs.'
          : !available
            ? 'This tap is marked unavailable.'
            : distinct
              ? 'The bounded predictions are distinct.'
              : 'The predicted ranges overlap.'
      )
      $('decision').className = bus || !available || !distinct ? 'caution' : ''
      put(
        'next',
        bus
          ? 'Choose Pack terminals or Harness drop. More bus samples alone cannot separate these two models.'
          : (distinct ? 'Nearest edges differ by ' : 'Shared interval width is ') +
              fmt(Math.abs(p.gap - 2000 * bound), 1) +
              ' mV at this load. A value outside both ranges challenges both explanations.'
      )
      const best = p.tests[0]
      put(
        'rank',
        p.choice
          ? 'First choice · ' +
              best.name +
              ' · ' +
              fmt(best.rate, 3) +
              ' bits/min. ' +
              (p.coverage
                ? 'At least one accessible tap separates the models.'
                : 'Every accessible test can leave ambiguity.')
          : 'No accessible observation separates these models. Check test point access and load.'
      )
      draw(
        'signal',
        times,
        bus
          ? [{ values: av, color: '#dadddc' }]
          : [
              { values: av, color: gold, bound },
              { values: bv, color: mint, bound, dash: true },
            ],
        idx,
        'V'
      )
      const measured = measure(s)
      const next = {
        schema: 'SWORT-isolation-1',
        revision: ref,
        project: $('project').textContent,
        board: $('serial').value,
        firmware: $('firmware').value,
        t: r.t,
        settings: s,
        plan: p,
        measured,
        csia: measured?.trustLinked ? native?.summary : null,
      }
      if (baseline) {
        const cmp = Isolation.compare(baseline, next)
        next.comparison = { ...cmp, previousRevision: baseline.revision?.revision || null }
        put(
          'comparison',
          (!cmp.comparable
            ? 'Different fault pair. Start a new reference to compare coverage.'
            : cmp.lost
              ? 'Lost coverage. No available test now separates both models.'
              : cmp.current
                ? cmp.previous
                  ? 'Distinct predictions retained.'
                  : 'Coverage gained.'
                : 'Coverage remains unresolved.') +
            (cmp.removed.length ? ' Removed access to ' + cmp.removed.join(', ') + '.' : '') +
            ' Reference load ' +
            fmt(baseline.settings.current, 3) +
            ' A.'
        )
      }
      record = next
      $('export').disabled = $('saveRef').disabled = false
      put('powerMessage', '')
    } catch (e) {
      $('export').disabled = $('saveRef').disabled = true
      put('powerMessage', e.message)
      put('decision', e.message)
      put('next', 'Adjust the inputs before using the results.')
      put('rank', 'Unavailable')
      put('measurement', '')
      put('trend', '')
      memo = null
      for (const key of ['va', 'vb', 'gap', 'amps', 'at']) put(key, '…')
      $('signal').width = $('signal').width
    }
  }
  $('source').onchange = () => {
    csv = ''
    memo = null
    put('fileInfo', '')
    $('linked').checked = false
    init()
  }
  for (const id of [
    'a',
    'b',
    'pathTime',
    'packTime',
    'pathError',
    'error',
    'hasPath',
    'hasPack',
    'cursor',
    'base',
    'drift',
    'serial',
    'firmware',
    'linked',
  ])
    $(id).oninput = render
  for (const id of ['bus', 'drop', 'tap'])
    $(id).onclick = () => {
      channel = id
      render()
    }
  $('peak').onclick = () => {
    $('cursor').value = peak
    render()
  }
  scrub('signal', 'cursor', () => times)
  $('saveRef').onclick = () => {
    if (record) {
      baseline = record
      render()
    }
  }
  $('export').onclick = () => {
    render()
    if (!record) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' })
    )
    a.download = 'flighttrace-isolation.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  file(
    'compareFile',
    2e6,
    (raw) => {
      const report = JSON.parse(raw)
      Isolation.compare(report, record)
      if (!Number.isFinite(report.settings.current)) throw Error('Reference missing current.')
      baseline = report
      render()
    },
    'comparison'
  )
  function samples(raw, label) {
    if (raw) Isolation.history(raw)
    csv = raw
    memo = null
    put('fileInfo', label)
    $('linked').checked = false
    $('linked').disabled = !native || !csv || label === 'Synthetic example'
    render()
  }
  file('csv', 6e6, (raw, name) => samples(raw, 'CSV · ' + name), 'powerMessage')
  $('exampleCsv').onclick = () =>
    samples(
      't,current_a,bus_v,pack_v\n0,2,23.84,23.88\n1,2,23.84,23.88\n2,2,23.84,23.90',
      'Synthetic example'
    )
  $('clear').onclick = () => samples('', '')

  function trust() {
    const key = $('scenario').value
    active = key === 'upload' ? native : runs?.find((x) => x.name === key)
    if (!active) return
    const { summary: s, ticks } = active
    const channels = Object.keys(s.min)
    choice($('sensor'), channels)
    $('sensor').value = channels.sort((a, b) => s.min[a] - s.min[b])[0]
    put(
      'trustName',
      key === 'upload' ? 'Imported state log' : 'Tutorial · ' + key.replaceAll('_', ' ')
    )
    put(
      'trustAbout',
      (key === 'upload' ? 'Native state samples' : 'Synthetic inputs · no recorded telemetry') +
        ' · ' +
        s.count +
        ' ticks · ' +
        fmt(s.end - s.start) +
        ' s'
    )
    put(
      'integrity',
      s.gaps +
        ' intervals over 120 ms · ' +
        s.healthUnverified +
        ' ticks with health errors or missing health. Peak state ' +
        s.worst +
        '.'
    )
    $('tick').max = ticks.length - 1
    $('tick').value = active.peak
    $('events').replaceChildren()
    for (const ev of s.transitions.slice(0, 120)) {
      const b = document.createElement('button')
      b.textContent = fmt(ev.t) + ' s  /  ' + ev.level
      b.onclick = () => {
        $('tick').value = ticks.findIndex((t) => t.t === ev.t)
        readTrust()
      }
      $('events').append(b)
    }
    if (s.transitions.length > 120) $('events').append('Showing first 120 transitions.')
    readTrust()
  }
  function readTrust() {
    if (!active) return
    const { summary: s, ticks } = active
    const index = value('tick'),
      key = $('sensor').value
    const xs = ticks.map((x) => x.t)
    const ys = ticks.map((x) => x.trust[key])
    const tick = ticks?.[index]
    put('tickLabel', fmt(xs[index]) + ' s')
    put('trustRead', key + ' · ' + fmt(ys[index], 4) + '   /   minimum ' + fmt(s.min[key], 4))
    put('trustStatus', tick ? tick.level : 'Peak ' + s.worst)
    put(
      'attribution',
      active === native
        ? 'CSIA attribution · ' +
            Object.entries(tick.diagnosis)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4)
              .map(([label, v]) => label + ' ' + fmt(v * 100, 1) + '%')
              .join(' · ')
        : 'Illustrative scores only. Import a local state log to inspect actual CSIA attribution.'
    )
    draw('coefficient', xs, [{ values: ys, color: mint }], index, 'Trust', [0, 1], s.first)
  }
  function setupTrust() {
    // Invented signals for reading the chart. No runtime, log or recorded states are shipped.
    runs = ['drifting_meter', 'timing_gap'].map((name, n) => {
      const lines = Array.from({ length: 201 }, (_, i) => {
        const t = i / 10
        const residual = n ? 0 : Math.max(0, 1 - Math.abs(t - 10) / 5)
        const battery = 0.96 - 0.75 * residual
        return JSON.stringify({
          t: t + (n && i >= 100 ? 2 : 0),
          trust: { battery, current: 0.89 },
          level: battery < 0.35 ? 'CRITICAL' : battery < 0.7 ? 'CAUTION' : 'NORMAL',
          diagnosis: { nominal: 1 - residual, example: residual },
          health: { bad_samples: 0, contained_errors: 0 },
        })
      })
      return { name, ...Isolation.csia(lines.join('\n')) }
    })
    setRuns(native ? 'upload' : 'drifting_meter')
  }
  function setRuns(key) {
    const list = (runs || []).map((x) => x.name)
    choice($('scenario'), native ? ['upload', ...list] : list)
    $('scenario').value = key
    $('forget').disabled = !native
    $('linked').checked = false
    $('linked').disabled = !native || !csv || $('fileInfo').textContent === 'Synthetic example'
    put(
      'linkNote',
      native
        ? 'For imported CSV only. Confirm both recordings share an origin and the same vehicle. Timing tolerance 60 ms.'
        : 'Load a native state log in CSIA replay to enable trust checks.'
    )
    active = null
    memo = null
    trust()
    render()
  }
  $('scenario').onchange = trust
  $('sensor').onchange = $('tick').oninput = readTrust
  file(
    'log',
    32 * 1024 * 1024,
    (raw, name) => {
      native = Isolation.csia(raw)
      nativeText = raw
      put('logMessage', 'Local log · ' + name)
      setRuns('upload')
    },
    'logMessage'
  )
  $('forget').onclick = () => {
    native = null
    nativeText = ''
    put('logMessage', '')
    for (const id of [
      'trustName',
      'trustStatus',
      'trustAbout',
      'integrity',
      'trustRead',
      'attribution',
      'events',
      'sensor',
      'tickLabel',
    ])
      $(id).replaceChildren()
    $('coefficient').width = $('coefficient').width
    setRuns('drifting_meter')
  }
  scrub('coefficient', 'tick', () => active?.ticks?.map((x) => x.t))
  const fill = (parent, data, tag) => {
    $(parent).replaceChildren()
    for (const values of data) {
      const tr = document.createElement('tr')
      for (const v of values) {
        const cell = document.createElement(tag)
        cell.textContent = v
        tr.append(cell)
      }
      $(parent).append(tr)
    }
  }
  function results(title, body, head, list, stats, method) {
    put('testTitle', title)
    put('testBody', body)
    put('testStats', stats)
    fill('thead', [head], 'th')
    fill('tbody', list, 'td')
    $('methods').href = 'https://github.com/andrefp-co/flighttrace/blob/main/docs/' + method + '.md'
    $('score').hidden = true
    chart = null
    put('testExample', '')
  }
  function trial(x) {
    chart = x
    $('score').hidden = false
    const scores = x.timeline.map((v) => v[1]),
      xs = x.timeline.map((v) => v[0])
    const hi = scores.reduce((a, b) => Math.max(a, b), 1)
    draw(
      'score',
      xs,
      [
        { values: scores, color: mint },
        { values: xs.map(() => 1), color: gold, dash: true },
      ],
      xs.indexOf(x.alarmS),
      'Score',
      [0, hi * 1.05],
      x.onsetS
    )
    put(
      'testExample',
      x.id +
        ' · ' +
        (x.component || 'No annotated component') +
        ' ' +
        (x.mode || '') +
        ' · onset ' +
        fmt(x.onsetS, 3) +
        ' s · first alarm ' +
        fmt(x.alarmS, 3) +
        ' s · ' +
        (x.channel || 'no triggering channel') +
        '. Dashed line = threshold. Gold cursor = annotation. The triggering channel does not identify the cause.'
    )
  }
  async function bench() {
    const token = ++selection,
      mode = $('dataset').value
    try {
      if (mode === 'cells') {
        const d = await research('cell-replay')
        if (token !== selection) return
        const q = d.perturbation,
          w = q.positiveResidualsByThresholdMohm['5']
        results(
          'Which reference hides a persistent change?',
          d.summary.scored.toLocaleString('en-US') +
            ' scored load transitions in 22 laboratory cells. The table counts positive residuals over 5 mΩ at step six of ' +
            q.windows +
            ' overlapping synthetic windows. Each ramp reaches +10 mΩ.',
          ['Reference', 'One-step', 'Persistent', 'Ramp'],
          [
            ['fixed', 'Initial five'],
            ['prior', 'Previous profile'],
            ['rolling', 'Rolling five'],
            ['guarded', 'Guarded five'],
          ].map(([k, v]) => [v, w.oneProfile[k][5], w.persistent[k][5], w.ramp[k][5]]),
          'The measurements come from the Bills et al. eVTOL battery dataset. The added changes are artificial. At a 7 mΩ threshold the guarded ramp count falls to ' +
            q.positiveResidualsByThresholdMohm['7'].ramp.guarded[5] +
            '. These are correlated windows, not independent fault trials.',
          'CELL-REPLAY'
        )
      } else if (mode === 'dash') {
        const site = await research('nasa-airport')
        if (token !== selection) return
        const row = (name, d) => [
          name,
          fmt(d.accuracy * 100, 2) + '%',
          fmt(d.balanced * 100, 2) + '%',
          fmt(d.macroF1, 4),
        ]
        results(
          'Flight approaches under distribution shift',
          'NASA DASHlink · 99,837 windows · four approach classes. This is a separate classification task.',
          ['Ordered model', 'Accuracy', 'Balanced', 'Macro F1'],
          [
            row('Main test', nasa.ordered.test),
            row('Stress group 657', nasa.ordered.stress),
            row('Two airports excluded', site.excluded.combined),
            row('Matched training control', site.matched.combined),
          ],
          'The last two rows compare the same 8,921 KMSP and KDTW arrivals. These exploratory results cannot establish generalization to every airport.',
          'DASHLINK-REPLAY'
        )
      } else {
        const d = (await research('nasa-adapt'))[mode]
        if (token !== selection) return
        const result = (title, o) => [
          title,
          o.timely,
          o.late,
          o.misses,
          o.early,
          o.falseAlarms + ' / ' + d.nominal,
        ]
        results(
          'How quickly did the monitor flag a change?',
          d.runs +
            ' NASA ADAPT-Lite ' +
            (mode === 'sample' ? 'development' : 'competition') +
            ' recordings · ' +
            d.faults +
            ' injected faults · ' +
            d.nominal +
            ' nominal. The detector sees measurements only. Ground truth is used after replay.',
          ['Monitor', 'Within 10 s', 'Late', 'Missed', 'Early', 'False alarms'],
          [result('Cross-channel', d.monitor), result('Fixed reference', d.baseline)],
          'Gradual changes flagged within ten seconds · ' +
            d.groups.drift.monitor.timely +
            ' of ' +
            d.groups.drift.faults +
            '. For all other injected changes · ' +
            d.groups.other.monitor.timely +
            ' of ' +
            d.groups.other.faults +
            '. This measures alarm timing only.',
          'NASA-ADAPT'
        )
        trial(d.example)
      }
    } catch {
      if (token === selection)
        results(
          'Benchmark unavailable',
          'Reopen this page when connected.',
          [],
          [],
          '',
          'NASA-ADAPT'
        )
    }
  }
  file(
    'scn',
    1024 * 1024,
    (raw, name) => {
      const x = AdaptMonitor.scenario(raw)
      selection++
      $('dataset').selectedIndex = -1
      results(
        'Local ADAPT-Lite replay',
        name + ' · ' + x.aligned + ' aligned frames · annotation revealed after scoring.',
        ['Monitor', 'First alarm (s)', 'Onset (s)'],
        [
          ['Cross-channel', fmt(x.alarmS, 3), fmt(x.onsetS, 3)],
          ['Fixed reference', fmt(x.baselineAlarmS, 3), fmt(x.onsetS, 3)],
        ],
        'One recording cannot establish performance.',
        'NASA-ADAPT'
      )
      trial(x)
    },
    'testExample'
  )
  $('dataset').onchange = bench
  function route() {
    const key = ['trust', 'tests'].includes(location.hash.slice(1))
      ? location.hash.slice(1)
      : 'power'
    for (const a of document.querySelectorAll('main nav a')) {
      const target = a.hash.slice(1)
      $(target).hidden = target !== key
      if (target === key) a.setAttribute('aria-current', 'page')
      else a.removeAttribute('aria-current')
    }
    if (key === 'power') render()
    if (key === 'trust') runs ? readTrust() : setupTrust()
    if (key === 'tests') bench()
  }
  let frame
  window.addEventListener('resize', () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      if (!$('power').hidden) render()
      else if (!$('trust').hidden) readTrust()
      else if (chart) trial(chart)
    })
  })
  window.addEventListener('hashchange', route)
  $('forget').disabled = true
  route()
  init()
})()
