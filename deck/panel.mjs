export function panel(canvas, s, jet) {
  const c = canvas.getContext('2d'),
    w = canvas.clientWidth,
    h = canvas.clientHeight,
    r = Math.min(devicePixelRatio, 2)
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r)) {
    canvas.width = Math.round(w * r)
    canvas.height = Math.round(h * r)
  }
  c.setTransform(r, 0, 0, r, 0, 0)
  c.clearRect(0, 0, w, h)
  const rad = Math.PI / 180
  function path(coords, fill, stroke, width = 1) {
    c.beginPath()
    for (let i = 0; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1])
    if (fill) {
      c.closePath()
      c.fillStyle = fill
      c.fill()
    }
    if (stroke) {
      c.strokeStyle = stroke
      c.lineWidth = width
      c.stroke()
    }
  }
  function label(x, y, value, size = 13, color = '#efefed') {
    c.fillStyle = color
    c.font = size + 'px "DM Mono",monospace'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(value, x, y)
  }
  function box(x, y, w, h, color) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function gradient(a, b, ...colors) {
    const g = c.createLinearGradient(0, a, 0, b)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  // The wide instrument panel shrinks the markings below legibility on
  // portrait devices. Preserve engineering units and place controls above it.
  if (w < 680 || h < 340) {
    const short = h < 440
    const rows = short ? 1 : 2
    const top = h - rows * 55 - 25
    const readings = [
      ['IAS · KT', Math.round(s.ias)],
      ['ALT · FT', Math.round(s.alt / 0.3048)],
      ['HDG · DEG', Math.round(s.heading + 360) % 360],
      ['PITCH · DEG', s.pitch.toFixed(1)],
      ['BANK · DEG', s.bank.toFixed(1)],
      ['LOAD · G', s.load.toFixed(2)],
    ]
    box(0, top, w, h - top, '#121416')
    box(0, top, w, 1, '#797e84')
    for (let i = 0; i < rows * 3; i++) {
      const col = i % 3
      const x = ((col + 0.5) * w) / 3
      const y = top + 55 * Math.floor(i / 3)
      if (col) box((col * w) / 3, y + 8, 1, 40, '#34373c')
      label(x, y + 16, readings[i][0], 11, '#b3b9bf')
      label(x, y + 36, readings[i][1], 18)
    }
    return
  }
  const scale = Math.min(w / 1040, h / 615),
    top = h - 207 * scale
  const post = jet ? 0.68 : 0.87
  for (const side of [-1, 1]) {
    c.save()
    if (side === -1) {
      c.translate(w, 0)
      c.scale(-1, 1)
    }
    const x = w * (1 - post)
    path([x - 10, 0, x + 18, 0, 32, top, 0, top, 0, top * 0.74], '#181818', '#444', 3)
    path([x + 12, 0, 25, top], null, '#080808', 10)
    path([x, 0, 8, top], null, '#505050', 2)
    path(
      [x + 32, 0, x + 95, 0, x * 0.7, top * 0.92, x * 0.58, top * 0.91],
      'rgba(255,255,255,.043)'
    )
    c.restore()
  }
  if (jet) {
    const mid = w * 0.5
    path([mid - 10, 0, mid + 10, 0, mid + 18, top, mid - 18, top], '#171717', '#414141', 3)
    path([mid, 0, mid, top], null, '#080808', 4)
  }
  box(0, 0, w, 14, gradient(0, 14, '#323231', '#111', '#070707'))
  box(0, top, w, h - top, gradient(top, h, '#424140', '#141414', '#101010'))
  c.save()
  c.translate(w / 2, top)
  c.scale(scale, scale)
  path(
    [-750, 35, -440, -10, -380, -25, 380, -25, 440, -10, 750, 35],
    gradient(-25, 35, '#575754', '#1b1b1b', '#080808'),
    '#191919',
    3
  )
  for (let i = -5; i <= 5; i++) {
    box(i * 73 - 31, -13, 62, 22, '#10110f')
  }
  ;[
    'IAS ' + Math.round(s.ias),
    'HDG ' + Math.round(s.heading),
    'ALT ' + Math.round(s.alt / 0.3048),
    'V/S ' + Math.round(197 * s.climb),
    'M ' + s.mach.toFixed(2),
  ].forEach((v, i) => label((i - 2) * 146, -2, v, 11, '#f5dfb3'))
  function screen(x, width) {
    box(x - 6, 23, width + 12, 166, '#3c3b39')
    box(x - 4, 25, width + 8, 162, '#090909')
    box(x, 29, width, 154, '#101616')
    for (const edge of [x - 2, x + width + 2])
      for (const y of [27, 184]) {
        c.beginPath()
        c.arc(edge, y, 2.5, 0, 7)
        c.fillStyle = '#686763'
        c.fill()
      }
  }
  screen(-404, 245)
  screen(-130, 260)
  screen(159, 245)
  c.save()
  c.translate(-282, 106)
  c.beginPath()
  c.rect(-77, -76, 154, 152)
  c.clip()
  c.save()
  c.rotate(-s.bank * rad)
  c.translate(0, s.pitch * 2.2)
  box(-420, -450, 840, 450, '#667f87')
  box(-420, 0, 840, 450, '#846344')
  box(-420, -1, 840, 2, 'white')
  for (let i = -80; i <= 80; i += 5)
    if (i) {
      const a = i % 10 ? 12 : 25
      box(-a, i * 2.2, a * 2, 1, 'white')
      if (a === 25) label(-39, i * 2.2, Math.abs(i), 10)
    }
  c.restore()
  path([-47, 0, -18, 0, -13, 6, 0, 0, 13, 6, 18, 0, 47, 0], null, '#ffce50', 3)
  c.restore()
  for (const [x, name, num, unit] of [
    [-382, 'IAS', s.ias, 'KT'],
    [-182, 'ALT', s.alt / 0.3048, 'FT'],
  ]) {
    label(x, 44, name, 11)
    for (let i = -3; i <= 3; i++)
      if (i) label(x, 106 + i * 14, Math.round(num - i * (name === 'IAS' ? 5 : 100)), 10, '#9ba5a5')
    box(x - 23, 96, 46, 20, '#000')
    label(x, 106, Math.round(num), 14, '#fff')
    label(x, 171, unit, 10)
  }
  label(0, 44, 'ENGINE    /    AIRFRAME', 12)
  ;[
    ['POWER', s.power * 100, 100, '%'],
    ['LOAD', s.load, jet ? 2.5 : 3.8, 'g'],
    ['AOA', s.alpha, 20, '°'],
    ['FLAP', s.flaps * 100, 100, '%'],
    ['STRESS', s.damage * 100, 100, '%'],
  ].forEach(([name, v, max, u], i) => {
    const y = 65 + i * 24
    label(-96, y, name, 11)
    box(-63, y - 3, 100, 6, '#393c3a')
    box(-63, y - 3, Math.min(100, 100 * Math.abs(v / max)), 6, v > max ? '#ff7454' : '#9eccad')
    label(83, y, v.toFixed(1) + u, 12)
  })
  c.save()
  c.translate(281, 128)
  for (const radius of [41, 79]) {
    c.beginPath()
    c.arc(0, 0, radius, Math.PI, 2 * Math.PI)
    c.strokeStyle = '#788382'
    c.stroke()
  }
  for (let i = -6; i <= 6; i++) {
    const a = i * 15 * rad
    path(
      [Math.sin(a) * 73, -Math.cos(a) * 73, Math.sin(a) * 79, -Math.cos(a) * 79],
      null,
      '#aaa',
      1
    )
    if (i % 2 === 0)
      label(Math.sin(a) * 96, -Math.cos(a) * 90, (Math.round(s.heading) + 360 + i * 15) % 360, 10)
  }
  path([0, -65, 0, 12], null, '#edeae6', 1)
  path([-13, 3, -3, -2, 0, -15, 3, -2, 13, 3, 0, 1], '#fff')
  label(
    0,
    34,
    'GS ' +
      Math.round(s.ground * 1.94384) +
      ' KT    ' +
      (s.gear > 0.98 ? 'GEAR DOWN' : 'GEAR ' + Math.round(s.gear * 100) + '%'),
    12,
    '#a9d1b3'
  )
  c.restore()
  for (const x of [-456, 456, -145, 145]) {
    for (const y of [55, 109, 163]) {
      const g = c.createRadialGradient(x - 3, y - 4, 2, x, y, 13)
      g.addColorStop(0, '#666')
      g.addColorStop(1, '#0b0b0b')
      c.beginPath()
      c.arc(x, y, 12, 0, 7)
      c.fillStyle = g
      c.fill()
      box(x - 1, y - 9, 2, 6, '#ddd')
    }
  }
  c.restore()
}
