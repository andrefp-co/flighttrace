'use strict'
// Regulated branch, with outgoing and return conductors. SI except named units.
const Distribution = (() => {
  const defaults = {
    route: 'ideal',
    rail: 5,
    gauge: 22,
    length: 1,
    contact: 10,
    limit: 3,
    ambient: 25,
    theta: 100,
  }
  function validate(c) {
    if (
      !['ideal', 'manual', 'cad'].includes(c?.route) ||
      ![3.3, 5, 12, 24, 28].includes(c.rail) ||
      !Number.isInteger(c.gauge)
    )
      throw Error('Check board feed settings')
    for (const [k, lo, hi] of [
      ['gauge', 10, 30],
      ['length', 0, 200],
      ['contact', 0, 1000],
      ['limit', 0.001, 100],
      ['ambient', -50, 150],
      ['theta', 0, 1000],
    ]) {
      if (!Number.isFinite(c[k]) || c[k] < lo || c[k] > hi)
        throw Error(k + ' outside ' + lo + ' to ' + hi)
    }
  }
  function solve(c, watts, pos) {
    validate(c)
    if (!Number.isFinite(watts) || watts < 0) throw Error('Invalid branch power')
    if (c.route === 'ideal') return { loss: 0, cut: 0, label: 'Ideal branch' }
    if (c.route === 'cad' && !pos) throw Error('Mount board in CAD to route')
    const metres = c.route === 'cad' ? pos.reduce((s, x) => s + Math.abs(x), 0) : c.length
    // AWG nominal bare diameter, annealed copper at entered ambient temperature.
    const diameter = 0.127 * 92 ** ((36 - c.gauge) / 39),
      area = (Math.PI * diameter ** 2) / 4
    const ohm = (2 * metres * 0.017241 * (1 + 0.00393 * (c.ambient - 20))) / area + c.contact / 1000
    const disc = c.rail ** 2 - 4 * ohm * watts
    const current = disc >= 0 ? (2 * watts) / (c.rail + Math.sqrt(disc)) : 0
    const trip = disc < 0 ? 'No DC solution' : current > c.limit ? 'Overcurrent trip' : ''
    const loss = trip ? 0 : Math.min(watts, ohm * current ** 2)
    const volts = trip ? 0 : c.rail - ohm * current
    const label =
      c.rail +
      ' V → J1 · ' +
      metres.toFixed(3) +
      ' m · AWG ' +
      c.gauge +
      ' · ' +
      (trip ||
        volts.toFixed(3) + ' V / ' + current.toFixed(3) + ' A / ' + loss.toPrecision(3) + ' W loss')
    return {
      metres,
      ohm,
      volts,
      amps: trip ? 0 : current,
      loss,
      cut: trip ? watts : 0,
      trip,
      label,
    }
  }
  function thermal(board, c) {
    validate(c)
    return board.devices
      .filter((d) => d.type === 'R' || d.type === 'D')
      .map((d) => {
        const avg =
          board.rows.reduce(
            (s, r) => s + ((r['v_' + d.a] ?? 0) - (r['v_' + d.b] ?? 0)) * r['i_' + d.name],
            0
          ) / board.rows.length
        return { ref: d.ref, avg, temperature: c.ambient + avg * c.theta }
      })
  }
  return { solve, validate, defaults, thermal }
})()
if (typeof module !== 'undefined') module.exports = Distribution
