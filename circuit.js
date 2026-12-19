'use strict'
// Modified nodal analysis. Positive terminal first. SI units internally.
// Linear networks are factored once. Networks with diodes use Newton-Raphson at each step.
const Circuit = (() => {
  const expr = typeof module === 'undefined' ? Compute : require('./compute')
  const presets = {
    stage: {
      net: 'V1 vin 0 DRIVE 12\nR1 vin arm 2\nL1 arm motor 3m\nM1 motor 0 8',
      code: '// position in metres, velocity in m/s\nerror = 0.18 - x\ncommand = 24 * error - 3 * velocity',
      duration: 1.5,
      steps: 1500,
      mass: 1.2,
      friction: 1.8,
      spring: 10,
    },
    rc: {
      net: 'V1 vin 0 5\nR1 vin out 1k\nC1 out 0 100u',
      code: 'command = 1',
      duration: 0.6,
      steps: 1200,
      mass: 1,
      friction: 0,
      spring: 0,
    },
    ringing: {
      net: 'V1 vin 0 3.3\nR1 vin tank 4\nL1 tank out 10m\nC1 out 0 47u',
      code: 'command = 1',
      duration: 0.03,
      steps: 3000,
      mass: 1,
      friction: 0,
      spring: 0,
    },
    divider: {
      net: 'V1 vin 0 12\nR1 vin out 1k\nR2 out 0 2k',
      code: 'command = 1',
      duration: 0.1,
      steps: 100,
      mass: 1,
      friction: 0,
      spring: 0,
    },
    rectifier: {
      net: 'V1 vin 0 SIN 3 50\nR1 vin anode 220\nD1 anode out 1p\nR2 out 0 1k',
      code: 'command = 1',
      duration: 0.04,
      steps: 2000,
      mass: 1,
      friction: 0,
      spring: 0,
    },
    filter: {
      net: 'V1 vin 0 SIN 2 100\nR1 vin out 1k\nC1 out 0 1u',
      code: 'command = 1',
      duration: 0.05,
      steps: 1000,
      mass: 1,
      friction: 0,
      spring: 0,
    },
  }
  function number(s) {
    const m = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(p|n|u|µ|m|k|K|M|meg|G)?$/.exec(s)
    if (!m) throw Error('Expected a number in SI units. Check ' + s)
    const v =
      Number(m[1]) *
      ({ p: 1e-12, n: 1e-9, u: 1e-6, µ: 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, meg: 1e6, G: 1e9 }[
        m[2]
      ] ?? 1)
    if (!Number.isFinite(v) || Math.abs(v) > 1e12) throw Error('Value outside solver range')
    return v
  }
  function parse(net) {
    if (typeof net !== 'string' || net.length > 4096)
      throw Error('Limit the netlist to 4096 characters')
    const nodes = [],
      parts = [],
      ids = new Set()
    function node(n) {
      if (n === '0') return -1
      if (!nodes.includes(n)) nodes.push(n)
      return nodes.indexOf(n)
    }
    for (const [ix, raw] of net.split('\n').entries()) {
      const s = raw.split('//')[0].trim()
      if (!s || s.startsWith('*')) continue
      const [name, a, b, value, ...rest] = s.split(/\s+/),
        type = name[0]
      const fail = (msg) => {
        throw Error('Line ' + (ix + 1) + ' · ' + msg)
      }
      if (!/^[VRCLIMD]\w{0,19}$/.test(name) || ids.has(name))
        fail('Use unique names starting with V, R, C, L, I, M or D')
      ids.add(name)
      if (
        !a ||
        !b ||
        ![a, b].every((x) => /^\w{1,16}$/.test(x)) ||
        a === b ||
        (!value && type !== 'D')
      )
        fail('Use two distinct nodes and a value')
      if (type === 'D') {
        // Shockley diode, anode first. Optional IS=amps and N=emission coefficient.
        const model = { IS: 1e-14, N: 1, RS: 0 },
          given = new Set()
        for (const field of value ? [value, ...rest] : []) {
          // A bare value is the saturation current: D1 a k 1p means IS=1p.
          const m =
            /^(IS|N|RS)=(\S+)$/.exec(field) || (/^[\d.]/.test(field) ? [0, 'IS', field] : null)
          if (!m || given.has(m[1])) fail('Use diode fields IS=, N= and RS= once each')
          given.add(m[1])
          model[m[1]] = number(m[2])
        }
        if (model.RS < 0 || model.RS > 1e6) fail('RS must be between 0 and 1 Mohm')
        if (model.IS < 1e-18 || model.IS > 1e-3 || model.N < 0.5 || model.N > 10)
          fail('Use IS from 1e-18 to 1e-3 A and N from 0.5 to 10')
        parts.push({
          name,
          type,
          a: node(a),
          b: node(b),
          v: model.IS,
          n: model.N,
          rs: model.RS,
          mode: 'fixed',
          hz: 0,
          line: ix,
        })
        continue
      }
      const mode = ['DRIVE', 'SIN'].includes(value) ? value : 'fixed'
      if (mode !== 'fixed' && type !== 'V') fail('Only voltage sources accept DRIVE or SIN')
      if (rest.length !== { fixed: 0, DRIVE: 1, SIN: 2 }[mode]) fail('Unexpected number of fields')
      const v = number(mode === 'fixed' ? value : rest[0]),
        hz = mode === 'SIN' ? number(rest[1]) : 0
      if (type === 'D' && (v < 1e-18 || v > 1e-3))
        fail('Diode saturation current must be 1e-18 to 1e-3 A')
      if (('RCLM'.includes(type) && v < 1e-12) || (mode === 'SIN' && hz <= 0))
        fail('Passive values and frequency must be positive')
      parts.push({ name, type, a: node(a), b: node(b), v, mode, hz, line: ix })
    }
    if (!parts.length || !parts.some((d) => d.a === -1 || d.b === -1))
      throw Error('Connect a branch to reference node 0.')
    if (parts.length > 24 || nodes.length > 16)
      throw Error('Limit is 24 branches and 16 non-ground nodes')
    if (parts.filter((d) => d.type === 'M').length > 1)
      throw Error('One mechanical axis per project')
    return { nodes, parts }
  }
  // Without diodes the network is linear at fixed dt. Factor once and solve anew at each sample.
  // Diode passes use complete pivoting. Junction conductances near 1e-12 S sit beside stamps
  // many orders larger, and eliminating the largest entries first keeps the small balances.
  function factor(A, complete = false) {
    const n = A.length,
      perm = Array.from({ length: n }, (_, i) => i),
      cols = Array.from({ length: n }, (_, i) => i)
    for (let i = 0; i < n; i++) {
      let p = i,
        q = i
      for (let c = i; c < (complete ? n : i + 1); c++)
        for (let j = i; j < n; j++)
          if (Math.abs(A[j][c]) > Math.abs(A[p][q])) {
            p = j
            q = c
          }
      if (Math.abs(A[p][q]) < 1e-14)
        throw Error('Singular circuit. Check floating nodes and conflicting voltage sources.')
      ;[A[i], A[p]] = [A[p], A[i]]
      ;[perm[i], perm[p]] = [perm[p], perm[i]]
      if (q !== i) {
        for (const row of A) [row[i], row[q]] = [row[q], row[i]]
        ;[cols[i], cols[q]] = [cols[q], cols[i]]
      }
      for (let j = i + 1; j < n; j++) {
        const f = (A[j][i] /= A[i][i])
        for (let k = i + 1; k < n; k++) A[j][k] -= f * A[i][k]
      }
    }
    return (b) => {
      const x = Float64Array.from(perm, (i) => b[i])
      for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) x[i] -= A[i][j] * x[j]
      for (let i = n - 1; i >= 0; i--) {
        for (let j = i + 1; j < n; j++) x[i] -= A[i][j] * x[j]
        x[i] /= A[i][i]
        if (!Number.isFinite(x[i]) || Math.abs(x[i]) > 1e14)
          throw Error('Divergent solution. Check units and timestep.')
      }
      if (!complete) return x
      const y = new Float64Array(n)
      cols.forEach((c, i) => (y[c] = x[i]))
      return y
    }
  }
  const ports = ['t', 'x', 'velocity', 'current', 'dt', 'mass']
  // Diode constants. Thermal voltage kT/q at 300.15 K (27 C), exact SI values of k and q.
  // GMIN is a 1e-12 S conductance across each junction, as in SPICE.
  const VT = (1.380649e-23 * 300.15) / 1.602176634e-19,
    GMIN = 1e-12,
    NEWTON_LIMIT = 100,
    RELTOL = 1e-9,
    ABSTOL = 1e-15
  // SPICE pnjlim. Limits the junction voltage step so the exponential cannot overflow.
  function pnjlim(vnew, vold, vt, vcrit) {
    if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
      if (vold > 0) {
        const arg = 1 + (vnew - vold) / vt
        return arg > 0 ? vold + vt * Math.log(arg) : vcrit
      }
      return vt * Math.log(vnew / vt)
    }
    return vnew
  }
  function run(cfg, dc = false) {
    const { mass, friction, spring, duration, steps, code } = cfg
    if (
      ![mass, friction, spring, duration, steps].every(Number.isFinite) ||
      mass < 0.001 ||
      mass > 100000 ||
      friction < 0 ||
      spring < 0 ||
      spring > 1e8 ||
      friction > 1e8 ||
      duration < 1e-6 ||
      duration > 600 ||
      steps < 10 ||
      steps > 10000 ||
      !Number.isInteger(steps)
    )
      throw Error(
        'Use positive mass, nonnegative damping and stiffness, 10 to 10000 steps and 1 µs to 600 s.'
      )
    const { parts, nodes } = parse(cfg.net),
      dt = duration / steps,
      controller = expr.compile(code, ports)
    if (!controller.keys.includes('command')) throw Error('Define command in the controller.')
    const motor = parts.find((d) => d.type === 'M')
    if (dc && motor) throw Error('Use transient analysis for electromechanical motion.')
    const impedance = mass / dt + friction + spring * dt
    let n = nodes.length
    for (const d of parts) {
      if (d.type === 'V' || (dc && d.type === 'L')) d.row = n++
      d.g =
        { R: 1 / d.v, L: dc ? 0 : dt / d.v, C: dc ? 0 : d.v / dt, M: impedance / (d.v * d.v) }[
          d.type
        ] || 0
      d.last = 0
    }
    const A = Array.from({ length: n }, () => new Float64Array(n))
    function stamp(a, b, v) {
      if (a >= 0 && b >= 0) A[a][b] += v
    }
    for (const { a, b, g, row } of parts) {
      stamp(a, a, g)
      stamp(b, b, g)
      stamp(a, b, -g)
      stamp(b, a, -g)
      if (row != null) {
        stamp(row, a, 1)
        stamp(a, row, 1)
        stamp(row, b, -1)
        stamp(b, row, -1)
      }
    }
    const diodes = parts.filter((d) => d.type === 'D')
    for (const d of diodes) {
      d.vt = d.n * VT
      d.vcrit = d.vt * Math.log(d.vt / (Math.SQRT2 * d.v))
      d.vd = 0
    }
    // Newton-Raphson for diodes. Each pass stamps the tangent conductance and equivalent
    // current at the present junction voltages and solves the linear network. That solution
    // satisfies every linear branch exactly, so the only remaining error is the gap between
    // each diode's Shockley current and its tangent at the new junction voltage. Accept the
    // pass when that gap is within RELTOL of the current plus ABSTOL for every diode.
    // Otherwise limit the junction step and repeat.
    const pristine = diodes.length ? A.map((r) => Float64Array.from(r)) : null
    function newton(rhs, t) {
      const stall = () => {
        throw Error(
          'Diode solution did not converge' +
            (dc ? ' at the DC operating point' : ' at ' + t + ' s') +
            '. Check the circuit or use more steps.'
        )
      }
      for (let pass = 0; pass < NEWTON_LIMIT; pass++) {
        const M = pristine.map((r) => Float64Array.from(r)),
          b = Float64Array.from(rhs)
        for (const d of diodes) {
          const e = Math.exp(d.vd / d.vt)
          d.gd = (d.v / d.vt) * e + GMIN
          d.id = d.v * (e - 1) + GMIN * d.vd
          // Eliminate the internal junction node from the linearized series pair.
          const scale = 1 + d.rs * d.gd
          const ieq = (d.id - d.gd * d.vd) / scale
          d.gd /= scale
          d.ieq = ieq
          if (!Number.isFinite(d.gd)) stall()
          if (d.a >= 0) {
            M[d.a][d.a] += d.gd
            b[d.a] -= ieq
          }
          if (d.b >= 0) {
            M[d.b][d.b] += d.gd
            b[d.b] += ieq
          }
          if (d.a >= 0 && d.b >= 0) {
            M[d.a][d.b] -= d.gd
            M[d.b][d.a] -= d.gd
          }
        }
        const u = factor(M, true)(b)
        let settled = true
        for (const d of diodes) {
          const terminal = (u[d.a] ?? 0) - (u[d.b] ?? 0),
            tangent = d.ieq + d.gd * terminal,
            raw = terminal - d.rs * tangent,
            exact = d.v * Math.expm1(raw / d.vt) + GMIN * raw
          if (
            !Number.isFinite(exact) ||
            Math.abs(exact - tangent) >
              RELTOL * Math.max(Math.abs(exact), Math.abs(tangent)) + ABSTOL
          )
            settled = false
          d.next = raw
        }
        for (const d of diodes) d.vd = settled ? d.next : pnjlim(d.next, d.vd, d.vt, d.vcrit)
        if (settled) return u
      }
      stall()
    }
    const solve = diodes.length ? null : factor(A),
      rows = []
    let x = 0,
      velocity = 0,
      current = 0,
      energy = 0
    for (let j = 0; j < (dc ? 1 : steps); j++) {
      const t = j * dt,
        command = Math.max(
          -1,
          Math.min(1, controller.run({ t, x, velocity, current, dt, mass }).command)
        )
      const rhs = new Float64Array(n)
      for (const d of parts) {
        const { a, b, g, v, row, type } = d
        d.offset =
          type === 'I'
            ? v
            : type === 'L'
              ? d.last
              : type === 'C'
                ? -g * d.last
                : type === 'M'
                  ? (spring * x - (mass / dt) * velocity) / v
                  : 0
        if (a >= 0) rhs[a] -= d.offset
        if (b >= 0) rhs[b] += d.offset
        if (row != null)
          rhs[row] =
            type === 'L'
              ? 0
              : v *
                (d.mode === 'SIN'
                  ? Math.sin(2 * Math.PI * d.hz * (dc ? 0 : t + dt))
                  : d.mode === 'DRIVE'
                    ? command
                    : 1)
      }
      const u = solve ? solve(rhs) : newton(rhs, (j + 1) * dt),
        out = { t: dc ? 0 : (j + 1) * dt, command }
      nodes.forEach((key, i) => (out['v_' + key] = u[i]))
      let power = 0
      for (const d of parts) {
        const voltage = (u[d.a] ?? 0) - (u[d.b] ?? 0)
        const amps =
          d.type === 'D'
            ? d.rs
              ? d.ieq + d.gd * voltage
              : d.v * Math.expm1(voltage / d.vt) + GMIN * voltage
            : d.row != null
              ? u[d.row]
              : d.g * voltage + d.offset
        out['i_' + d.name] = amps
        d.last = d.type === 'C' ? voltage : amps
        if (d.type === 'V' || d.type === 'I') power -= voltage * amps
        if (d.type === 'M') {
          current = amps
          velocity = voltage / d.v
          x += dt * velocity
        }
      }
      if (!dc) energy += power * dt
      Object.assign(out, { x, velocity, current, source_w: power, energy_j: energy, mass })
      if (!Object.values(out).every(Number.isFinite)) throw Error('Check circuit values and units.')
      rows.push(out)
    }
    return { rows, nodes, parts, motor, controller, dc, dt }
  }
  function spice(cfg) {
    const { parts, nodes } = parse(cfg.net)
    if (parts.some((p) => p.mode === 'DRIVE' || p.type === 'M'))
      throw Error(
        'SPICE export accepts R, L, C, D, I and fixed or sine V. Choose an electrical preset.'
      )
    if (
      [parts.map((p) => p.name), nodes].some(
        (a) => new Set(a.map((s) => s.toLowerCase())).size !== a.length
      )
    )
      throw Error('SPICE names must differ beyond letter case.')
    const diodes = parts.filter((p) => p.type === 'D')
    const deck = parts.map((p) =>
      [
        p.name,
        nodes[p.a] || 0,
        nodes[p.b] || 0,
        p.type === 'D'
          ? 'FT_' + p.name
          : p.mode === 'SIN'
            ? 'SIN(0 ' + p.v + ' ' + p.hz + ')'
            : p.v,
      ].join(' ')
    )
    for (const p of diodes) {
      const id = cfg.net.split('\n')[p.line].match(/\/\/ vendor=(\w+)$/)?.[1]
      const card = Object.hasOwn(vendorCards, id) ? vendorCards[id] : null
      const full = card && p.v === number(card.is) && p.n === card.n && p.rs === number(card.rs)
      if (full) deck.push('* Diodes Incorporated ' + id + ' ' + card.url)
      deck.push(
        '.model FT_' +
          p.name +
          ' D(IS=' +
          p.v +
          ' N=' +
          p.n +
          (p.rs ? ' RS=' + p.rs : '') +
          (full ? ' ' + card.extra : '') +
          ')'
      )
    }
    run(cfg)
    return [
      diodes.length ? 'FlightTrace transient with diodes' : 'FlightTrace linear transient',
      ...deck,
      '.tran ' + cfg.duration / cfg.steps + ' ' + cfg.duration + ' uic',
      '.end',
      '',
    ].join('\n')
  }
  // Published numerical parameters. The in-browser Shockley solver uses IS, N and RS.
  // Additional device physics stay in the generated SPICE deck.
  const vendorCards = {
    '1N4148W': {
      is: '10.4n',
      rs: '51.5m',
      n: 2.07,
      extra: 'BV=75 IBV=1u CJO=2p M=0.333 TT=5.76n',
      url: 'https://www.diodes.com/spice/download/1589/1N4148W.spice.txt',
    },
    '1N4007G': {
      is: '65.4p',
      rs: '42.2m',
      n: 1.36,
      extra: 'BV=1000 IBV=5u CJO=14.8p M=0.333 TT=2.88u',
      url: 'https://www.diodes.com/spice/download/344/1N4007G.spice.txt',
    },
    '1N4001G': {
      is: '65.4p',
      rs: '42.2m',
      n: 1.36,
      extra: 'BV=50 IBV=5u CJO=14.8p M=0.333 TT=2.88u',
      url: 'https://www.diodes.com/spice/download/395/1N4001G.spice.txt',
    },
  }
  const isDC = (net) => /^\* FT-DC\r?\n/.test(net)
  return { parse, run, presets, ports, number, spice, vendorCards, isDC }
})()
if (typeof module !== 'undefined') module.exports = Circuit
