'use strict'
// Modified nodal analysis. Positive terminal first. SI units internally.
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
        fail('Use unique names starting with V, R, C, L, I, D or M')
      ids.add(name)
      if (!a || !b || ![a, b].every((x) => /^\w{1,16}$/.test(x)) || a === b || !value)
        fail('Use two distinct nodes and a value')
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
  // The network is linear at fixed dt. Factor once and solve anew at each sample.
  function factor(A) {
    const n = A.length,
      perm = Array.from({ length: n }, (_, i) => i)
    for (let i = 0; i < n; i++) {
      let p = i
      for (let j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j
      if (Math.abs(A[p][i]) < 1e-14)
        throw Error('Singular circuit. Check floating nodes and conflicting voltage sources.')
      ;[A[i], A[p]] = [A[p], A[i]]
      ;[perm[i], perm[p]] = [perm[p], perm[i]]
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
      return x
    }
  }
  const ports = ['t', 'x', 'velocity', 'current', 'dt', 'mass']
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
    // Piecewise Newton linearization of the ideal Shockley law at 27 C.
    // Limit the forward update, keep reverse voltages unconstrained.
    const diodes = parts.filter((d) => d.type === 'D'),
      vt = 8.617333262145e-5 * 300.15
    function nonlinear(rhs) {
      for (let k = 0; k < 60; k++) {
        const J = A.map((row) => row.slice()),
          bvec = rhs.slice()
        for (const d of diodes) {
          const { a, b, v } = d,
            x = d.bias ?? 0
          const g = (v * Math.exp(x / vt)) / vt,
            offset = v * Math.expm1(x / vt) - g * x
          if (a >= 0) {
            J[a][a] += g
            bvec[a] -= offset
          }
          if (b >= 0) {
            J[b][b] += g
            bvec[b] += offset
          }
          if (a >= 0 && b >= 0) {
            J[a][b] -= g
            J[b][a] -= g
          }
        }
        const result = factor(J)(bvec)
        let done = true
        for (const d of diodes) {
          const x = (result[d.a] ?? 0) - (result[d.b] ?? 0),
            prior = d.bias ?? 0
          if (Math.abs(x - prior) > 1e-9) done = false
          d.bias = Math.min(x, Math.max(0, prior) + 0.08)
          if (d.bias > 1.6) throw Error('Diode overdrive. Check series resistance.')
        }
        if (done) return result
      }
      throw Error('Diode solver did not converge. Check source or timestep.')
    }
    const solve = diodes.length ? nonlinear : factor(A),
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
      const u = solve(rhs),
        out = { t: dc ? 0 : (j + 1) * dt, command }
      nodes.forEach((key, i) => (out['v_' + key] = u[i]))
      let power = 0
      for (const d of parts) {
        const voltage = (u[d.a] ?? 0) - (u[d.b] ?? 0)
        const amps =
          d.type === 'D'
            ? d.v * Math.expm1(voltage / vt)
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
    const deck = parts.map((p) =>
      [
        p.name,
        nodes[p.a] || 0,
        nodes[p.b] || 0,
        p.type === 'D'
          ? 'model_' + p.name
          : p.mode === 'SIN'
            ? 'SIN(0 ' + p.v + ' ' + p.hz + ')'
            : p.v,
      ].join(' ')
    )
    run(cfg)
    return [
      'FlightTrace transient',
      ...parts
        .filter((p) => p.type === 'D')
        .map((p) => '.model model_' + p.name + ' D(Is=' + p.v + ' N=1)'),
      ...deck,
      '.tran ' + cfg.duration / cfg.steps + ' ' + cfg.duration + ' uic',
      '.end',
      '',
    ].join('\n')
  }
  return { parse, run, presets, ports, number, spice }
})()
if (typeof module !== 'undefined') module.exports = Circuit
