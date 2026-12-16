'use strict'
;(() => {
  const dialog = $('moveCoach'),
    results = $('studyResults'),
    status = $('studyStatus'),
    kind = $('studyKind')
  const goals = {
    power:
      'Minimize peak current on this replay. Keep loads, firmware and limits fixed. Apply changes pack resistance and conversion efficiency assumptions only. Verify against component data.',
    bench:
      'Minimize source energy in the Motorized slide. Enforce Design Review limits at both time resolutions and by extrapolation. Apply changes the simulated controller code.',
    flight:
      'Compare 30 seconds of level cruise per speed. Minimize thrust work per air kilometre with a 1.3× model stall speed floor for alternatives. Apply updates the Flight speed draft and preserves the recording.',
    cad: 'Minimize selected solid mass at fixed volume. Select a closed CAD part with a solid material. Apply updates the material, assembly mass and any linked Bench mass. No strength analysis.',
    pcb: 'Minimize absolute impedance error using the outer-layer analytical model. Apply sets the planner width only. Existing copper stays unchanged.',
  }
  const stack = []
  let worker,
    epoch = 0,
    timer,
    exportable
  const fmt = (n) => Number(n.toPrecision(5))
  function get(k) {
    if (k === 'power') {
      if (running || replay) throw Error('Pause the replay before comparing supplies.')
      return {
        bus: busValues(),
        frames: rows.map((r) => ({ t: r.t, bank: r.bank })),
        monitor: $('firmware').value,
      }
    }
    if (k === 'bench')
      return {
        cfg: Lab.save(),
        limits: Object.fromEntries(
          Object.keys(ReviewSettings.save().limits).map((id) => [id, $(id).valueAsNumber])
        ),
      }
    if (k === 'flight') {
      const a = read()
      delete a.assembly
      return { aircraft: a }
    }
    if (k === 'pcb') return LayoutDesk.studyInput()
    const design = Designer.save(),
      part = design?.parts[design.selected]
    if (!part?.shape || design.drawing || part.layoutLink || part.boardId || part.linkedPCB)
      throw Error('Select a closed, editable solid in CAD and finish the sketch first.')
    return {
      part,
      other: design.parts.reduce((total, p) => total + (p === part ? 0 : p.mass), 0),
      linked: Lab.save().linkedMass ? Lab.save() : null,
    }
  }
  function original(k, s) {
    if (k === 'power') return { resistance: s.bus.resistance, efficiency: s.bus.efficiency }
    if (k === 'bench') return { code: s.cfg.code }
    if (k === 'flight') return { speed: s.aircraft.speed }
    if (k === 'pcb') return { width: s.settings.width }
    return { material: s.part.material }
  }
  function write(k, patch, s) {
    if (k === 'power') {
      busInputs.efficiency.value = patch.efficiency
      busInputs.resistance.value = patch.resistance
      testPower()
      if ($('powerCSV').disabled) throw Error('Power recalculation failed.')
    } else if (k === 'bench') {
      Lab.restore({ ...s.cfg, code: patch.code })
      $('controller').dispatchEvent(new Event('input', { bubbles: true }))
      Lab.open()
      if (!Lab.result()) throw Error('Bench recalculation failed.')
    } else if (k === 'flight') {
      setInput('speed', patch.speed)
      previewSettings()
    } else if (k === 'pcb') LayoutDesk.setStudyWidth(patch.width)
    else Designer.setStudyMaterial(s.part.uid, patch.material)
    if (mode === 'code' && (k === 'bench' || k === 'power')) {
      clearResults()
      $('execute').dataset.stale = 'true'
    }
  }
  function message(text, error = false) {
    status.textContent = text
    status.classList.toggle('studyError', error)
  }
  function cancel() {
    epoch++
    clearTimeout(timer)
    worker?.terminate()
    worker = null
    $('studyRun').disabled = false
  }
  function clear() {
    cancel()
    results.replaceChildren()
    exportable = null
    message('')
    $('studyAim').textContent = goals[kind.value]
  }
  function updateUndo() {
    const item = stack.at(-1)
    $('studyUndo').disabled = !item
    $('studyUndo').textContent = item ? 'Undo ' + item.label : 'Undo'
  }
  function transact(k, expected, patch, label, undo = false) {
    let current
    try {
      current = get(k)
      if (JSON.stringify(current) !== expected)
        throw Error(
          'Inputs changed. Restore the matching selection or simulate again. No edit applied.'
        )
      const before = original(k, current)
      let after
      try {
        write(k, patch, current)
        after = JSON.stringify(get(k))
        if (after === expected) throw Error('The change had no effect.')
      } catch (e) {
        write(k, before, current)
        throw e
      }
      if (undo) stack.pop()
      else {
        stack.push({ k, expected: after, patch: before, label })
        if (stack.length > 12) stack.shift()
      }
      MoveCoach.record(undo ? 'Undone' : 'Applied', label, goals[k])
      clear()
      updateUndo()
      const saved = window.flushWorkspace()
      message(
        (undo ? 'Restored prior settings. ' : 'Applied ' + label + '. ') +
          (saved ? 'Saved locally.' : 'Autosave unavailable. Export the project.'),
        !saved
      )
    } catch (e) {
      message(e.message, true)
    }
  }
  $('studyUndo').onclick = () => {
    const t = stack.at(-1)
    if (t) transact(t.k, t.expected, t.patch, t.label, true)
  }
  function display(k, expected, r) {
    results.replaceChildren()
    exportable = { study: k, goal: goals[k], ...r }
    message(
      'Showing ' +
        r.choices.length +
        ' improvements from ' +
        r.tested +
        ' trials · ' +
        r.valid +
        ' eligible. ' +
        (r.choices.length
          ? 'Ranked by the stated objective.'
          : 'No better eligible option found. Keep the baseline.')
    )
    if (!r.choices.length) return
    const table = add(results, 'table'),
      head = add(table, 'tr')
    for (const h of ['Measure', 'Current', ...r.choices.map((_, i) => '#' + (i + 1))])
      add(head, 'th', h)
    for (const [key, value] of Object.entries(r.original)) {
      const row = add(table, 'tr')
      add(row, 'td', key)
      add(row, 'td', fmt(value))
      for (const choice of r.choices) add(row, 'td', fmt(choice.metrics[key]))
    }
    r.choices.forEach((choice, i) => {
      const row = add(results, 'div')
      row.className = 'studyOption'
      const text = add(row, 'div')
      add(text, 'strong', (i ? '#' + (i + 1) : '#1 · Best tested') + '   ' + choice.title)
      add(text, 'p', choice.why)
      const apply = add(row, 'button', 'Apply #' + (i + 1))
      apply.onclick = () => transact(k, expected, choice.patch, choice.title)
    })
  }
  function run() {
    clear()
    const token = epoch,
      k = kind.value
    const done = ({ result, error }) => {
      if (token !== epoch) return
      cancel()
      if (error) return message(error, true)
      display(k, expected, result)
    }
    let expected
    try {
      const input = get(k)
      expected = JSON.stringify(input)
      $('studyRun').disabled = true
      message('Running the baseline and alternatives…')
      if (k === 'cad' || k === 'pcb') {
        const result =
          k === 'cad' ? MoveSearch.cad(input, Components) : MoveSearch.pcb(input, TraceRouter)
        done({ result })
      } else {
        worker = new Worker('study-worker.js?v=58')
        worker.onmessage = (e) => done(e.data)
        worker.onerror = () =>
          done({
            error: 'Simulation worker unavailable. Use the published site or desktop launcher.',
          })
        timer = setTimeout(
          () => done({ error: 'Study time limit reached. Reduce sample count.' }),
          25000
        )
        worker.postMessage({ kind: k, input })
      }
    } catch (e) {
      cancel()
      message(e.message, true)
    }
  }
  $('studyRun').onclick = run
  kind.onchange = clear
  function tab(which) {
    for (const id of ['history', 'study', 'practice'])
      $(id + 'Tab').setAttribute('aria-pressed', id === which)
    dialog.dataset.tab = which
    $('moveStudyPanel').hidden = which !== 'study'
    $('practicePanel').hidden = which !== 'practice'
    if (which !== 'study') cancel()
    dialog.scrollTop = 0
  }
  $('studyTab').onclick = () => {
    tab('study')
    if (!results.childElementCount) run()
  }
  $('historyTab').onclick = () => tab('history')
  $('practiceTab').onclick = () => {
    const problem = MoveCoach.report().find(
      (m) =>
        ['Blunder', 'Review', 'Setback'].includes(m.grade) && lessons.some((l) => l[0] === m.domain)
    )
    if (problem) exercise = lessons.findIndex((l) => l[0] === problem.domain)
    lesson()
    tab('practice')
  }
  dialog.addEventListener('close', () => {
    clear()
    tab('history')
  })
  const topics = { lab: 'bench', model: 'cad', fly: 'flight', power: 'power' }
  const boot = () => {
    if (!dialog.open) return
    kind.value = $('mlDesk').open ? 'pcb' : topics[mode] || 'power'
    clear()
    tab('history')
    updateUndo()
  }
  new MutationObserver(boot).observe(dialog, { attributes: true, attributeFilter: ['open'] })
  window.addEventListener('coachreset', () => {
    stack.length = 0
    clear()
    updateUndo()
    tab('history')
  })
  $('moveExport').onclick = () =>
    downloadText(
      'flighttrace-moves.json',
      JSON.stringify({ version: 1, history: MoveCoach.report(), comparison: exportable }, null, 2)
    )
  const lessons = [
    [
      'Electrical',
      'You raised the current limit. Flags disappeared while peak current stayed unchanged. What improved?',
      ['The power supply', 'Only the reported flag count'],
      1,
      'A different threshold changes the test. Compare the same replay with fixed limits.',
    ],
    [
      'Sketch',
      'Revolve reports an axis crossing. What should you inspect?',
      ['The dashed axis relative to the closed profile', 'The part material'],
      0,
      'Move the axis outside or align an entire edge. Check the preview before committing.',
    ],
    [
      'PCB',
      'Unrouted links dropped after removing a connector. What should you check first?',
      ['Board color', 'Which connections disappeared'],
      1,
      'Compare net assignments and intentional opens before judging routing quality.',
    ],
    [
      'Bench',
      'A simulation barely passes a current constraint. What is the next numerical check?',
      ['Repeat at half the time step', 'Increase the allowed current'],
      0,
      'Agreement across resolutions helps reveal numerical sensitivity.',
    ],
    [
      'CAD',
      'A new component weighs zero. Can the assembly mass be trusted?',
      ['Yes, the total refreshed', 'Check its material or measured mass first'],
      1,
      'A missing mass can make a heavier assembly appear lighter.',
    ],
  ]
  let exercise = 0
  function lesson() {
    const [subject, question, answers, correct, reason] = lessons[exercise]
    $('practiceTitle').textContent = subject + ' · ' + (exercise + 1) + ' / ' + lessons.length
    $('practiceQuestion').textContent = question
    $('practiceOptions').replaceChildren()
    $('practiceAnswer').textContent = ''
    answers.forEach(
      (text, i) =>
        (add($('practiceOptions'), 'button', text).onclick = () => {
          $('practiceAnswer').textContent = (i === correct ? 'Correct. ' : 'Try again. ') + reason
        })
    )
  }
  $('practiceNext').onclick = () => {
    exercise = (exercise + 1) % lessons.length
    lesson()
  }
  lesson()
  clear()
})()
