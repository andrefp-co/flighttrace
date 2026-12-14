'use strict'
;(() => {
  const dialog = $('reviewWindow'),
    prompt = $('proposal'),
    status = $('revStatus')
  const keys = [
    'peakA',
    'travelMm',
    'atMs',
    'minSpeed',
    'radiusMm',
    'usableWh',
    'heatCapacity',
    'maxRise',
  ]
  let result,
    undo,
    source,
    turn = 0
  const valid = () => JSON.stringify(Lab.save()) === source
  const fmt = (n) => (n == null ? 'n/a' : Number(n.toPrecision(5)))
  function reset(message) {
    turn++
    result = null
    $('revOutput').hidden = true
    status.textContent = message
    $('revUndo').disabled = !undo || undo.after !== JSON.stringify(Lab.save())
  }
  function draw() {
    if (!result || !dialog.open) return
    const { baseline, candidate } = result
    const lines = [baseline, candidate].map((item) =>
      Circuit.run(item.config).rows.map((r) => ({ t: r.t, mm: r.x * 1000 }))
    )
    graph(
      ...canvas('revCanvas'),
      lines,
      't',
      'mm',
      0,
      baseline.config.duration,
      result.limits.atMs / 1000,
      1,
      { label: 'Current · mm', referenceLabel: 'Proposed · mm' }
    )
  }
  function render() {
    const { baseline: a, candidate: b, edits, limits } = result
    const table = $('revTable')
    table.replaceChildren()
    function row(label, x, y) {
      const tr = add(table, 'tr')
      for (const item of [label, x, y]) add(tr, 'td', item)
      return tr
    }
    const verdict = row('Sampled checks', a.verdict, b.verdict)
    for (const cell of [...verdict.cells].slice(1)) cell.dataset.pass = cell.textContent === 'Pass'
    for (const [key, title] of [
      ['peakA', 'Peak |current| · A'],
      ['travelMm', 'Travel at ' + limits.atMs + ' ms · mm'],
      ['speed', 'Speed at check · m/s'],
      ['torqueNm', 'Equivalent peak torque · N m'],
      ['inertiaKgM2', 'Reflected inertia · kg m²'],
      ['heatJ', 'Resistor loss · J'],
      ['riseK', 'Adiabatic rise · K'],
      ['equivalentHours', 'Energy budget · h at repeated mean draw'],
      ['energyJ', 'Source energy · J'],
      ['currentMarginA', 'Current margin · A'],
      ['travelMarginMm', 'Travel margin · mm'],
    ]) {
      row(title, fmt(a.nominal[key]), fmt(b.nominal[key]))
      // The sampled peak grows as the time step shrinks. Show where that trend points.
      if (key === 'peakA' && (a.extrapolated || b.extrapolated))
        row(
          'Peak |current| at zero step, estimated · A',
          a.extrapolated ? fmt(a.extrapolated.peakA) : 'n/a',
          b.extrapolated ? fmt(b.extrapolated.peakA) : 'n/a'
        )
    }
    status.textContent = edits
      .map((e) => e.key + '   ' + e.before + ' → ' + e.after + ' ' + e.units)
      .join('   /   ')
    if ([a.verdict, b.verdict].includes('Step sensitive'))
      status.textContent +=
        '   /   Step sensitive: the result changes sides of a limit as the time step shrinks, so it is not a pass.'
    $('revDetail').textContent =
      (b.refined
        ? 'At twice the steps, proposed peak is ' +
          fmt(b.refined.peakA) +
          ' A and travel is ' +
          fmt(b.refined.travelMm) +
          ' mm.'
        : 'Reduce Steps to 5000 or fewer to check at twice the resolution.') +
      ' Negative margins miss the selected limits. Sampled model only, without thermal or hardware validation.'
    const setup = b.config
    $('revModel').textContent =
      'SWORT FlightTrace · ' +
      $('projectName').value +
      ' · ' +
      new Date().toISOString().slice(0, 10) +
      ' · ' +
      result.schema +
      '\nProposed model · ' +
      setup.mass +
      ' kg · ' +
      setup.friction +
      ' N s/m · ' +
      setup.spring +
      ' N/m · ' +
      setup.duration +
      ' s · ' +
      setup.steps +
      ' steps.\nLimits and assumptions · ' +
      Object.entries(limits)
        .map(([k, v]) => k + ' ' + v)
        .join(' · ') +
      '\nRetain the JSON review for the controller, netlist and full-precision outputs.'
    $('revOutput').hidden = false
    draw()
  }
  function limits() {
    return Object.fromEntries(keys.map((k) => [k, $(k).valueAsNumber]))
  }
  async function compare() {
    reset('Comparing…')
    const token = turn
    source = JSON.stringify(Lab.save())
    const base = JSON.parse(source)
    let request = prompt.value
    try {
      try {
        DesignReview.propose(base, request)
      } catch (parseError) {
        if (!globalThis.LanguageModel || (await LanguageModel.availability()) !== 'available')
          throw parseError
        const model = await LanguageModel.create()
        try {
          request = (
            await model.prompt(
              'Translate a single design change into comma-separated absolute assignments only. Allowed names: mass in kg, damping in N s/m, spring in N/m, resistor IDs in ohm or voltage IDs in V. Example: Mass 2 kg, R1 3 ohm. If ambiguous output INVALID. No explanation. Request: ' +
                request
            )
          ).trim()
        } finally {
          model.destroy()
        }
      }
      if (turn !== token || !dialog.open) return
      result = DesignReview.run({ base, request, limits: limits() })
      render()
      if (request !== prompt.value)
        status.textContent = 'On-device AI interpretation · ' + status.textContent
    } catch (e) {
      if (turn === token) reset(e.message)
    }
  }
  function open(text) {
    if (text) prompt.value = text
    dialog.showModal()
    compare()
  }
  function load(cfg) {
    Lab.restore(cfg)
    for (const id of ['net', 'controller'])
      $(id).dispatchEvent(new Event('input', { bubbles: true }))
    $('labTab').click()
    $('solve').click()
  }
  $('revApply').onclick = () => {
    if (!result || !valid()) return reset('Bench changed. Compare again.')
    const before = Lab.save()
    load(result.candidate.config)
    undo = { before, after: JSON.stringify(Lab.save()) }
    dialog.close()
  }
  $('gridStudy').onclick = () => {
    if (!result || !valid()) return reset('Compare a payload change first.')
    try {
      const choices = DesignReview.tune(result),
        best = choices[0]
      if (!best) {
        status.textContent =
          'No tested gain pair met the selected limits at both resolutions and at the zero-step estimate.'
        return
      }
      if (best.kp !== 24 || best.kd !== 3) {
        prompt.value =
          result.request.trim().replace(/[.?!]$/, '') + ', gains ' + best.kp + ' ' + best.kd
        compare()
      }
      status.textContent +=
        ' · ' +
        choices.length +
        '/9 passed twice. Lowest nominal draw uses Kp ' +
        best.kp +
        ', Kd ' +
        best.kd +
        '. Check the full trajectory before applying.'
    } catch (e) {
      status.textContent = e.message
    }
  }
  $('revUndo').onclick = () => {
    if (!undo || undo.after !== JSON.stringify(Lab.save()))
      return reset('Bench changed. Undo unavailable.')
    load(undo.before)
    undo = null
    dialog.close()
  }
  $('revDownload').onclick = () =>
    downloadText('flighttrace-review.json', JSON.stringify(result, null, 2))
  $('revPrint').onclick = () => window.print()
  $('revImport').onclick = () => $('reviewFile').click()
  $('reviewFile').onchange = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      if (file.size > 100000) throw Error('Expected a review under 100 KB.')
      const r = JSON.parse(await file.text())
      if (r.schema !== 'flighttrace-review-1')
        throw Error('Expected a FlightTrace review JSON file.')
      const base = r.baseline.config
      Lab.validate(base)
      const expected = Object.keys(Lab.save())
      if (expected.some((k) => base[k] !== Lab.save()[k]))
        throw Error('Baseline mismatch. Open the matching Bench project before comparing.')
      for (const k of keys) $(k).value = r.limits[k] ?? $(k).defaultValue
      prompt.value = r.request
      compare()
    } catch (err) {
      reset(err.message)
    }
  }
  $('revClose').onclick = () => dialog.close()
  $('openReview').onclick = () => open()
  $('evaluate').onclick = compare
  for (const el of [prompt, ...keys.map((k) => $(k))])
    el.oninput = () => reset('Edited · compare again')
  for (const b of $('revExamples').children)
    b.onclick = () => {
      prompt.value = b.textContent
      compare()
    }
  prompt.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      compare()
    }
  }
  $('ask').addEventListener(
    'submit',
    (e) => {
      const q = $('question').value
      if (!/^(set|change|try|increase|reduce|make|test)\s/i.test(q)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      $('copilot').close()
      open(q)
    },
    true
  )
  globalThis.ReviewSettings = {
    save: () => ({
      request: prompt.value,
      limits: Object.fromEntries(keys.map((k) => [k, $(k).value])),
    }),
    restore: (state) => {
      reset('Restored · compare to recalculate')
      undo = null
      prompt.value =
        typeof state?.request === 'string' ? state.request.slice(0, 400) : prompt.defaultValue
      for (const key of keys)
        $(key).value =
          typeof state?.limits?.[key] === 'string'
            ? state.limits[key].slice(0, 50)
            : $(key).defaultValue
    },
  }
  window.addEventListener('resize', draw)
})()
