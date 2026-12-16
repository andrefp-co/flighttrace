'use strict'
const SheetDesign = (() => {
  const C = typeof module === 'undefined' ? Circuit : require('./circuit')
  const blank = () => ({
    pages: ['Main'],
    parts: [],
    dc: true,
    ambient: 25,
    seconds: 60,
    boardR: 15,
    boardC: 10,
  })
  function part(ref, page, x, y) {
    const type = ref[0]
    return {
      ref,
      page,
      x,
      y,
      turn: 0,
      a: '',
      b: type === 'V' ? '0' : '',
      value: { V: '5', R: '1k', C: '100n', L: '1m', D: 'IS=1e-14 N=1 RS=0' }[type],
      model: '',
      theta: 80,
      capacity: 0.1,
    }
  }
  function fromNet(net) {
    const s = blank()
    s.dc = net.startsWith('* FT-DC\n')
    for (const line of net.split('\n')) {
      const raw = line.split('//')[0].trim()
      if (!raw || raw.startsWith('*')) continue
      const [ref, a, b, ...value] = raw.split(/\s+/)
      const n = s.parts.length
      if (n === 12) s.pages.push('Sheet 2')
      const d = part(
        ref,
        Math.floor(n / 12),
        175 + (n % 3) * 300,
        100 + Math.floor((n % 12) / 3) * 150
      )
      const id = line.match(/\/\/ vendor=(\w+)$/)?.[1]
      Object.assign(d, {
        a,
        b,
        value: value.join(' ') || d.value,
        model: Object.hasOwn(C.vendorCards, id) ? id : '',
      })
      s.parts.push(d)
    }
    return s
  }
  function validate(s) {
    const inRange = (n, a, b) => Number.isFinite(n) && n >= a && n <= b
    const str = (v, re) => typeof v === 'string' && re.test(v)
    if (
      !s ||
      JSON.stringify(s).length > 12000 ||
      typeof s.dc !== 'boolean' ||
      !Array.isArray(s.pages) ||
      !s.pages.length ||
      s.pages.length > 8 ||
      s.pages.some((x) => !str(x, /^[^\r\n]{1,32}$/)) ||
      !Array.isArray(s.parts) ||
      s.parts.length > 24 ||
      !inRange(s.ambient, -50, 150) ||
      !inRange(s.seconds, 0, 86400) ||
      !inRange(s.boardR, 0.01, 5000) ||
      !inRange(s.boardC, 0.001, 10000)
    )
      throw Error('Check sheet settings and thermal inputs')
    const names = new Set()
    for (const d of s.parts) {
      if (
        !d ||
        !str(d.ref, /^[VRLCD]\w{0,19}$/) ||
        names.has(d.ref) ||
        ![d.page, d.turn, d.x, d.y].every(Number.isInteger) ||
        !inRange(d.page, 0, s.pages.length - 1) ||
        !inRange(d.turn, 0, 3) ||
        !inRange(d.x, 0, 960) ||
        !inRange(d.y, 0, 660) ||
        ![d.a, d.b].every((v) => str(v, /^\w{0,16}$/)) ||
        !str(d.value, /^[\w.µ= +\-]{0,128}$/) ||
        !(
          d.model === '' ||
          (d.ref[0] === 'D' && typeof d.model === 'string' && Object.hasOwn(C.vendorCards, d.model))
        ) ||
        !inRange(d.theta, 0.01, 5000) ||
        !inRange(d.capacity, 0.0001, 10000)
      )
        throw Error('Invalid component or thermal property')
      names.add(d.ref)
    }
  }
  function netlist(s) {
    validate(s)
    if (!s.parts.length) throw Error('Place a rail and a load, then connect their pins.')
    return (
      (s.dc ? '* FT-DC\n' : '') +
      s.parts
        .map((d) => {
          if (!d.a || !d.b) throw Error(d.ref + ' has an open pin')
          if (d.a === d.b) throw Error(d.ref + ' has both pins on the same net')
          const card = C.vendorCards[d.model]
          const value = card
            ? 'IS=' + card.is + ' N=' + card.n + ' RS=' + card.rs + ' // vendor=' + d.model
            : d.value
          return [d.ref, d.a, d.b, value].join(' ')
        })
        .join('\n')
    )
  }
  // Implicit Euler on one thermal mass per dissipating device coupled to a
  // common board mass. Eliminate device temperatures before solving the board.
  function thermal(s, b) {
    validate(s)
    const items = b.devices
      .filter((d) => 'RD'.includes(d.type))
      .map((d) => {
        const part = s.parts.find((q) => q.ref === d.name)
        if (!part) throw Error('Thermal reference missing')
        return {
          ref: d.name,
          power: d.part.stress.averageW,
          theta: part.theta,
          capacity: part.capacity,
          rise: 0,
        }
      })
    const watts = items.reduce((sum, x) => sum + x.power, 0)
    let board = 0
    const steady = s.boardR * watts
    const steps = 1024
    const dt = s.seconds / steps
    if (dt > 0)
      for (let j = 0; j < steps; j++) {
        let numerator = s.boardC * board,
          denominator = s.boardC + dt / s.boardR
        for (const x of items) {
          const f = dt / (x.capacity * x.theta + dt)
          numerator += f * (x.capacity * x.rise + dt * x.power)
          denominator += f * x.capacity
        }
        board = numerator / denominator
        for (const x of items)
          x.rise += ((board + x.power * x.theta - x.rise) * dt) / (x.capacity * x.theta + dt)
      }
    return {
      watts,
      board: s.ambient + board,
      steady: s.ambient + steady,
      items: items.map((x) => ({
        ...x,
        temp: s.ambient + x.rise,
        steady: s.ambient + steady + x.power * x.theta,
      })),
    }
  }
  return { blank, part, fromNet, validate, netlist, thermal }
})()
if (typeof module !== 'undefined') module.exports = SheetDesign
