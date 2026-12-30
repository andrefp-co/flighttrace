'use strict'
// The receiver supplies its own model and limits. Imported files never change the inputs.
;(() => {
  const F = globalThis.ContinuumFleet
  const fields = [
    ['massKg', 'Mass', 'kg', 1.8],
    ['areaM2', 'Wing area', 'm²', 0.54],
    ['spanM', 'Span', 'm', 1.6],
    ['addedPct', 'Added mass', '%', 10],
    ['density', 'Min. density', 'kg/m³', 1],
    ['speedMps', 'Min. airspeed', 'm/s', 18],
    ['loadFactor', 'Peak load', 'g', 1],
    ['limit', 'Lift limit', 'CL', 1],
  ]
  const id = (k) => 'ct-' + k
  const custom = { id: 'input', name: 'Manual · example inputs', source: 'Editable SI example' }
  for (const [k, , , v] of fields.slice(0, 3)) custom[k] = v
  custom.speedMps = 18
  function open(design, extra) {
    const current = design ? F.fromDesign(design) : null
    const entries = [...(current ? [current] : []), ...F.models, custom]
    const dlg = document.createElement('dialog')
    dlg.id = 'ct-lab'
    dlg.setAttribute('aria-labelledby', 'ct-title')
    dlg.innerHTML =
      '<div class="ct-top"><div><small>CONTINUUM &nbsp; / &nbsp; LOCAL REVIEW</small><h2 id="ct-title">Lift requirement</h2></div><button id="ct-close" type="button">Close</button></div>' +
      '<div class="ct-main"><div class="ct-grid"><div><label for="ct-aircraft">Aircraft inputs</label><select id="ct-aircraft"></select><p id="ct-source"></p><div class="ct-inputs"></div></div>' +
      '<div class="ct-output"><small>WORST CASE</small><h3 id="ct-decision" role="status"></h3><p id="ct-explain"></p><svg id="ct-chart" viewBox="0 0 310 152" role="img" aria-label="Required lift coefficient versus true airspeed"></svg><p>Required CL at the minimum speed</p><b id="ct-peak"></b><p>Speed required by the chosen limit</p><b id="ct-speed"></b></div></div>' +
      '<div class="ct-commands"><button id="ct-power" type="button">Cruise energy</button><button id="ct-save">Save evidence</button><button id="ct-read">Check evidence</button><input id="ct-file" type="file" accept=".json" hidden><button id="ct-reset">Reset</button></div>' +
      '<p id="ct-check" role="status"></p><details><summary>What this checks</summary><p>For fixed area, lift demand increases with mass and positive load factor. It falls as airspeed or density increases. One corner therefore bounds every case from the starting mass to the added load, density up to 1.225 kg/m³, load from 1 g to the peak and speeds at or above the minimum.</p><p>The chart samples the formula for display. Independent checks cross-multiply the force balance with exact decimal inputs and test both endpoints of each interval. Span is recorded for identity. The calculation assumes constant gravity of 9.80665 m/s². The supplied CL limit is illustrative. This does not predict stall, drag, propulsion, trim or flight safety.</p><p>Evidence is unsigned and includes the model values shown here. Only use files from trusted sources. Match all inputs before opening a saved file. No file is uploaded.</p></details>' +
      '<details id="ct-course"><summary>Check a continuous transition</summary><p>Start at nominal mass, 1 g, density 1.225 kg/m³ and the selected minimum speed. Change load, mass and density linearly to your limits while accelerating to 120% of that speed. Each interval below is a percentage of this illustrative path.</p><p id="ct-legs"></p></details><div class="ct-extra"></div></div>'
    const el = (k) => dlg.querySelector('#' + id(k))
    const select = el('aircraft')
    for (const m of entries) select.add(new Option(m.name, m.id))
    select.hidden = entries.length === 1
    if (select.hidden) dlg.querySelector('[for="ct-aircraft"]').textContent = 'Editable SI inputs'
    for (const [key, title, unit, v] of fields) {
      const label = document.createElement('label'),
        input = document.createElement('input')
      label.textContent = title + ' · ' + unit
      input.type = 'number'
      input.id = id(key)
      input.step = 'any'
      input.value = v
      input.inputMode = 'decimal'
      label.append(input)
      dlg.querySelector('.ct-inputs').append(label)
    }
    let record,
      epoch = 0
    const read = (k) => el(k).valueAsNumber
    const number = (x) => x.toFixed(8)
    const show = (k, s) => {
      el(k).textContent = s
    }
    function graph(p) {
      const { limit, speedMps } = p.request,
        peak = p.result.peakCL[1],
        roof = Math.max(peak, limit) * 1.12
      const y = (v) => 113 - (100 * v) / roof
      const line = Array.from(
        { length: 101 },
        (_, i) => (i ? 'L' : 'M') + (12 + 2.84 * i) + ' ' + y(peak / (1 + i / 100) ** 2)
      ).join(' ')
      const tick = (x) => String(Number(x.toPrecision(4)))
      el('chart').innerHTML =
        '<path d="M12 14 V113 H296" fill="none" stroke="#587076"/><path d="M12 ' +
        y(limit) +
        ' H296" stroke="#ecab68" stroke-dasharray="4 3"/><path d="' +
        line +
        '" fill="none" stroke="#7ee6cc" stroke-width="2.5"/><g fill="#c6d5d8" font-size="11"><text x="12" y="132">' +
        tick(speedMps) +
        ' m/s</text><text x="296" y="132" text-anchor="end">' +
        tick(speedMps * 2) +
        ' m/s</text><text x="296" y="' +
        (y(limit) - 5) +
        '" text-anchor="end" fill="#ecab68">CL limit</text></g>'
    }
    const chosen = () => entries[select.selectedIndex]
    function evaluate() {
      epoch++
      record = null
      el('power').disabled = el('save').disabled = el('read').disabled = true
      el('chart').replaceChildren()
      for (const k of ['legs', 'speed', 'peak', 'check', 'decision', 'explain']) show(k, '')
      try {
        const m = chosen(),
          q =
            m === custom
              ? F.fromDesign({
                  name: 'Manual design',
                  massKg: read('massKg'),
                  areaM2: read('areaM2'),
                  spanM: read('spanM'),
                  speedMps: read('speedMps'),
                })
              : m === current
                ? current
                : m.id
        const opts = Object.fromEntries(fields.slice(3).map(([k]) => [k, read(k)]))
        const packet = F.run(q, opts),
          report = F.verify(q, opts, packet)
        if (report.status !== 'pass') throw Error(report.reason)
        const r = packet.result
        const ok = r.decision === 'within'
        show('decision', ok ? 'Within limit' : 'Limit exceeded')
        el('decision').dataset.pass = String(ok)
        show(
          'explain',
          'At ' + read('loadFactor') + ' g with ' + read('addedPct') + '% added mass.'
        )
        graph(packet)
        show('peak', r.peakCL.map(number).join(' to '))
        show('speed', r.minSpeedMps.map(number).join(' to ') + ' m/s')
        show('check', 'Checked locally. Both output intervals and the limit decision agree.')
        const T = globalThis.ContinuumLiftPath
        const route = {
          limit: opts.limit,
          speedMps: [opts.speedMps, Number((opts.speedMps * 1.2).toPrecision(15))],
          density: [1.225, opts.density],
          massRatio: [1, Number((1 + opts.addedPct / 100).toPrecision(15))],
          loadFactor: [1, opts.loadFactor],
        }
        const path = T.classify(packet.request.model, route)
        const check = T.verify(packet.request.model, route, path)
        if (check.status !== 'pass') throw Error('Transition held. ' + check.reason)
        show(
          'legs',
          path.regions
            .map(
              (r) =>
                r.state +
                ' from ' +
                (r.lo * 100).toFixed(6) +
                '% to ' +
                (r.hi * 100).toFixed(6) +
                '%'
            )
            .join(' · ') +
            '. Endpoints shown rounded. The exported file covers the independent ranges only.'
        )
        record = { q, opts, packet }
        el('power').disabled = ['c172p', '787-8'].includes(m.id)
        el('power').title = el('power').disabled
          ? 'Electric aircraft only. Select another input.'
          : 'Snapshot nominal mass and geometry for a separate electric estimate'
        el('save').disabled = el('read').disabled = false
      } catch (e) {
        el('decision').dataset.pass = 'false'
        show('decision', 'Check inputs')
        show('explain', e.message)
      }
    }
    function choose() {
      const m = chosen()
      show('source', m.source)
      for (const [k, , , v] of fields.slice(0, 3)) {
        el(k).value = m[k] ?? v
        el(k).readOnly = m !== custom
      }
      el('speedMps').value = m.speedMps
      evaluate()
    }
    select.onchange = choose
    for (const [k] of fields) el(k).oninput = evaluate
    el('reset').onclick = () => {
      for (const [k, , , v] of fields) el(k).value = v
      choose()
    }
    el('power').onclick = () => {
      if (record && !el('power').disabled) globalThis.FlightBench.open(record.packet.request.model)
    }
    el('save').onclick = () => {
      if (!record) return
      const link = document.createElement('a')
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(record.packet)], { type: 'application/json' })
      )
      link.href = url
      link.download = 'continuum-lift.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
    }
    el('read').onclick = () => el('file').click()
    el('file').onchange = async (e) => {
      const f = e.target.files[0],
        when = ++epoch
      e.target.value = ''
      if (!f || !record) return
      try {
        if (f.size > 16384) throw Error('File exceeds the review budget.')
        const raw = await f.text()
        if (when !== epoch) return
        const packet = JSON.parse(raw)
        if (JSON.stringify(packet) !== raw) throw Error('Use the original exported JSON format.')
        const r = F.verify(record.q, record.opts, packet)
        if (r.status !== 'pass') throw Error(r.reason)
        show('check', 'Imported evidence verified against these local inputs.')
      } catch (err) {
        if (when === epoch) show('check', 'Evidence held. ' + err.message)
      }
    }
    el('close').onclick = () => dlg.close()
    dlg.onclose = () => {
      epoch++
      dlg.remove()
    }
    document.body.append(dlg)
    if (extra) extra(dlg.querySelector('.ct-extra'))
    choose()
    dlg.showModal()
  }
  globalThis.ContinuumReviewUI = { open }
  function init() {
    const button = document.getElementById('ct-open')
    if (button) button.onclick = () => open()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init)
  else init()
})()
