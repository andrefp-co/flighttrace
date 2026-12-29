'use strict'
// Strict parser. Accept only explicit, per-interval CPU and GPU power.
// No "energy impact", frequency, battery percentage or CPU time proxies.
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const tick = () => Number(process.hrtime.bigint()) / 1e6
const count = 20,
  rate = 200
const args = [
  '/usr/bin/powermetrics',
  '--samplers',
  'cpu_power,gpu_power',
  '-b',
  '1',
  '-i',
  String(rate),
  '-n',
  String(count),
  '-a',
  '1000',
]
function need(ok, reason) {
  if (!ok) throw Error('Energy hold · ' + reason)
}
function reader() {
  const rows = []
  function line(text, arrival) {
    const header =
      /^\s*\*+\s*Sampled system activity\b.*?\(([0-9]+(?:\.[0-9]+)?)\s*ms\s+elapsed\)/i.exec(text)
    if (header) {
      const ms = Number(header[1])
      need(ms >= rate * 0.5 && ms <= rate * 1.8, 'unstable sample interval')
      if (rows.length) complete(rows.at(-1))
      rows.push({ arrival, ms })
      return rows.length
    }
    if (!rows.length) return 0
    if (/^\s*(?:CPU|GPU) Power\s*:/i.test(text)) {
      const m = /^\s*(CPU|GPU) Power\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*(mW|W)\s*$/i.exec(text)
      need(m, 'unknown power format')
      const key = m[1].toLowerCase(),
        value = Number(m[2]) * (m[3].toLowerCase() === 'w' ? 1000 : 1)
      need(
        value >= 0 && value < 1000000 && rows.at(-1)[key] === undefined,
        'invalid or duplicate channel'
      )
      rows.at(-1)[key] = value
    }
    return 0
  }
  function complete(r) {
    need(Number.isFinite(r.cpu) && Number.isFinite(r.gpu), 'missing CPU or GPU channel')
  }
  function finish() {
    need(rows.length === count, 'incomplete sample stream')
    complete(rows.at(-1))
    let elapsed = 0
    const offsets = rows.map((r) => r.arrival - (elapsed += r.ms))
    const origin = Math.min(...offsets),
      jitter = Math.max(...offsets) - origin
    need(Number.isFinite(jitter) && jitter <= 100, 'sample arrival jitter over 100 ms')
    let begin = origin
    const samples = rows.map(({ ms, cpu, gpu }) => {
      const r = { begin, end: begin + ms, cpu, gpu }
      begin = r.end
      return r
    })
    return { samples, jitter }
  }
  return { line, finish }
}
function integrate({ samples, jitter }, { start, end, operations, mode }) {
  need(Number.isSafeInteger(operations) && operations > 0, 'no verified work')
  need(
    Number.isFinite(start) && Number.isFinite(end) && end - start >= 1200,
    'too little verified work'
  )
  need(
    start >= samples[0].end && end <= samples.at(-1).begin,
    'trial extends outside interior samples'
  )
  let coverage = 0,
    cpuJ = 0,
    gpuJ = 0
  const rows = []
  for (const sample of samples) {
    const overlap = Math.max(0, Math.min(end, sample.end) - Math.max(start, sample.begin))
    if (!overlap) continue
    coverage += overlap
    cpuJ += (sample.cpu * overlap) / 1e6
    gpuJ += (sample.gpu * overlap) / 1e6
    rows.push({ ms: overlap, cpuMw: sample.cpu, gpuMw: sample.gpu })
  }
  need(Math.abs(coverage - (end - start)) < 0.1 && rows.length >= 6, 'insufficient power coverage')
  need(
    cpuJ > 0 && Number.isFinite(cpuJ) && Number.isFinite(gpuJ) && (mode !== 'metal' || gpuJ > 0),
    'zero or unsupported power channel'
  )
  return {
    mode,
    operations,
    ms: coverage,
    cpuJ,
    gpuJ,
    joulesPerResult: (cpuJ + gpuJ) / operations,
    arrivalJitterMs: jitter,
    rows,
  }
}
function sample(launch) {
  // Fixed absolute paths. Only Apple's executable receives privileges.
  // Never run the app, compiler, shell, Node or benchmark as root.
  return new Promise((resolve, reject) => {
    const p = spawn('/usr/bin/sudo', args, {
      stdio: ['inherit', 'pipe', 'inherit'],
      env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL: 'C' },
    })
    let run,
      done = false
    const r = reader(),
      input = createInterface({ input: p.stdout, crlfDelay: Infinity })
    function stop(e) {
      if (done) return
      done = true
      clearTimeout(limit)
      input.close()
      p.kill('SIGTERM')
      reject(e)
    }
    let limit = setTimeout(() => stop(Error('Power sampler timed out')), 60000)
    p.on('error', stop)
    input.on('error', stop)
    input.on('line', (line) => {
      if (done) return
      try {
        if (r.line(line, tick()) === 2) {
          clearTimeout(limit)
          limit = setTimeout(() => stop(Error('Power sampler interrupted')), 8000)
          run = launch()
          run.catch(stop)
        }
      } catch (e) {
        stop(e)
      }
    })
    p.on('close', async (code) => {
      if (done) return
      try {
        need(code === 0 && run, 'Apple sampler unavailable, denied or interrupted')
        const data = r.finish()
        const metrics = integrate(data, await run)
        clearTimeout(limit)
        done = true
        resolve(metrics)
      } catch (e) {
        stop(e)
      }
    })
  })
}
function compare(trials, baseline, candidate) {
  const values = (mode) => trials.filter((r) => r.mode === mode).map((r) => r.joulesPerResult)
  const a = values(baseline),
    b = values(candidate)
  need(
    a.length === 2 && b.length === 2 && [...a, ...b].every((v) => Number.isFinite(v) && v > 0),
    'incomplete pair'
  )
  const avg = (xs) => (xs[0] + xs[1]) / 2
  const savingsPct = a.map((x, i) => 100 * (1 - b[i] / x))
  return {
    baseline,
    candidate,
    baselineJ: avg(a),
    candidateJ: avg(b),
    savingsPct: 100 * (1 - avg(b) / avg(a)),
    pairsPct: savingsPct,
    direction: savingsPct.every((v) => v > 0)
      ? 'lower in both'
      : savingsPct.every((v) => v < 0)
        ? 'higher in both'
        : 'mixed',
  }
}
module.exports = { tick, reader, integrate, sample, compare, args }
