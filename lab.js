'use strict'
;(() => {
  let capture = new Capture(),
    mode = '',
    timer,
    reader,
    stopping = false
  let source = '',
    tick = 0,
    pulseEnd = 0,
    saved = true
  const voltage = 'Battery · V'
  const noise = (key) => ({ 'Battery · V': 0.025, 'Current · A': 0.1, Satellites: 0.5 })[key] ?? 0

  function controls() {
    const busy = Boolean(mode),
      ready = capture.rows.length >= 2
    $('simulate').disabled = $('baud').disabled = $('parse').disabled = busy
    $('serial').disabled = busy || !navigator.serial
    $('pulse').disabled = mode !== 'simulator' || tick < pulseEnd
    $('stop').disabled = !busy || stopping || (mode === 'serial' && !reader)
    $('raw').disabled = $('review').disabled = busy || !ready
    $('leave').disabled = busy
  }

  function redraw() {
    const { rows, header, index, skipped } = capture
    controls()
    if (header.length && $('signal').disabled) {
      const options = header.flatMap((key, i) => (i === index ? [] : [new Option(key, i)]))
      $('signal').replaceChildren(...options)
      $('signal').disabled = false
      if (header.includes('battery_v')) $('signal').value = header.indexOf('battery_v')
    }
    $('liveStats').textContent =
      rows.length.toLocaleString() + ' samples  /  ' + skipped + ' rejected'
    $('readout').textContent = ''
    $('liveFlag').textContent = ''
    const { w, h, c, restore } = layer($('wave'))
    if (!rows.length) {
      c.fillStyle = '#9cb2c9'
      c.fillText('Start the simulator or connect a logger', 10, h / 2)
      restore()
      return
    }
    const key = +$('signal').value,
      s = capture.series(key)
    s.gap = Flight.gapLimit(s.t)
    const min = Math.min(...s.v),
      max = Math.max(...s.v)
    const first = s.t[0],
      last = s.t.at(-1)
    const x = (t) => 57 + ((t - first) / (last - first || 1)) * (w - 69)
    const y = (v) => 14 + (max === min ? 0.5 : (max - v) / (max - min)) * (h - 42)
    for (let i = 0; i < 5; i++) {
      const row = 14 + (i * (h - 42)) / 4
      line(c, 57, row, w - 12, row, '#23384c')
      c.fillStyle = '#93abc1'
      c.fillText(fmt(max - (i * (max - min)) / 4), 0, row + 4, 52)
    }
    c.fillText(fmt(first) + ' s', 57, h - 6)
    c.textAlign = 'right'
    c.fillText(fmt(last) + ' s', w - 10, h - 6)
    const result = Inspector.scan(s, {
      floor: noise(
        header[key] === 'battery_v'
          ? voltage
          : header[key] === 'current_a'
            ? 'Current · A'
            : header[key]
      ),
    })
    for (const e of result.episodes) {
      c.fillStyle = '#ffb47733'
      c.fillRect(x(e.start), 8, Math.max(2, x(e.end) - x(e.start)), h - 32)
    }
    c.beginPath()
    s.t.forEach((t, i) => {
      if (!i || t - s.t[i - 1] > s.gap) c.moveTo(x(t), y(s.v[i]))
      else c.lineTo(x(t), y(s.v[i]))
    })
    c.strokeStyle = colors[0]
    c.lineWidth = 2
    c.stroke()
    dot(c, x(last), y(s.v.at(-1)), 3, colors[0])
    restore()
    $('readout').textContent = fmt(s.v.at(-1))
    $('liveStats').textContent += '  /  Showing last ' + s.t.length
    const recent = result.episodes.reduce((a, b) => (!a || a.end < b.end ? b : a), null)
    $('liveFlag').textContent = recent
      ? 'Change at ' +
        fmt(recent.time) +
        ' s · ' +
        fmt(recent.value) +
        ' vs baseline ' +
        fmt(recent.center)
      : result.evaluated
        ? 'No sustained changes in view'
        : 'Building local baseline…'
  }

  function beginCapture(kind) {
    if (!saved && capture.rows.length && !confirm('Replace the unsaved capture?')) return false
    capture = new Capture()
    source = mode = kind
    saved = false
    $('signal').disabled = true
    $('signal').replaceChildren(new Option('Awaiting samples'))
    $('manual').open = false
    $('state').textContent = kind === 'serial' ? 'Waiting for device…' : 'Simulated · 20 Hz'
    redraw()
    return true
  }

  function finish(message) {
    clearInterval(timer)
    mode = ''
    stopping = false
    $('state').textContent = message || 'Stopped · ' + source
    redraw()
  }

  function simulate(n) {
    for (let i = 0; i < n; i++) {
      const t = tick / 20,
        pulse = tick < pulseEnd
      const amps = 6 + Math.sin(t * 2) + (pulse ? 8 : 0)
      const volts = 16.5 - amps * 0.036 + 0.008 * Math.sin(t * 11) - (pulse ? 0.6 : 0)
      capture.push(
        [t, volts.toFixed(4), amps.toFixed(3), (25 + Math.sin(t)).toFixed(3)].join(',') + '\n'
      )
      tick++
    }
    redraw()
  }

  $('simulate').onclick = () => {
    if (!beginCapture('simulator')) return
    tick = pulseEnd = 0
    capture.push('time_s,battery_v,current_a,temp_c\n')
    simulate(160)
    timer = setInterval(() => {
      try {
        simulate(4)
      } catch (e) {
        finish(e.message)
      }
    }, 200)
  }
  $('pulse').onclick = () => {
    pulseEnd = tick + 40
    controls()
  }

  $('serial').onclick = async () => {
    if (!beginCapture('serial')) return
    let port, message
    try {
      port = await navigator.serial.requestPort()
      await port.open({ baudRate: Number($('baud').value) })
      reader = port.readable.getReader()
      $('state').textContent = 'Receiving · USB serial'
      controls()
      const decoder = new TextDecoder()
      timer = setInterval(redraw, 250)
      while (!stopping) {
        const { value, done } = await reader.read()
        if (done) break
        capture.push(decoder.decode(value, { stream: true }))
      }
      if (capture.pending) message = 'Stopped · incomplete last line omitted'
    } catch (e) {
      message = e.name === 'NotFoundError' ? 'No device selected' : e.message
    } finally {
      if (reader) {
        try {
          await reader.cancel()
        } catch {}
        reader.releaseLock()
        reader = null
      }
      if (port) {
        try {
          await port.close()
        } catch {
          message ||= 'Check device connection'
        }
      }
      finish(message)
    }
  }
  $('stop').onclick = async () => {
    if (mode === 'simulator') return finish()
    stopping = true
    controls()
    try {
      await reader?.cancel()
    } catch {}
  }
  $('lab').oncancel = (e) => {
    if (mode) e.preventDefault()
  }
  $('leave').onclick = () => $('lab').close()
  $('signal').onchange = redraw
  $('live').onclick = () => {
    modal('lab')
    $('support').textContent = navigator.serial
      ? 'Numeric CSV or JSON lines only. Opening a serial port can reset a board. Use a bench logger.'
      : 'USB serial requires a compatible browser. Try desktop Chrome or Edge over HTTPS, or paste data below.'
    redraw()
  }
  $('raw').onclick = () => {
    download(
      [capture.csv()],
      'csv',
      'text/csv',
      'flighttrace-' + source + '-' + Date.now() + '.csv'
    )
    saved = true
  }

  function openText(text, name) {
    const log = Flight.csv(text)
    worker?.terminate()
    job++
    $('lab').close()
    show(log, name)
    $('type').textContent = name + ' / ' + keys.length + ' channels'
    $('name').scrollIntoView({ block: 'nearest' })
  }
  $('review').onclick = () => {
    try {
      openText(capture.csv(), source === 'serial' ? 'USB capture' : 'Simulated capture')
    } catch (e) {
      $('state').textContent = e.message
    }
  }
  $('fill').onclick = () => {
    const lines = demoCSV().split('\n')
    $('paste').value = [lines[0], ...lines.slice(1701, 1981)].join('\n')
  }
  $('parse').onclick = () => {
    try {
      let text = $('paste').value
      if (text.length > 4000000) throw Error('For larger inputs, use Open log.')
      if (text.trimStart().startsWith('{')) {
        const input = new Capture()
        input.push(text + '\n')
        if (input.skipped)
          throw Error(input.skipped + ' invalid rows. Check the serial format below.')
        text = input.csv()
      }
      openText(text, 'Pasted recording')
      $('pasteError').textContent = ''
    } catch (e) {
      $('pasteError').textContent = e.message
    }
  }

  let referenceModel, lastLog, report
  function run() {
    $('findings').replaceChildren()
    $('evidence').disabled = true
    const key = $('target').value,
      s = data.signals[key]
    const baseline = referenceModel?.key === key ? referenceModel : null
    $('forget').disabled = !referenceModel
    $('model').textContent = baseline
      ? 'Fixed reference · ' +
        baseline.name +
        ' · ' +
        stamp(baseline.start) +
        ' to ' +
        stamp(baseline.end) +
        ' · median ' +
        fmt(baseline.center)
      : 'Rolling reference · previous 12 to 40 bins' +
        (referenceModel ? ' · stored reference applies only to ' + referenceModel.key : '')
    $('floor').disabled = Boolean(baseline)
    try {
      const floor = baseline ? baseline.floor : $('floor').valueAsNumber
      const scan = Inspector.scan(s, {
        start,
        end,
        threshold: +$('sensitivity').value,
        floor,
        baseline,
      })
      report = { channel: key, ...scan }
      if (baseline) {
        const { name, ...anonymous } = baseline
        report.baseline = anonymous
      }
      $('evidence').disabled = false
      $('result').textContent = !scan.evaluated
        ? 'Too little continuous data. Expand the interval or learn a reference.'
        : scan.total +
          (scan.total === 1 ? ' sustained change · ' : ' sustained changes · ') +
          scan.evaluated +
          ' bins evaluated · ' +
          fmt(scan.width) +
          ' s bins' +
          (scan.total > 50 ? ' · top 50 shown' : '')
      for (const e of scan.episodes) {
        const button = node('button', '', $('findings'))
        node(
          'strong',
          stamp(e.start) +
            ' to ' +
            stamp(e.end) +
            '  /  ' +
            e.direction +
            '  /  score ' +
            fmt(e.score),
          button
        )
        node(
          'span',
          key + ' · ' + fmt(e.value) + ' vs ' + fmt(e.center) + ' at ' + stamp(e.time),
          button
        )
        const other = key === voltage ? 'Current · A' : voltage
        const pair = other !== key && data.signals[other]
        if (pair) {
          const sample = reading(pair, e.time, start, end)
          if (sample) {
            e.context = { key: other, ...sample }
            node('span', other + ' · ' + fmt(sample.v) + ' at ' + stamp(sample.t), button)
          }
        }
        button.onclick = () => {
          $('scanDlg').close()
          plot(pair ? [key, other] : [key])
          center(Math.max(15, e.end - e.start + 8), (e.start + e.end) / 2)
          seek(e.time)
          $('tools').scrollIntoView({ block: 'nearest' })
        }
      }
    } catch (e) {
      $('result').textContent = e.message
    }
  }
  function select() {
    const key = $('target').value
    $('floor').value = referenceModel?.key === key ? referenceModel.floor : noise(key)
    run()
  }
  $('inspect').onclick = () => {
    if (lastLog !== keys) {
      $('target').replaceChildren(...keys.map((k) => new Option(k, k)))
      $('target').value = keys.includes(referenceModel?.key)
        ? referenceModel.key
        : keys.includes(voltage)
          ? voltage
          : plotted()[0]
      lastLog = keys
    }
    $('scanScope').textContent =
      intervalLabel() + ' · choose a change to inspect its surrounding samples.'
    modal('scanDlg')
    select()
  }
  $('learn').onclick = () => {
    try {
      const key = $('target').value,
        floor = $('floor').valueAsNumber
      if (!(floor >= 0)) throw Error('Enter a nonnegative scale floor.')
      referenceModel = {
        key,
        floor,
        name: $('name').textContent,
        ...Inspector.learn(data.signals[key], start, end, floor),
      }
      run()
    } catch (e) {
      $('result').textContent = e.message
    }
  }
  $('forget').onclick = () => {
    referenceModel = null
    select()
  }
  $('scan').onclick = run
  $('target').onchange = select
  $('sensitivity').onchange = run
  $('floor').oninput = run
  $('evidence').onclick = () =>
    download(
      [JSON.stringify(report, null, 2)],
      'json',
      'application/json',
      'flighttrace-findings.json'
    )
})()
