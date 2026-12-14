'use strict'
const ScopeStudy = (() => {
  function microstrip(h, er, w = 0.32) {
    if (![h, er, w].every(Number.isFinite) || er < 1 || er > 30 || h < 0.01 || h > 10 || w <= 0)
      throw Error('Check dielectric dimensions')
    const u = w / h,
      eff =
        (er + 1) / 2 +
        ((er - 1) / 2) * (1 / Math.sqrt(1 + 12 / u) + (u < 1 ? 0.04 * (1 - u) ** 2 : 0))
    return u < 1
      ? (60 / Math.sqrt(eff)) * Math.log(8 / u + u / 4)
      : (120 * Math.PI) / Math.sqrt(eff) / (u + 1.393 + 0.667 * Math.log(u + 1.444))
  }
  function compare(rows, d, csv) {
    const lines = csv.trim().split(/\r?\n/)
    if (lines.shift().trim() !== 'time_s,voltage_v' || lines.length < 2)
      throw Error('Expected time_s,voltage_v and at least two points')
    const volts = (r) => (r['v_' + d.a] ?? 0) - (r['v_' + d.b] ?? 0)
    let i = 1,
      prev = -Infinity,
      sum = 0,
      n = 0,
      peak = 0
    for (const line of lines) {
      const fields = line.split(','),
        [t, v] = fields.map(Number)
      if (
        fields.length !== 2 ||
        fields.some((x) => !x.trim()) ||
        ![t, v].every(Number.isFinite) ||
        t <= prev
      )
        throw Error('Use increasing timestamps and numeric readings')
      prev = t
      if (t < rows[0].t || t > rows.at(-1).t) continue
      while (rows[i].t < t) i++
      const a = rows[i - 1],
        b = rows[i],
        e = v - volts(a) - ((volts(b) - volts(a)) * (t - a.t)) / (b.t - a.t)
      sum += e * e
      peak = Math.max(peak, Math.abs(e))
      n++
    }
    if (n < 2) throw Error('Need two readings inside the simulation interval')
    return { n, peak, rms: Math.sqrt(sum / n) }
  }
  return { microstrip, compare }
})()
if (typeof module !== 'undefined') module.exports = ScopeStudy
