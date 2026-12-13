'use strict'
// Retrieve a project-specific diagnostic locally. Optional browser model never executes edits.
;(() => {
  const topics = [
    [
      'Slide travel',
      'position error why does the slide stop short motion controller command travel motor feedback gains damping velocity spring overshoot load',
    ],
    [
      'Peak current',
      'voltage voltage drop branch current power netlist circuit probe transient capacitor volts amps resistor energy dc',
    ],
    [
      'CAD mass',
      'cad payload mass assembly weight part geometry dimensions import step block design',
    ],
    [
      'Flight margin',
      'flight altitude map ground speed stall aircraft airspeed trim wing lift terrain',
    ],
    [
      'Analyze in Code',
      'code worksheet compute write script formula trace chart plot data csv analyze',
    ],
    ['Export 4K', 'save share export png resolution 4k image project zip file'],
    ['Troubleshoot', 'error wrong issue problem broken invalid floating singular debug fix failed'],
  ]
  const grams = (s) => {
    const out = new Set()
    for (const word of s.toLowerCase().match(/[a-z0-9]+/g) || []) {
      out.add(word)
      for (let j = 0; j + 3 <= word.length; j++) out.add(word.slice(j, j + 3))
    }
    return out
  }
  const docs = topics.map((t) => grams(t.join(' ')))
  const idf = (g) => Math.log(1 + docs.length / (1 + docs.filter((d) => d.has(g)).length))
  function match(q) {
    const query = grams(q),
      scores = docs.map(
        (d) => [...query].reduce((a, g) => a + (d.has(g) ? idf(g) ** 2 : 0), 0) / Math.sqrt(d.size)
      )
    return Math.max(...scores) > 0.4 ? scores.indexOf(Math.max(...scores)) : -1
  }
  function report(i) {
    const draft = Designer.save(),
      r = Lab.result(),
      last = r?.rows.at(-1),
      cfg = Lab.save()
    const num = (x) => Number(x.toPrecision(5))
    const none = 'Run a transient in Bench first. ' + $('solver').textContent
    if (i === 0) {
      if (!r) return none
      if (!r.motor)
        return 'This solution has no motor. Choose Motorized slide in Bench to load a working controller example.'
      let msg =
        'Final travel ' +
        num(last.x * 1000) +
        ' mm with ' +
        cfg.mass +
        ' kg. Final velocity ' +
        num(last.velocity) +
        ' m/s. Drive reached its limit on ' +
        r.rows.filter((a) => Math.abs(a.command) === 1).length +
        ' of ' +
        r.rows.length +
        ' steps.'
      if (cfg.net === Circuit.presets.stage.net && cfg.code === Circuit.presets.stage.code)
        msg +=
          ' Target offset at the last sample is ' +
          num((0.18 - last.x) * 1000) +
          ' mm. The spring needs a holding force. The proportional term needs position error to produce that force. Compare a run with spring set to zero.'
      return msg
    }
    if (i === 1) {
      if (!r) return none
      const key = $('probe').value
      const peak = (k) => r.rows.reduce((a, b) => (Math.abs(a[k]) >= Math.abs(b[k]) ? a : b))
      const best = r.parts
        .map((d) => 'i_' + d.name)
        .sort((a, b) => Math.abs(peak(b)[b]) - Math.abs(peak(a)[a]))[0]
      return (
        key +
        ' ends at ' +
        num(last[key]) +
        ' ' +
        Lab.unit(key) +
        '. Largest absolute branch current was ' +
        num(Math.abs(peak(best)[best])) +
        ' A on ' +
        best.slice(2) +
        ' at ' +
        num(peak(best).t) +
        ' s. ' +
        (r.dc
          ? 'DC opens capacitors and shorts inductors.'
          : 'Net source energy ' +
            num(last.energy_j) +
            ' J. Double Steps and compare the peak to check time resolution.')
      )
    }
    if (i === 2)
      return (
        (draft
          ? draft.parts.length +
            ' CAD parts total ' +
            num(draft.parts.reduce((a, b) => a + b.mass, 0)) +
            ' kg. '
          : 'Open CAD and choose New to start an assembly. ') +
        'Bench currently uses ' +
        cfg.mass +
        ' kg. Use mass in Bench copies the total including hidden parts. Repeat after editing. Set STEP masses manually.'
      )
    if (i === 3)
      return (
        'At this frame, terrain clearance is ' +
        num(s.h - Scenery.ground(s)) +
        ' m. Speed is ' +
        num(s.v) +
        ' m/s. Estimated level stall at the design settings is ' +
        num(Aero.trim(p).stall) +
        ' m/s. Bank increases lift demand. This is a simplified simulation.'
      )
    if (i === 4)
      return 'In Bench, run a transient and choose Open in Code. Try this line to graph net source energy in Wh.\n\nwork_wh = energy_j / 3600\n\nUse Ctrl + Enter to run. The worksheet supports math expressions and comparisons.'
    if (i === 5)
      return '4K PNG renders the current viewport or trace at 3840 × 2160. To resume editing later, use Export and choose Project JSON. The source ZIP includes the netlist and controller.'
    if (i === 6) {
      try {
        Circuit.run(cfg)
        return 'The transient solves. Check the probe units and compare results after doubling Steps. For DC, remove motor branches and check for floating capacitor nodes.'
      } catch (e) {
        return (
          e.message + ' Verify node 0, distinct component names and a reference path for each node.'
        )
      }
    }
    return 'I can check slide travel, circuit results, CAD mass, flight margins, Code and exports. Choose a topic for a calculation.'
  }
  const dialog = $('copilot'),
    answer = $('advice')
  let turn = 0
  $('assistant').onclick = () => {
    dialog.showModal()
    $('question').focus()
  }
  for (const [i, [label]] of topics.entries())
    add($('topics'), 'button', label).onclick = () => {
      turn++
      answer.textContent = report(i)
      $('engineLabel').textContent = 'Local project calculation'
    }
  $('ask').onsubmit = async (e) => {
    e.preventDefault()
    const id = ++turn,
      q = $('question').value,
      info = report(match(q))
    answer.textContent = info
    $('engineLabel').textContent = 'Local intent search'
    let session
    try {
      if (!globalThis.LanguageModel || (await LanguageModel.availability()) !== 'available') return
      session = await LanguageModel.create()
      const reply = await session.prompt(
        'Answer briefly about a simulated educational project. Use only the supplied facts. Never invent values or claim to change the project. Facts: ' +
          info +
          ' Question: ' +
          q
      )
      if (id === turn) {
        answer.textContent = reply + '\n\nProject check\n' + info
        $('engineLabel').textContent = 'On-device AI · verify the response'
      }
    } catch {
    } finally {
      session?.destroy()
    }
  }
})()
