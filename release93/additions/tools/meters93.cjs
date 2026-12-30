'use strict'
// Read existing package counters only. No process is elevated here.
const fs = require('node:fs')
const path = require('node:path')
const { setTimeout: sleep } = require('node:timers/promises')
function need(ok, why) {
  if (!ok) throw Error('Energy hold · ' + why)
}
function uint(text) {
  need(/^\d+$/.test(text) && Number.isSafeInteger(+text), 'invalid counter')
  return +text
}
function snapshot(root) {
  const dirs = fs.readdirSync(root)
  const found = new Map()
  for (const driver of ['intel-rapl', 'amd-rapl', 'intel-rapl-mmio']) {
    for (const base of [root, ...(dirs.includes(driver) ? [path.join(root, driver)] : [])]) {
      for (const name of fs.readdirSync(base).sort()) {
        if (!new RegExp('^' + driver + ':\\d+$').test(name)) continue
        const at = path.join(base, name)
        const read = (k) => fs.readFileSync(path.join(at, k), 'utf8').trim()
        const label = read('name')
        if (!/^package-\d+$/.test(label)) continue
        const key = fs.realpathSync(at)
        if (found.has(label)) {
          need(found.get(label).key === key, 'duplicate package')
          continue
        }
        const uj = uint(read('energy_uj')),
          range = uint(read('max_energy_range_uj'))
        need(uj < range, 'package counter exceeds range')
        found.set(label, { key, label, driver, uj, range })
      }
    }
    if (found.size) break // Do not double count overlapping MSR and MMIO domains.
  }
  need(found.size, 'no readable package counters')
  return [...found.values()]
}
function packageTotals(packages) {
  need(
    packages.length && new Set(packages.map((p) => p.label)).size === packages.length,
    'missing or repeated package'
  )
  let total = 0
  for (const { label, before, after, range, driver, checks } of packages) {
    need(
      /^package-\d+$/.test(label) &&
        [before, after, range].every(Number.isSafeInteger) &&
        before >= 0 &&
        after > before &&
        after < range,
      'package unavailable, stalled, reset or wrapped'
    )
    need(['intel-rapl', 'amd-rapl', 'intel-rapl-mmio'].includes(driver), 'package driver')
    let previous = before
    for (const sample of checks) {
      need(
        Number.isSafeInteger(sample) && sample >= previous && sample <= after,
        'counter reset during trial'
      )
      previous = sample
    }
    total += after - before
  }
  need(Number.isSafeInteger(total), 'counter overflow')
  return total / 1e6
}
function linux(root = '/sys/class/powercap') {
  const domains = snapshot(root)
  function read() {
    const samples = snapshot(root)
    need(
      samples.length === domains.length &&
        samples.every(
          (s, i) =>
            s.key === domains[i].key && s.range === domains[i].range && s.label === domains[i].label
        ),
      'power domains changed'
    )
    return samples
  }
  return {
    kind: 'powercap',
    scope:
      'Package energy from readable Linux powercap domains, including background work. No dedicated GPU, display or wall measurement.',
    async sample(run) {
      const a = read()
      const t = performance.now()
      const polling = []
      let failed, result
      // Watch long blocks for resets or wrap even if the last value recovers.
      const timer = setInterval(() => {
        if (failed) return
        try {
          polling.push(read())
        } catch (e) {
          failed = e
        }
      }, 250)
      try {
        result = await run()
      } finally {
        clearInterval(timer)
      }
      if (failed) throw failed
      const elapsed = performance.now() - t
      const b = read()
      need(
        elapsed <= 20000 && Math.abs(elapsed - result.ms) < 50,
        'unstable package measurement window'
      )
      const packages = a.map(({ label, driver, range, uj }, i) => ({
        label,
        driver,
        range,
        before: uj,
        after: b[i].uj,
        checks: polling.map((row) => row[i].uj),
      }))
      const packageJ = packageTotals(packages)
      return { ...result, packages, packageJ, joulesPerResult: packageJ / result.operations }
    },
  }
}
function parseLog(text) {
  const lines = text
    .slice(0, text.lastIndexOf('\n') + 1)
    .trim()
    .split(/\r?\n/)
  need(lines.shift() === 'epochMs,joules', 'expected a live epochMs,joules CSV')
  const out = []
  for (const line of lines) {
    need(/^\d{13},\d+(?:\.\d+)?$/.test(line), 'invalid CSV sample')
    const [ms, j] = line.split(',').map(Number)
    const prev = out.at(-1)
    need(
      Number.isFinite(j) && (!prev || (ms > prev.ms && j >= prev.j)),
      'time or energy counter reset'
    )
    out.push({ ms, j })
  }
  need(out.length >= 2, 'too few samples')
  return out
}
function interpolate(rows, { epochMs: a, endEpochMs: b, ms }) {
  need(
    [a, b].every(Number.isSafeInteger) && b > a && Math.abs(b - a - ms) <= 20,
    'clock discontinuity'
  )
  const i = rows.findLastIndex((r) => r.ms <= a),
    k = rows.findIndex((r) => r.ms >= b)
  need(i >= 0 && k > i, 'meter does not cover verified work')
  const samples = rows.slice(i, k + 1)
  for (let n = 1; n < samples.length; n++) {
    const x = samples[n - 1],
      y = samples[n]
    need(y.ms > x.ms && y.ms - x.ms <= 250 && y.j >= x.j && x.j >= 0, 'meter gap or reset')
  }
  const at = (time, x, y) => x.j + (y.j - x.j) * ((time - x.ms) / (y.ms - x.ms))
  const wallJ = at(b, samples.at(-2), samples.at(-1)) - at(a, samples[0], samples[1])
  need(Number.isFinite(wallJ) && wallJ > 0, 'meter failed to register consumption')
  return { samples, wallJ }
}
function external(file) {
  function read() {
    const info = fs.lstatSync(file)
    need(info.isFile() && info.size <= 4 * 1024 * 1024, 'use a regular meter log up to 4 MiB')
    return parseLog(fs.readFileSync(file, 'utf8'))
  }
  const initial = read()
  const age = Date.now() - initial.at(-1).ms
  need(age >= 0 && age <= 1000, 'start a live meter log using the same system clock')
  return {
    kind: 'external',
    scope:
      'External cumulative meter readings supplied by the operator. Includes everything on that meter. Endpoints interpolated. Physical source unverified.',
    async sample(run) {
      const result = await run()
      await sleep(600)
      const { samples, wallJ } = interpolate(read(), result)
      return { ...result, samples, wallJ, joulesPerResult: wallJ / result.operations }
    },
  }
}
module.exports = { linux, external, packageTotals, parseLog, interpolate }
