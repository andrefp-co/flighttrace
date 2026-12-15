'use strict'
;(() => {
  const dlg = $('studyPanel'),
    kind = $('sKind')
  let out, config
  function fields() {
    const beam = kind.value === 'beam'
    $('sFields').replaceChildren()
    const external = kind.value === 'external'
    $('sPlot').hidden = $('sCsv').hidden = external
    const inputs = external
      ? [
          ['speed', 'Inlet · m/s', 0.02],
          ['nu', 'Viscosity · m²/s', 0.000015],
        ]
      : beam
        ? [
            ['length', 'Span · m', 0.25],
            ['width', 'Width · m', 0.025],
            ['depth', 'Thickness · m', 0.005],
            ['E', 'Modulus · Pa', 69e9],
            ['force', 'End load · N', 10],
          ]
        : [
            ['gap', 'Plate spacing · m', 0.004],
            ['gradient', 'Pressure drop per metre · Pa/m', 50],
            ['mu', 'Dynamic viscosity · Pa s', 0.001],
            ['rho', 'Density · kg/m³', 1000],
          ]
    for (const [key, label, value] of [
      ...inputs,
      ['n', external ? 'Base cells per length' : 'Elements', external ? 8 : 16],
    ]) {
      const n = add(add($('sFields'), 'label', label), 'input')
      n.type = 'number'
      n.step = 'any'
      n.value = value
      n.name = key
      n.oninput = run
    }
    $('sBounds').hidden = !beam
    $('sFoam').hidden = beam
    $('sDesc').textContent = external
      ? 'Selected part only. Laminar flow along +X. Inspect wall resolution and checkMesh before running simpleFoam.'
      : beam
        ? 'Rectangular cantilever · fixed root, point load at free end. Linear Euler-Bernoulli elements.'
        : 'Fully developed laminar flow between infinite plates. No slip, constant viscosity, steady 1D finite differences.'
    run()
  }
  function run() {
    $('residuals').textContent = ''
    $('readFoam').hidden = kind.value !== 'external'
    $('sPlot').hidden = kind.value === 'external'
    if (kind.value === 'external') {
      try {
        const state = Designer.save(),
          part = state?.parts[state.selected]
        if (!part) throw Error('Select a closed solid in CAD first.')
        const [v, nu, n] = [...$('sFields').querySelectorAll('input')].map((el) => el.valueAsNumber)
        out = externalFlow(Assembly, Assembly.build([part], state.params).components[0], v, nu, n)
        $('sResults').textContent = [
          part.name,
          out.count + ' triangles · ' + out.L.toPrecision(5) + ' m',
          'Re = ' + out.re.toPrecision(5),
          'Case export only · run solver externally',
        ].join('\n')
        $('sFoam').disabled = false
      } catch (e) {
        $('sResults').textContent = e.message
        $('sFoam').disabled = true
      }
      return
    }
    const [c, w, h] = canvas('sPlot')
    try {
      const inputs = Object.fromEntries(
        [...$('sFields').querySelectorAll('input')].map((n) => [n.name, +n.value])
      )
      config = inputs
      out = Studies.solve({ ...inputs, kind: kind.value })
      const beam = out.kind === 'beam',
        fmt = (v) => v.toPrecision(6)
      $('sResults').textContent = [
        beam ? 'Tip deflection · m' : 'Mean velocity · m/s',
        fmt(out.value),
        'Analytic    ' + fmt(out.exact),
        'Error       ' + fmt(100 * out.relativeError) + ' %',
        beam ? 'Root stress ' + fmt(out.rootStressPa / 1e6) + ' MPa' : 'Re          ' + fmt(out.Re),
        out.warning,
      ].join('\n')
      const max = Math.max(...out.profile.map((a) => a[1]))
      c.strokeStyle = '#82d2c3'
      c.lineWidth = 2
      c.beginPath()
      for (const [x, y] of out.profile)
        c.lineTo(7 + ((w - 14) * x) / out.profile.at(-1)[0], h - 24 - (y / max) * (h - 38))
      c.stroke()
      c.fillStyle = '#ddd'
      c.fillText(
        beam ? 'Root → tip   /   displacement' : 'Lower → upper wall   /   velocity',
        7,
        h - 4
      )
      $('sFoam').disabled = $('sCsv').disabled = false
    } catch (e) {
      $('sResults').textContent = e.message
      $('sFoam').disabled = $('sCsv').disabled = true
    }
  }
  $('sBounds').onclick = () => {
    const state = Designer.save(),
      q = state?.parts[state.selected]
    if (!q) {
      $('sResults').textContent = 'Select a CAD part first.'
      return
    }
    const box = Assembly.build([q], state.params)
      .components[0].size.slice()
      .sort((a, b) => b - a)
    ;['length', 'width', 'depth'].forEach(
      (name, i) => ($('sFields').querySelector('[name=' + name + ']').value = box[i])
    )
    run()
  }
  $('sFoam').onclick = () => {
    try {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(
        new Blob([Hardware.zip(kind.value === 'external' ? out.files : channelCase(config))], {
          type: 'application/zip',
        })
      )
      a.download = kind.value === 'external' ? 'part-openfoam.zip' : 'channel.zip'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 15000)
    } catch (e) {
      $('sResults').textContent = e.message
    }
  }
  $('readFoam').onclick = () => $('foamLog').click()
  $('foamLog').onchange = async () => {
    const file = $('foamLog').files[0]
    $('foamLog').value = ''
    if (!file) return
    try {
      if (file.size > 8000000) throw Error('Use a solver log under 8 MB')
      const rows = externalFlow.residuals(await file.text())
      if (kind.value !== 'external') return
      $('sPlot').hidden = false
      const [c, w, h] = canvas('sPlot'),
        last = rows.at(-1)
      for (const [series, color] of [
        ['p', '#eac882'],
        ['Ux', '#eee'],
        ['Uy', '#b79bbd'],
        ['Uz', '#93cbbb'],
      ]) {
        c.strokeStyle = color
        c.beginPath()
        rows.forEach((r, i) =>
          c.lineTo(
            6 + (i * (w - 12)) / Math.max(rows.length - 1, 1),
            6 + (h - 12) * Math.max(0, Math.min(1, -Math.log10(Math.max(1e-10, r[series])) / 10))
          )
        )
        c.stroke()
      }
      $('residuals').textContent =
        file.name +
        ' · ' +
        rows.length +
        ' samples · initial residuals at ' +
        last.time +
        '\np ' +
        last.p.toExponential(2) +
        ' · Ux ' +
        last.Ux.toExponential(2) +
        ' · Uy ' +
        last.Uy.toExponential(2) +
        ' · Uz ' +
        last.Uz.toExponential(2) +
        '\nLog scale 1 to 1e-10 · imported data, geometry unverified'
    } catch (e) {
      $('sPlot').hidden = true
      $('residuals').textContent = e.message
    }
  }
  $('sCsv').onclick = () =>
    downloadText(
      out.kind + '.csv',
      (out.kind === 'beam' ? 'span_m,deflection_m' : 'height_m,speed_mps') +
        '\n' +
        out.profile.map((a) => a.join(',')).join('\n')
    )
  $('sClose').onclick = () => dlg.close()
  kind.onchange = fields
  $('studiesOpen').onclick = () => {
    dlg.showModal()
    fields()
  }
})()
