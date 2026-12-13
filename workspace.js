'use strict'
;(() => {
  Atlas.setup()
  $('sample').onclick = () => {
    worker?.terminate()
    job++
    show(px4Sample, 'PX4 reference log')
    $('type').textContent = 'Public test fixture / 12 channels / 100 ms bins'
    seek(15)
  }
  $('find').onclick = () => {
    $('term').value = ''
    modal('finder')
    matches()
    $('term').focus()
  }
  document.addEventListener('keydown', (event) => {
    if (
      event.key !== '/' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.target.matches('input,textarea,select') ||
      document.querySelector('dialog[open]')
    )
      return
    event.preventDefault()
    $('find').click()
  })
  function matches() {
    const q = $('term').value.trim().toLowerCase(),
      list = $('matches')
    list.replaceChildren()
    function item(kind, title, action) {
      const b = node('button', '', list)
      node('small', kind, b)
      node('span', title, b)
      b.onclick = () => {
        $('finder').close()
        action()
      }
    }
    const ts = /^(?:(\d+):)?(\d+(?:\.\d+)?)s?$/.exec(q)
    if (ts) {
      const t = Number(ts[1] || 0) * 60 + Number(ts[2])
      if (t <= data.duration && (!ts[1] || Number(ts[2]) < 60))
        item('Time', t + ' s', () => seek(t))
    }
    for (const key of keys.filter((k) => k.toLowerCase().includes(q)).slice(0, 10)) {
      item('Signal', key, () => reveal(key, cursor))
    }
    for (const ev of data.events) {
      if (list.childElementCount >= 24) break
      if ((ev.label + ' ' + stamp(ev.t)).toLowerCase().includes(q))
        item(stamp(ev.t), ev.label, () => goEvent(ev))
    }
    if (!list.children.length) node('p', 'No matches. Try a channel name or elapsed seconds.', list)
  }
  $('term').oninput = matches
  $('term').onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      $('matches').querySelector('button')?.click()
    }
  }
  let report
  $('joint').onclick = () => {
    modal('ai')
    $('rankMethod').selectedIndex = 0
    const list = $('ranked')
    list.replaceChildren()
    $('jsonAI').disabled = true
    try {
      report = Forest.rank(data.signals, plotted(), start, end)
      $('rankMethod').options[1].disabled = !report.lows.length
      $('rankMethod').onchange = () => {
        list.replaceChildren()
        const { accepted, attempted, names, step } = report
        const low = $('rankMethod').selectedIndex === 1
        const mode = $('rankMethod').selectedIndex
        const picks = [report.picks, report.lows, report.changes, report.fusion][mode]
        const key = ['score', 'score', 'shift', 'fusion'][mode]
        $('scopeAI').textContent =
          accepted +
          ' of ' +
          attempted +
          ' frames aligned at ' +
          fmt(step) +
          ' s intervals with a 125 ms limit per channel. ' +
          (picks.length
            ? 'Select a moment to review the surrounding 15 seconds. Rankings cannot establish a fault.'
            : 'No distinct scores or insufficient aligned windows.')
        for (const p of picks) {
          const b = node('button', '', list)
          node('strong', stamp(p.time) + '  /  ' + p.time.toFixed(3) + ' s', b)
          node(
            'span',
            low
              ? p.values[names.indexOf('Battery · V')].toFixed(3) + ' V'
              : 'Score ' + p[key].toFixed(4),
            b
          )
          node('small', names.map((name, i) => name + '  ' + fmt(p.values[i])).join('   |   '), b)
          b.onclick = () => {
            $('ai').close()
            center(15, p.time)
            seek(p.time)
            $('tools').scrollIntoView({ block: 'nearest' })
          }
        }
      }
      $('rankMethod').onchange()
      $('jsonAI').disabled = false
    } catch (error) {
      $('rankMethod').onchange = null
      $('scopeAI').textContent = error.message
    }
  }
  $('useChannels').onclick = () => {
    $('ai').close()
    $('channels').click()
  }
  $('jsonAI').onclick = () =>
    download([JSON.stringify(report)], 'json', 'application/json', 'flighttrace-rankings.json')
})()
