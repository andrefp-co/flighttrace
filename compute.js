'use strict'
// Small expression language shared by the worksheet and monitor generator.
const Compute = (() => {
  const funcs = {
    abs: Math.abs,
    sqrt: Math.sqrt,
    sin: Math.sin,
    cos: Math.cos,
    exp: Math.exp,
    log: Math.log,
    pow: Math.pow,
    min: (x, y) => Math.min(x, y),
    max: (x, y) => Math.max(x, y),
  }
  const ops = {
    '+': (a, b) => a + b,
    '-': (a, b) => a - b,
    '*': (a, b) => a * b,
    '/': (a, b) => a / b,
    '<': (a, b) => +(a < b),
    '>': (a, b) => +(a > b),
    '<=': (a, b) => +(a <= b),
    '>=': (a, b) => +(a >= b),
  }
  function compile(source, names) {
    if (typeof source !== 'string' || source.length > 4096)
      throw Error('Script limit is 4096 characters')
    const steps = [],
      errors = [],
      symbols = new Map(names.map((key, i) => [key, 'v' + i]))
    // Report every faulty line in one pass. A failed line still reserves its name so
    // later lines that use it are not reported a second time.
    for (const [number, line] of source.split('\n').entries()) {
      const src = line.split('//')[0].trim()
      if (!src) continue
      const name = src.match(/^[A-Za-z][A-Za-z0-9_]{0,39}(?=\s*=)/)?.[0]
      try {
        statement(number, src)
      } catch (e) {
        errors.push({ line: number + 1, message: e.message })
        if (name && !symbols.has(name) && !(name in Object.prototype))
          symbols.set(name, 'v' + symbols.size)
      }
    }
    if (errors.length) {
      const error = Error(errors.map((e) => e.message).join('\n'))
      error.errors = errors
      throw error
    }
    function statement(number, src) {
      function fail(msg) {
        throw Error('Line ' + (number + 1) + ' · ' + msg)
      }
      const tokens = src.match(/(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_]\w*|<=|>=|\S/g)
      if (tokens.length > 128 || steps.length >= 24)
        fail('Limit of 128 tokens per line and 24 outputs')
      let pos = 0
      const peek = () => tokens[pos],
        take = () => tokens[pos++]
      function expect(t) {
        if (take() !== t) fail('Expected ' + t)
      }
      const key = take()
      if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key) || symbols.has(key) || key in Object.prototype)
        fail('Choose a new channel name')
      expect('=')
      function expr(level = 0) {
        if (level === 3) {
          const t = take()
          if (t === '-') {
            const a = expr(3)
            return { fn: (r) => -a.fn(r), cpp: '(-' + a.cpp + ')' }
          }
          if (t === '(') {
            const a = expr()
            expect(')')
            return a
          }
          if (Number.isFinite(Number(t)))
            return { fn: () => Number(t), cpp: Number(t).toExponential() }
          if (symbols.has(t)) return { fn: (r) => r[t], cpp: symbols.get(t) }
          if (Object.hasOwn(funcs, t)) {
            const f = funcs[t]
            expect('(')
            const a = expr()
            let b
            if (f.length === 2) {
              expect(',')
              b = expr()
            }
            expect(')')
            return {
              fn: b ? (r) => f(a.fn(r), b.fn(r)) : (r) => f(a.fn(r)),
              cpp: 'std::' + t + '(' + a.cpp + (b ? ',' + b.cpp : '') + ')',
            }
          }
          fail('Unknown input ' + (t ?? 'at end of expression'))
        }
        let left = expr(level + 1)
        while (
          [
            ['<', '>', '<=', '>='],
            ['+', '-'],
            ['*', '/'],
          ][level].includes(peek())
        ) {
          const op = take(),
            a = left,
            b = expr(level + 1),
            f = ops[op]
          left = { fn: (r) => f(a.fn(r), b.fn(r)), cpp: 'double(' + a.cpp + op + b.cpp + ')' }
        }
        return left
      }
      const result = expr()
      if (peek() === ';') take()
      if (peek() != null) fail('Unexpected ' + peek())
      const id = 'v' + symbols.size
      symbols.set(key, id)
      steps.push({ key, id, ...result })
    }
    if (!steps.length) throw Error('Write one assignment per line')
    return {
      keys: steps.map((a) => a.key),
      run(row) {
        const out = Object.create(null)
        for (const step of steps) {
          const v = step.fn(row)
          if (!Number.isFinite(v)) throw Error('Invalid ' + step.key + ' at ' + row.t + ' s')
          out[step.key] = row[step.key] = v
        }
        return out
      },
      header({ includeNames = true } = {}) {
        // A JSON input key is data, never arbitrary text inside generated C++.
        if (
          names.length > 128 ||
          new Set(names).size !== names.length ||
          names.some(
            (name) => typeof name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name)
          )
        )
          throw Error(
            'Use up to 128 unique channel identifiers of 1 to 64 ASCII letters, digits and underscores.'
          )
        return [
          '#pragma once',
          '#include <algorithm>',
          '#include <cmath>',
          '#include <array>',
          'namespace swort {',
          '// Inputs in SI units, in order: ' +
            names.map((name, i) => (includeNames ? name : 'v' + i)).join(', '),
          '// Outputs: ' + steps.map((s) => s.key).join(', '),
          'inline std::array<double, ' +
            steps.length +
            '> evaluate(' +
            names.map((k, i) => 'double v' + i).join(', ') +
            ') {',
          ...steps.map((s) => '  const double ' + s.id + ' = ' + s.cpp + ';'),
          '  return {' + steps.map((s) => s.id).join(', ') + '};',
          '}',
          '}',
          '',
        ].join('\n')
      },
    }
  }
  const fields = {
    volts: [24, 6, 60],
    ah: [6, 1, 100],
    resistance: [80, 0, 1000],
    efficiency: [92, 50, 100],
    computer: [15, 0, 200],
    sensors: [8, 0, 200],
    radio: [12, 0, 200],
    servos: [35, 0, 300],
    limit: [5, 0.1, 80],
    threshold: [22, 1, 60],
  }
  const defaults = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v[0]]))
  const firmware =
    '// Monitor sampled at each recorded frame\nmargin = bus_v - threshold\nlow_voltage = margin < 0\noverload = current > limit\nwarning = max(low_voltage, overload)'
  const script =
    '// Derived signals for each recorded sample\nkinetic_j = 0.5 * mass * v * v\npotential_j = mass * 9.80665 * h\nenergy_kj = (kinetic_j + potential_j) / 1000\npropulsive_kw = thrust * v / 1000'
  const ports = ['t', 'bus_v', 'current', 'remaining_ah', 'threshold', 'limit', 'soc_pct', 'ocv_v']
  function validate(b) {
    for (const [key, [, lo, hi]] of Object.entries(fields)) {
      if (!Number.isFinite(b[key]) || b[key] < lo || b[key] > hi)
        throw Error(key + ' must be between ' + lo + ' and ' + hi)
    }
  }
  // Normalized, illustrative Li-ion resting curve, referenced to full-pack OCV.
  const curve = [
    [0, 3],
    [0.05, 3.35],
    [0.15, 3.6],
    [0.5, 3.75],
    [0.8, 3.96],
    [1, 4.2],
  ]
  function ocv(b, f) {
    if (b.profile !== 'li-ion') return b.volts
    const i = curve.findIndex(([x]) => x >= f)
    if (i === 0) return (b.volts * 3) / 4.2
    const [x, y] = curve[i - 1],
      [u, v] = curve[i]
    return (b.volts * (y + ((f - x) / (u - x)) * (v - y))) / 4.2
  }
  // Isolated accessory bus. Solve (Voc - IR)I = P for the low-current root.
  function circuit(b, rows, source) {
    validate(b)
    if (
      !['fixed', 'li-ion'].includes(b.profile ?? 'fixed') ||
      !Number.isFinite(b.initialPct ?? 100) ||
      (b.initialPct ?? 100) < 0 ||
      (b.initialPct ?? 100) > 100
    )
      throw Error('Invalid pack profile or initial charge')
    const monitor = compile(source, ports)
    if (!monitor.keys.includes('warning')) throw Error('Define a warning output')
    const boards = b.boards_w ?? 0
    if (!Number.isFinite(boards) || boards < 0 || boards > 8000)
      throw Error('Invalid additional board demand')
    const cut = b.cut_w ?? 0,
      branchLoss = b.branch_loss_w ?? 0,
      connected = boards - cut
    // Up to eight branch demands and trips are summed independently. At the
    // transfer limit, subtracting the trips can round below the true loss.
    if (
      !Number.isFinite(cut) ||
      cut < 0 ||
      cut > boards ||
      !Number.isFinite(branchLoss) ||
      branchLoss < 0 ||
      branchLoss > connected + 8 * Number.EPSILON * boards
    )
      throw Error('Invalid branch power')
    const loss = Math.min(branchLoss, connected)
    const harness = b.harness ?? 0
    if (!Number.isFinite(harness) || harness < 0 || harness > 5000)
      throw Error('Harness resistance must be 0 to 5000 mΩ')
    const backup = b.backup
    if (backup) {
      for (const [key, lo, hi] of [
        ['volts', 6, 60],
        ['ah', 0.01, 100],
        ['resistance', 0, 1000],
        ['transfer', 0, 1800],
      ]) {
        if (!Number.isFinite(backup[key]) || backup[key] < lo || backup[key] > hi)
          throw Error('Check backup ' + key)
      }
    }
    let supply = b,
      primary = 0
    let remaining = b.ah * ((b.initialPct ?? 100) / 100),
      last = 0,
      prev = 0
    const data = rows.map((r) => {
      if (!Number.isFinite(r.t) || r.t < last) throw Error('Expected ordered sample times')
      remaining = Math.max(0, remaining - ((r.t - last) * prev) / 3600)
      if (!Number.isFinite(r.bank)) throw Error('Invalid bank angle')
      const servo_w = b.servos * (0.15 + 0.85 * Math.min(1, Math.abs(r.bank) / 65))
      const demand = b.computer + b.sensors + b.radio + servo_w + boards
      const output = demand - cut + loss
      const input = (output * 100) / b.efficiency
      if (supply === b) {
        primary = remaining
        if (backup && (r.t + 1e-9 >= backup.transfer || remaining <= 0)) {
          supply = { ...backup, profile: 'fixed' }
          remaining = supply.ah
        }
      }
      const R = (supply.resistance + harness) / 1000
      const soc_pct = (100 * remaining) / supply.ah,
        ocv_v = ocv(supply, remaining / supply.ah)
      const disc = ocv_v * ocv_v - 4 * R * input
      const online = disc >= 0 && remaining > 0
      const current = online ? (2 * input) / (ocv_v + Math.sqrt(disc)) : 0
      const bus_v = online ? ocv_v - current * R : 0
      last = r.t
      prev = current
      const sample = {
        t: r.t,
        bus_v,
        current,
        remaining_ah: remaining,
        soc_pct,
        ocv_v,
        threshold: b.threshold,
        limit: b.limit,
      }
      const result = monitor.run(sample)
      return {
        t: r.t,
        bus_v,
        current,
        remaining_ah: remaining,
        soc_pct,
        ocv_v,
        on_backup: +(supply !== b),
        primary_ah: primary,
        backup_ah: supply === b ? (backup?.ah ?? 0) : remaining,
        demand_w: demand,
        servo_w,
        boards_w: boards,
        delivered_w: online ? demand - cut : 0,
        branch_loss_w: online ? loss : 0,
        cut_w: cut,
        pack_v: online ? ocv_v - (current * supply.resistance) / 1000 : 0,
        harness_drop_v: (current * harness) / 1000,
        harness_loss_w: (current * current * harness) / 1000,
        pack_loss_w: (current * current * supply.resistance) / 1000,
        converter_loss_w: online ? Math.max(0, input - output) : 0,
        unserved_w: online ? cut : demand,
        online: +online,
        values: result,
      }
    })
    return { monitor, data }
  }
  return { compile, circuit, fields, ports, defaults, firmware, script, validate }
})()
if (typeof module !== 'undefined') module.exports = Compute
