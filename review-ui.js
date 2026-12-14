'use strict'
;(() => {
  const dialog = $('reviewWindow'),
    prompt = $('proposal'),
    status = $('revStatus')
  const keys = ['peakA', 'travelMm', 'atMs']
  let result,
    undo,
    source,
    turn = 0
  const valid = () => JSON.stringify(Lab.save()) === source
  const fmt = (n) => Number(n.toPrecision(5))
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
      ['energyJ', 'Source energy · J'],
      ['currentMarginA', 'Current margin · A'],
      ['travelMarginMm', 'Travel margin · mm'],
    ]) {
      row(title, fmt(a.nominal[key]), fmt(b.nominal[key]))
    }
    status.textContent = edits
      .map((e) => e.key + '   ' + e.before + ' → ' + e.after + ' ' + e.units)
      .join('   /   ')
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
      ' steps.\nRetain the JSON review for the controller, netlist and full-precision outputs.'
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
      for (const k of keys) $(k).value = r.limits[k]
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
  window.addEventListener('resize', draw)
})()
