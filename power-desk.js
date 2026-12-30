'use strict'
;(() => {
  const api = globalThis.PowerReview
  function mount(root, design, close) {
    const engine = api.create()
    const initial = {
      ...api.sample,
      ...(design ? { massKg: design.massKg, areaM2: design.areaM2, spanM: design.spanM } : {}),
    }
    const labels = {
      headwindMps: 'Headwind · m/s',
      usableWh: 'Usable energy · Wh',
      altitudeM: 'Pressure altitude · m',
      deltaC: 'ISA offset · °C',
      massKg: 'Total mass · kg',
      areaM2: 'Wing area · m²',
      spanM: 'Span · m',
      clMax: 'Max lift coefficient',
      cd0: 'Zero-lift drag coeff.',
      oswald: 'Oswald efficiency',
      efficiency: 'Total drive efficiency',
      auxW: 'Auxiliaries · W',
      availableW: 'Electric power cap · W',
      stallMargin: 'Stall speed factor',
      maxSpeedMps: 'Speed limit · m/s',
    }
    root.className = 'ftw'
    root.innerHTML = `
 <div class="fw-head">
 <div><div class="fw-brand"><svg width="28" height="20" viewBox="0 0 28 20" aria-hidden="true"><path fill="currentColor" d="M1 2h26L14 18l2-10H6zm2 9h9l-1 6z"/></svg>SWORT <span>FlightTrace</span></div><h2>How far can it cruise?</h2><p data-i="source"></p></div>
 <div class="fw-actions"><button data-i="feedback">Give feedback</button><button data-i="exit">Close</button></div></div>
 <div class="fw-wrap">
 <div class="fw-prompt" data-i="task">Try the 60 km challenge. Change the headwind from 2 to 5 m/s. Would the example still cover the distance?</div>
 <div class="fw-body"><section class="fw-side">
 <div class="fw-line"><h3>Conditions</h3><button data-i="reset">Reset</button></div>
 <div class="fw-inputs" data-i="weather"></div><label class="fw-toggle"><input type="checkbox" data-i="stress">Test a weather range</label>
 <p data-i="rangehelp"></p>
 <details data-i="airframe"><summary>Aircraft &amp; propulsion</summary><p>Total mass includes the battery. Adjust it separately when the pack changes.</p><div class="fw-inputs" data-i="specs"></div></details>
 <details><summary>How it works</summary><p>In steady level flight, electrical power is auxiliary load plus drag times true airspeed divided by total drive efficiency. Drag includes both zero-lift and induced drag. The model searches feasible speeds for the lowest energy per ground kilometre. Endurance uses a separate minimum-power solution.</p>
 <p>Weather stress tests a single true airspeed across every combination of the displayed conditions. Electrical demand is largest at one of the density endpoints. The highest headwind produces the lowest forward speed. Ranges use double precision and the stated model, without a numerical error certificate.</p>
 <p>Assumes dry air, a parabolic drag polar, constant mass and efficiency, and straight level cruise below Mach 0.30. No climb, gusts, turns, reserve, changing pack voltage, terrain or return leg. For learning only. Do not plan a flight from these estimates.</p></details>
 </section>
 <section class="fw-view"><div class="fw-line"><span data-i="eyebrow" class="fw-kicker"></span><span data-i="status" class="fw-chip" role="status"></span></div>
 <div data-i="ok"><div class="fw-numbers">
 <div><strong data-i="km"></strong> km<p data-i="at"></p></div><div><strong data-i="mins"></strong> min<p data-i="slow"></p></div></div>
 <div class="fw-line"><h3>Energy per kilometre</h3><span class="fw-key">Wh/km</span></div>
 <svg class="fw-plot" role="img" aria-label="Energy per ground kilometre at feasible true airspeeds. The circle marks minimum energy per kilometre." viewBox="0 0 530 180" data-i="graph"></svg>
 <div class="fw-legend">True airspeed · m/s <span>● Best range</span></div>
 <div class="fw-reads"><div>Power at best range<b data-i="watts"></b></div><div>Speed window<b data-i="window"></b></div><div>Air density<b data-i="rho"></b></div></div>
 </div>
 <p class="fw-error" data-i="error" role="alert"></p>
 <div class="fw-insight"><h3>Engineering note</h3><p data-i="insight"></p>
 <button data-i="ai">Explain with on-device AI</button><p data-i="extra" role="status"></p></div>
 <p class="fw-note">Model estimate only. Level, one-way cruise with no reserve. <b>Never use for flight planning.</b></p></section></div>
 <section class="fw-transfer"><div><h3>Cross-check a teammate’s result</h3><p>Save all numeric inputs and results. A teammate can enter their own values and recheck the file. Unsigned JSON. Share only approved inputs.</p></div>
 <div class="fw-actions"><button data-i="save">Save case</button><button data-i="check">Recheck file</button><input data-i="file" type="file" accept=".json" hidden></div><p data-i="report" role="status"></p></section>
 <details class="fw-response" data-i="response"><summary>Send feedback on this experiment</summary>
 <p>Leave out personal information and private project data. Download your answers and reply to the person who invited you. Nothing is sent automatically.</p>
 <div class="fw-inputs"><label>Perspective<select data-i="role"><option>Individual</option><option>Educator or researcher</option><option>Student club</option><option>Engineering team</option></select></label>
 <label>Outcome<select data-i="outcome"><option>Finished alone</option><option>Needed help</option><option>Got stuck</option><option>Found a discrepancy</option></select></label></div>
 <label>What surprised you or slowed you down?<textarea rows="2" maxlength="1400" data-i="blocker"></textarea></label>
 <label>Which result would you check, and how?<textarea rows="2" maxlength="1400" data-i="checknote"></textarea></label>
 <button data-i="download">Download feedback only</button><span data-i="msg" role="status"></span></details>
 <footer>SWORT Aerospace &nbsp; / &nbsp; Continuum &nbsp; · &nbsp; Local evaluation &nbsp; / &nbsp; 01</footer></div>`
    const $ = (n) => root.querySelector('[data-i="' + n + '"]')
    const say = (k, s) => ($(k).textContent = s)
    const n = (a, d = 1) => a.toFixed(d)
    const each = Object.keys(labels)
    let version = 0,
      current,
      session
    say(
      'source',
      design
        ? 'Snapshot of nominal mass, area and span. Other parameters are illustrative.'
        : 'A fictional electric aircraft · Offline engineering exercise'
    )
    if (design)
      say(
        'task',
        'This is a separate 1 g cruise estimate. Check propulsion, mass and aerodynamic assumptions before comparing scenarios. Lift review limits are separate.'
      )
    $('exit').hidden = !close
    if (close) $('exit').onclick = close
    for (const [i, k] of each.entries()) {
      const field = document.createElement('label')
      field.textContent = labels[k]
      const input = document.createElement('input')
      input.type = 'number'
      input.step = 'any'
      input.dataset.i = k
      input.inputMode = 'decimal'
      field.append(input)
      $(i < 4 ? 'weather' : 'specs').append(field)
      input.oninput = refresh
    }
    function plot(r) {
      const curve = r.curve,
        top = Math.max(...curve.map((p) => p.whPerKm)),
        bottom = r.range.whPerKm
      const diff = Math.max(1e-9, top - bottom)
      const xv = (v) =>
        r.highMps === r.lowMps ? 275 : 61 + (449 * (v - r.lowMps)) / (r.highMps - r.lowMps)
      const yv = (v) => 135 - (110 * (v - bottom)) / diff
      let grid = ''
      for (let i = 0; i < 3; i++) {
        const y = 135 - 55 * i
        grid +=
          '<path d="M61 ' +
          y +
          ' H510" stroke="#dbe3df"/><text x="54" y="' +
          (y + 4) +
          '" text-anchor="end">' +
          Number((bottom + (diff * i) / 2).toPrecision(3)) +
          '</text>'
      }
      for (let i = 0; i <= 4; i++) {
        const v = r.lowMps + ((r.highMps - r.lowMps) * i) / 4
        if (!i || r.lowMps !== r.highMps)
          grid += '<text text-anchor="middle" x="' + xv(v) + '" y="162">' + n(v) + '</text>'
      }
      const line = [...curve, r.range]
        .sort((a, b) => a.speedMps - b.speedMps)
        .map((p) => xv(p.speedMps) + ',' + yv(p.whPerKm))
        .join(' ')
      $('graph').innerHTML =
        '<g font-size="13" fill="#53675f">' +
        grid +
        '</g><polyline points="' +
        line +
        '" stroke="#087258" stroke-width="3.1" fill="none"/><circle cx="' +
        xv(r.range.speedMps) +
        '" cy="' +
        yv(r.range.whPerKm) +
        '" r="6.4" stroke="white" stroke-width="2" fill="#e56224"/>'
    }
    function refresh() {
      version++
      session?.destroy()
      session = null
      const x = Object.fromEntries(each.map((k) => [k, $(k).valueAsNumber]))
      const stress = $('stress').checked,
        r = engine.solve(x, stress)
      current = { x, stress, r }
      for (const k of ['extra', 'report', 'error']) say(k, '')
      $('save').disabled = $('check').disabled = $('ai').disabled = !r.ok
      $('ok').hidden = !r.ok
      const w = api.weather(x, stress)
      say(
        'rangehelp',
        stress && r.ok
          ? 'Altitude ' +
              w.altitudeM.join(' to ') +
              ' m, offset ' +
              w.deltaC.join(' to ') +
              ' °C, wind ' +
              w.headwindMps.join(' to ') +
              ' m/s.'
          : 'Positive wind opposes travel. Use negative values for a tailwind.'
      )
      say('eyebrow', stress ? 'Worst case at one speed' : 'Single weather case')
      $('status').dataset.pass = r.ok && r.range.rangeKm >= 60 ? 'yes' : 'no'
      if (!r.ok) {
        say('status', 'Check inputs')
        say('error', r.reason)
        say(
          'insight',
          r.minimumPowerW
            ? 'The minimum estimated draw is ' +
                n(r.minimumPowerW) +
                ' W. Revisit the power budget.'
            : 'Check the operating limits and the aircraft inputs. The previous result is hidden until this case is feasible.'
        )
        const invalid = each.find((k) => !Number.isFinite(x[k]) || r.reason.includes(k))
        if (invalid && each.indexOf(invalid) >= 4) $('airframe').open = true
        return
      }
      const a = r.range,
        b = r.endurance
      say('status', a.rangeKm >= 60 ? '60 km covered' : 'Below 60 km')
      say('km', n(a.rangeKm, 2))
      say('mins', n(b.enduranceMin))
      say('at', 'Best range at ' + n(a.speedMps, 2) + ' m/s')
      say('slow', 'Best endurance at ' + n(b.speedMps, 2) + ' m/s')
      say('watts', n(a.powerW) + ' W')
      say('window', n(r.lowMps) + ' to ' + n(r.highMps) + ' m/s')
      say(
        'rho',
        (stress ? r.densityRangeKgM3.map((y) => n(y, 3)).join(' to ') : n(r.densityKgM3, 3)) +
          ' kg/m³'
      )
      const margin = x.usableWh - a.whPerKm * 60
      say(
        'insight',
        'At ' +
          n(a.whPerKm, 3) +
          ' Wh/km the 60 km leg ' +
          (margin >= 0 ? 'leaves ' + n(margin) + ' Wh.' : 'needs ' + n(-margin) + ' Wh more.') +
          ' ' +
          (stress
            ? 'A single speed must work throughout the weather range.'
            : 'Holding the energy budget fixed, a headwind cuts ground distance per battery charge.')
      )
      plot(r)
    }
    function reset() {
      for (const k of each) $(k).value = initial[k]
      $('stress').checked = false
      refresh()
    }
    $('reset').onclick = reset
    $('stress').onchange = refresh
    function save(name, body, type) {
      const a = document.createElement('a'),
        url = URL.createObjectURL(new Blob([body], { type }))
      a.download = name
      a.href = url
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 3000)
    }
    $('save').onclick = () =>
      save(
        'FlightTrace-Case.json',
        JSON.stringify(api.record(current.x, current.stress)),
        'application/json'
      )
    $('check').onclick = () => $('file').click()
    $('file').onchange = async (e) => {
      const f = e.target.files[0],
        ticket = ++version
      e.target.value = ''
      if (!f) return
      try {
        if (f.size > 8192) throw Error('Use the original small JSON file.')
        const raw = await f.text()
        if (ticket !== version) return
        api.review(current.x, current.stress, raw)
        say('report', 'Matched a fresh local calculation. This checks reproducibility only.')
      } catch (err) {
        if (ticket === version) say('report', 'Held. ' + err.message)
      }
      if (ticket === version) $('ai').disabled = !current.r.ok
    }
    $('feedback').onclick = () => {
      $('response').open = true
      $('response').scrollIntoView({ block: 'start' })
      $('role').focus({ preventScroll: true })
    }
    $('download').onclick = () => {
      const a = $('blocker').value.trim(),
        b = $('checknote').value.trim()
      if (!a && !b) {
        say('msg', ' Add at least one comment.')
        return
      }
      save(
        'FlightTrace-Feedback.txt',
        [
          'FlightTrace / Cruise review 1',
          $('role').value,
          $('outcome').value,
          'Friction',
          a,
          'Independent check',
          b,
        ].join('\n'),
        'text/plain'
      )
      say('msg', ' Review the text before sharing.')
    }
    $('ai').onclick = async () => {
      const ticket = version,
        LM = globalThis.LanguageModel
      const fallback =
        'No ready local model. The calculation and engineering note above work offline.'
      $('ai').disabled = true
      say('extra', 'Checking the browser for an installed model…')
      let model
      try {
        if (!LM || (await LM.availability()) !== 'available') throw Error()
        if (version !== ticket) return
        model = await LM.create()
        if (version !== ticket) return
        session = model
        const note = await model.prompt(
          'Explain in two short sentences the distinction between energy per distance and minimum electrical power in a simulated level cruise. No advice or new numbers. Context from the model: ' +
            $('insight').textContent
        )
        if (version === ticket) say('extra', 'AI explanation · check against the model. ' + note)
      } catch {
        if (version === ticket) say('extra', fallback)
      } finally {
        if (session === model) session = null
        model?.destroy()
        if (ticket === version) $('ai').disabled = false
      }
    }
    reset()
    return {
      dispose() {
        version++
        session?.destroy()
        session = null
      },
      stats: engine.stats,
    }
  }
  function open(design) {
    const d = document.createElement('dialog')
    d.id = 'ft-air'
    d.setAttribute('aria-label', 'Electric cruise review')
    document.body.append(d)
    const ui = mount(d, design, () => d.close())
    d.onclose = () => {
      ui.dispose()
      d.remove()
    }
    d.showModal()
  }
  globalThis.FlightBench = { open, mount }
})()
