'use strict'
// P82 only. Call through Studio's authenticated local route.
// No caller-selected script, shell, file, library, load, material or mesh budget.
const path = require('node:path')
const { execFile } = require('node:child_process')
const M = require('../r14-mesh')
const F = require('../fem90')
const thermal = require('./thermal89.cjs').create()
const file = path.resolve(__dirname, '../tools/mesh91.py')
const hold = (reason) => ({
  status: 'hold',
  id: 'P82',
  source: M.sourceHash,
  reason,
  designRelease: 'hold',
  stressStatus: 'hold',
})
const requireThat = (ok, message) => {
  if (!ok) throw Error(message)
}
const allowed = [
  'PATH',
  'Path',
  'SystemRoot',
  'SYSTEMROOT',
  'WINDIR',
  'COMSPEC',
  'PATHEXT',
  'LANG',
  'LC_ALL',
  'PYTHONPATH',
]
const env = Object.fromEntries(
  allowed.filter((k) => process.env[k]).map((k) => [k, process.env[k]]),
)
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
let active = false,
  last
function solve(checked, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const p = execFile(
      python,
      ['-B', file],
      {
        cwd: path.dirname(file),
        env: { ...env, PYTHONNOUSERSITE: '1' },
        windowsHide: true,
        shell: false,
        timeout: 30000,
        maxBuffer: 131072,
        killSignal: 'SIGKILL',
      },
      (error, stdout) => {
        signal.removeEventListener('abort', stop)
        if (error || signal.aborted) return reject(Error('Solver unavailable'))
        try {
          resolve(JSON.parse(stdout))
        } catch {
          reject(Error('Malformed response'))
        }
      },
    )
    const stop = () => p.kill('SIGKILL')
    signal.addEventListener('abort', stop, { once: true })
    p.stdin.on('error', () => {})
    p.stdin.end(JSON.stringify(checked))
  })
}
function certify(r, field) {
  const good = (x) => Number.isFinite(x) && x >= 0
  requireThat(
    r.status === 'pass' &&
      r.designRelease === 'hold' &&
      r.stressStatus === 'hold' &&
      r.id === 'P82' &&
      r.loadN === 1 &&
      r.volumeMm3 === field.volumeMm3 &&
      r.baselineMm === field.maxDisplacementMm,
    'Unexpected P82 response',
  )
  const keys = ['maxDisplacementMm', 'midBottomMm', 'gaugeStressMPa']
  const plan = [
    [16, 2, 1],
    [24, 4, 2],
    [32, 4, 2],
    [48, 6, 3],
    [64, 8, 3],
  ]
  requireThat(Array.isArray(r.levels) && [4, 5].includes(r.levels.length), 'Incomplete refinement')
  for (const [i, a] of r.levels.entries()) {
    requireThat(
      [a.span, a.width, a.layers].every((x, j) => x === plan[i][j]),
      'Wrong mesh level',
    )
    requireThat(
      ['cells', 'dofs', 'nodes'].every((k) => Number.isSafeInteger(a[k]) && a[k] > 0) &&
        a.dofs <= 40000 &&
        a.volumeMm3 === r.volumeMm3,
      'Invalid mesh',
    )
    requireThat(
      [a.residualN, a.independentResidualN].every((x) => good(x) && x < 1e-8) &&
        good(a.relativeWorkGap) &&
        a.relativeWorkGap < 1e-7 &&
        Math.abs(a.supportReactionN - 1) < 1e-7,
      'Equilibrium failure',
    )
    requireThat(
      [...keys, 'maxStressMPa'].every((k) => good(a[k]) && a[k] > 0),
      'Invalid output',
    )
    if (i >= r.levels.length - 2) {
      const prev = r.levels[i - 1]
      for (const k of keys) {
        const delta = 100 * Math.abs(a[k] / prev[k] - 1)
        requireThat(
          delta <= (k === 'gaugeStressMPa' ? 1 : 0.5) && Math.abs(delta - a.changesPct[k]) < 1e-9,
          'Refinement threshold failed',
        )
      }
    }
  }
  const end = r.levels.at(-1)
  requireThat(
    [...keys, 'maxStressMPa'].every((k) => r[k] === end[k]) &&
      r.changePct === end.changesPct.maxDisplacementMm,
    'Inconsistent summary',
  )
}
async function review(raw, { signal } = {}) {
  if (active) return hold('Another P82 refinement is running.')
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 524288)
    return hold('Use the local XR recipe.')
  active = true
  let timer,
    hot = false
  const ctrl = new AbortController()
  const stop = () => ctrl.abort()
  signal?.addEventListener('abort', stop, { once: true })
  const check = async () => {
    const t = await thermal.read()
    if (['fair', 'serious', 'critical'].includes(t.level)) {
      hot = true
      stop()
    }
    ctrl.signal.throwIfAborted()
  }
  try {
    signal?.throwIfAborted()
    await check()
    const parts = await require('./stock91.cjs').build(raw)
    const list = parts.filter((p) => p.id === 'P82')
    if (list.length !== 1 || list[0].edit?.omit) return hold('Restore P82 before checking the bar.')
    const v = list[0].pos
    if (!(v instanceof Float32Array) || v.length !== 5364)
      return hold('P82 surface is unsupported.')
    // The prescribed standalone fixture depends only on these coordinates.
    // Buffer.from(Uint8Array) makes a private copy, including signed zeros.
    const bytes = Buffer.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
    await check()
    if (last?.bytes.equals(bytes)) return { ...structuredClone(last.result), method: 'reuse' }
    const field = F.create().review(parts, { id: 'P82', loadN: 1, bands: 8 })
    if (field.status !== 'pass') return hold('The source bar failed the discrete baseline check.')
    await check()
    timer = setInterval(() => check().catch(stop), 1000)
    const r = await solve(field, ctrl.signal)
    await check()
    if (r.status !== 'pass')
      return hold('Unsupported P82 profile or refinement target missed. No result accepted.')
    certify(r, field)
    const result = { ...r, source: M.sourceHash, method: 'solve' }
    last = { bytes, result: structuredClone(result) }
    return result
  } catch {
    return hold(
      hot
        ? 'Cooling hold. Retry at nominal pressure.'
        : ctrl.signal.aborted || signal?.aborted
          ? 'Cancelled.'
          : 'P82 check held. Use a valid local XR design with Python 3, NumPy and SciPy.',
    )
  } finally {
    if (timer) clearInterval(timer)
    signal?.removeEventListener('abort', stop)
    active = false
  }
}
module.exports = { review, certify }
