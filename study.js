'use strict'
;(() => {
  const variable = $('variable'),
    body = $('studyRows')
  let csv
  for (const [title, ...list] of fields)
    for (const [k, label] of list) {
      if (!['dihedral', 'thickness', 'tailSpan', 'sweep', 'heading', 'east', 'north'].includes(k))
        variable.add(new Option(label, k))
    }
  variable.value = 'span'
  function bounds() {
    const k = variable.value,
      value = +siInput(k),
      [lo, hi] = Aero.limits[k]
    $('low').value = +Math.max(lo, value * 0.8).toFixed(5)
    $('high').value = +Math.min(hi, value * 1.2).toFixed(5)
    run()
  }
  function run() {
    body.replaceChildren()
    $('saveStudy').disabled = true
    try {
      const base = read(),
        k = variable.value,
        lo = $('low').valueAsNumber,
        hi = $('high').valueAsNumber
      if (!(lo < hi)) throw Error('Choose an increasing range.')
      Aero.check({ ...base, [k]: lo })
      Aero.check({ ...base, [k]: hi })
      const keys = Object.keys(Aero.defaults)
      csv = [keys.join(',') + ',area_m2,stall_mps,peak_ld,power_fraction,trim']
      let feasible = 0
      for (let i = 0; i <= 10; i++) {
        const a = { ...base, [k]: lo + ((hi - lo) * i) / 10 }
        if (base.assembly)
          a.geometry = Assembly.solve(Assembly.measure(Assembly.build(base.assembly, a)), a)
        const t = Aero.trim(a),
          d = Aero.design(a)
        const row = body.insertRow(),
          button = add(row.insertCell(), 'button', +a[k].toFixed(6))
        button.onclick = () => {
          $('preset').selectedIndex = 3
          populate(a)
          $('trade').close()
          if (!base.assembly) Designer.loadSettings(a)
          else apply()
        }
        if (t.ok) feasible++
        for (const v of [
          d.area.toFixed(2),
          t.stall.toFixed(2),
          d.ld.toFixed(2),
          (100 * t.throttle).toFixed(1),
          t.ok
            ? 'Yes'
            : a.speed < t.stall
              ? 'Below stall'
              : t.throttle > 1
                ? 'Power limit'
                : 'AoA limit',
        ])
          row.insertCell().textContent = v
        csv.push([...keys.map((key) => a[key]), d.area, t.stall, d.ld, t.throttle, t.ok].join(','))
      }
      $('studyNote').textContent =
        feasible +
        ' of 11 designs admit level trim. Power is the required fraction at the selected speed.'
      $('saveStudy').disabled = false
    } catch (err) {
      $('studyNote').textContent = err.message
    }
  }
  $('study').onclick = () => {
    setRunning(false)
    for (const o of variable.options)
      o.disabled = !!p.assembly && ['mass', 'span', 'root', 'taper'].includes(o.value)
    if (variable.selectedOptions[0].disabled) variable.value = 'speed'
    $('trade').showModal()
    bounds()
  }
  variable.onchange = bounds
  for (const id of ['low', 'high'])
    $(id).oninput = () => {
      body.replaceChildren()
      $('studyNote').textContent = 'Recalculate to refresh results.'
      $('saveStudy').disabled = true
    }
  $('runStudy').onclick = run
  $('saveStudy').onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([csv.join('\n')], { type: 'text/csv' }))
    link.download = 'swort-study.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  }
})()
