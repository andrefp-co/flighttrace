'use strict'
// Strict numeric CSV or flat JSON lines. No commands, expressions or network access.
class Capture {
  constructor() {
    this.header = []
    this.rows = []
    this.pending = ''
    this.skipped = 0
    this.bytes = 0
    this.dropping = false
  }

  push(chunk) {
    const lines = (this.pending + chunk).split('\n')
    this.pending = lines.pop()
    for (const line of lines) {
      if (this.dropping) {
        this.dropping = false
        continue
      }
      if (!line.trim()) continue
      if (line.length > 2048 || !this.accept(line.trim())) this.skipped++
    }
    if (this.pending.length > 2048) {
      if (!this.dropping) this.skipped++
      this.pending = ''
      this.dropping = true
    }
  }

  accept(line) {
    let cells, names
    if (line.startsWith('{')) {
      let obj
      try {
        obj = JSON.parse(line)
      } catch {
        return false
      }
      names = this.header.length ? this.header : Object.keys(obj)
      if (Object.keys(obj).length !== names.length) return false
      cells = names.map((k) => obj[k])
      if (!cells.every(Number.isFinite)) return false
    } else {
      const parts = line.split(',').map((x) => x.trim())
      if (!this.header.length) names = parts
      else {
        if (line === this.header.join(',')) return true
        if (parts.some((x) => !x)) return false
        // Decimal notation only. Number() alone would read 0x10 as 16.
        cells = parts.map((x) =>
          /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(x) ? Number(x) : NaN
        )
      }
    }
    if (!this.header.length) {
      if (
        !names ||
        names.length < 2 ||
        names.length > 17 ||
        !names.every((k) => /^[a-z][a-z0-9_]{0,39}$/.test(k)) ||
        new Set(names).size !== names.length ||
        names.filter((k) => /^time_(s|ms|us)$/.test(k)).length !== 1 ||
        names.some((k) => k === 'time' || /^(event|t|timestamp|elapsed)(_(ms|s|us))?$/.test(k))
      )
        return false
      this.header = names
      this.index = names.findIndex((k) => /^time_(s|ms|us)$/.test(k))
      this.factor = { time_s: 1, time_ms: 1000, time_us: 1e6 }[names[this.index]]
      if (!cells) return true
    }
    if (
      cells.length !== this.header.length ||
      !cells.every((x) => Number.isFinite(x) && Math.abs(x) <= 1e100)
    )
      return false
    if (this.rows.length && cells[this.index] <= this.rows.at(-1)[this.index]) return false
    if (this.rows.length >= 50000 || this.bytes + line.length > 8000000)
      throw Error('Capture full. Save or review these samples.')
    this.bytes += line.length
    this.rows.push(cells)
    return true
  }

  csv() {
    return [this.header.join(','), ...this.rows.map((row) => row.join(','))].join('\n')
  }

  series(index) {
    const rows = this.rows.slice(-2000)
    const t = rows.map((r) => (r[this.index] - this.rows[0][this.index]) / this.factor)
    return { t, v: rows.map((r) => r[index]) }
  }
}
if (typeof module !== 'undefined') module.exports = Capture
