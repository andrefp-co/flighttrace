'use strict'
;(() => {
  const dialog = $('evidenceDesk'),
    root = $('diagnosis')
  const fmt = (x) =>
    x == null ? 'n/a' : typeof x === 'number' ? Number(x.toPrecision(5)).toString() : String(x)
  const make = (p, tag, t) => {
    const e = document.createElement(tag)
    if (t != null) e.textContent = fmt(t)
    p.append(e)
    return e
  }
  function heading(text) {
    make(root, 'h3', text)
  }
  function table(cols, rows) {
    const wrap = make(root, 'div')
    wrap.className = 'sysScrollable'
    const table = make(wrap, 'table'),
      head = make(make(table, 'thead'), 'tr')
    cols.forEach((k) => make(head, 'th', k))
    const body = make(table, 'tbody')
    for (const row of rows) {
      const tr = make(body, 'tr')
      row.forEach((k) => make(tr, 'td', fmt(k)))
    }
  }
  let runs = [],
    reports = []
  function options() {
    return {
      minV: $('floorV').value ? +$('floorV').value : null,
      maxA: $('ceilA').value ? +$('ceilA').value : null,
    }
  }
  function peak(report) {
    const current = report.stats['Current · A']
    return current && Math.max(Math.abs(current.min), Math.abs(current.max))
  }
  function display() {
    root.replaceChildren()
    reports = []
    $('jsonDx').disabled = $('printDx').disabled = true
    try {
      const opts = options()
      reports = runs.map(({ name, log }, i) => ({
        name,
        ...Diagnostics.run(log, opts),
        comparison: i ? Diagnostics.compare(runs[0].log, log) : [],
      }))
      const base = reports[0]
      $('dxMessage').textContent =
        base.name + ' · ' + base.source + ' · Full recording · ' + fmt(base.duration_s) + ' s'
      const cards = make(root, 'div')
      cards.className = 'sysCards'
      for (const [label, value] of [
        ['Minimum V', base.stats[base.voltage]?.min],
        ['Peak |A|', peak(base)],
        ['Apparent mΩ', base.power?.apparent_mohm],
        ['Net Wh', base.power?.net_Wh],
      ]) {
        const card = make(cards, 'div')
        make(card, 'small', label)
        make(card, 'strong', fmt(value))
      }
      heading('Review queue')
      if (!base.findings.length)
        make(root, 'p', 'No rule flagged this data. This does not establish normal operation.')
      for (const item of base.findings) {
        const b = make(root, 'button')
        b.className = 'sysFinding'
        make(
          b,
          'strong',
          (item.t == null ? 'Quality' : fmt(item.t) + ' s') + '   /   ' + item.title
        )
        make(b, 'span', item.evidence + ' ' + item.next)
        if (item.t != null)
          b.onclick = () => {
            dialog.close()
            seek(item.t)
          }
      }
      heading('Runs and threshold misses')
      table(
        ['Recording', 's', 'Min V', 'Peak A', 'Wh', 'mΩ', 'Low V count', 'High A count'],
        reports.map((r) => [
          r.name,
          r.duration_s,
          r.stats[r.voltage]?.min,
          peak(r),
          r.power?.net_Wh,
          r.power?.apparent_mohm,
          r.low?.count,
          r.high?.count,
        ])
      )
      for (const r of reports) {
        make(
          root,
          'p',
          r.name +
            ' · ' +
            (r.power
              ? r.power.pairs +
                ' aligned readings · ' +
                fmt(r.power.covered_s) +
                ' s integrated (' +
                fmt(r.power.coverage_pct) +
                '% of run) · ' +
                r.power.steps +
                ' current steps'
              : 'No paired voltage and current') +
            ' · ' +
            r.notes.join(' ')
        )
        if (r !== base) {
          heading('Difference vs first run · ' + r.name)
          if (r.comparison.length)
            table(
              ['Channel', 'Pairs', 'Bias', 'RMSE', 'Max |Δ|'],
              r.comparison.map((x) => [x.channel, x.n, x.bias, x.rmse, x.max])
            )
          else make(root, 'p', 'No overlapping channels with matching labels.')
        }
      }
      if (opts.minV || opts.maxA) {
        heading('Limits and sampled episodes')
        table(
          ['Recording', 'Limit', 'Episodes', 'First s', 'Worst', 'Worst s'],
          reports.flatMap((r) =>
            [r.low, r.high].flatMap((c, i) =>
              c
                ? [[r.name, c.limit + (i ? ' A' : ' V'), c.episodes, c.first, c.worst, c.worst_s]]
                : []
            )
          )
        )
      }
      heading('Acceleration spectrum')
      if (!base.spectra.length)
        make(
          root,
          'p',
          'Insufficient continuous acceleration data for a spectrum. Use 128 or more regularly sampled readings.'
        )
      for (const spec of base.spectra) {
        make(
          root,
          'p',
          spec.channel +
            ' · Dominant bin ' +
            fmt(spec.peak_hz) +
            ' Hz · Resolution ' +
            fmt(spec.resolution_hz) +
            ' Hz · Nyquist ' +
            fmt(spec.nyquist_hz) +
            ' Hz · ' +
            spec.windows +
            ' windows'
        )
        const c = make(root, 'canvas')
        c.width = 960
        c.height = 135
        c.className = 'freq'
        const brush = c.getContext('2d'),
          step = 920 / spec.relative_power.length
        brush.fillStyle = '#79baff'
        spec.relative_power.forEach((v, i) =>
          brush.fillRect(
            8 + i * step,
            107 - 100 * Math.sqrt(v),
            Math.max(1, step - 1),
            100 * Math.sqrt(v)
          )
        )
        brush.fillStyle = '#929aa6'
        brush.font = '14px monospace'
        for (let i = 0; i <= 4; i++)
          brush.fillText(((i * spec.nyquist_hz) / 4).toFixed(1) + ' Hz', 8 + i * 220, 127)
      }
      heading('Largest statistical departures')
      if (base.anomalies.length)
        table(
          ['Channel', 'Start s', 'Mean', 'Prior median', 'Score'],
          base.anomalies.map((x) => [x.channel, x.t, x.value, x.baseline, x.score])
        )
      else make(root, 'p', 'No eligible departures at this setting.')
      heading('Channel relationships')
      if (base.correlations.length)
        table(
          ['A', 'B', 'Pearson r', 'Pairs', 'Max skew s'],
          base.correlations.map((x) => [x.left, x.right, x.r, x.n, x.max_skew_s])
        )
      else make(root, 'p', 'No variable channel pairs with at least 12 aligned readings.')
      make(
        root,
        'p',
        'Full recordings. n/a indicates a missing signal, unset threshold or insufficient evidence. Compare only equivalent units and time origins. Current steps include sensor and wiring effects. Peaks and correlation cannot establish root cause. No airworthiness assessment.'
      )
      $('jsonDx').disabled = $('printDx').disabled = false
    } catch (e) {
      $('dxMessage').textContent = e.message
    }
  }
  $('diagnose').onclick = () => {
    pause()
    if (runs[0]?.log !== data) runs = [{ log: data, name: $('name').textContent }]
    dialog.showModal()
    display()
  }
  $('exitDx').onclick = () => dialog.close()
  $('refreshDx').onclick = display
  $('floorV').onchange = $('ceilA').onchange = display
  $('clearDx').onclick = () => {
    runs.length = 1
    display()
  }
  $('compareDx').onclick = () => $('moreLogs').click()
  $('moreLogs').onchange = async (e) => {
    const files = Array.from(e.target.files)
    e.target.value = ''
    if (!files.length) return
    const base = runs[0]
    try {
      if (files.length > 4 || files.reduce((v, f) => v + f.size, 0) > 48e6)
        throw Error('Select up to 4 additional logs totaling 48 MB.')
      const extra = []
      for (const f of files) {
        const log = /\.(ulg|ulog|bin)$/i.test(f.name)
          ? Flight.binary(await f.arrayBuffer())
          : Flight.csv(await f.text())
        extra.push({ name: f.name, log })
      }
      if (base !== runs[0] || !dialog.open) return
      runs = [base, ...extra]
      display()
    } catch (err) {
      $('dxMessage').textContent = err.message
    }
  }
  $('printDx').onclick = () => window.print()
  $('jsonDx').onclick = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(reports, null, 2)], { type: 'application/json' })
    )
    a.download = 'flighttrace-diagnostics.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  if (location.hash === '#diagnostics') {
    const example = ['time_s,battery_v,current_a,accel_x']
    for (let k = 0; k < 3200; k++) {
      const i = 2 + 4 * (Math.floor(k / 200) % 2) + (k >= 2000 && k < 2050 ? 9 : 0)
      example.push([k / 200, 16 - 0.05 * i, i, Math.sin((2 * Math.PI * 37 * k) / 200)].join(','))
    }
    show(Flight.csv(example.join('\n')), 'Synthetic · Power transient', true)
    $('floorV').value = '15.5'
    $('ceilA').value = '8'
    $('diagnose').click()
  }
})()
