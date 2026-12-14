// Optional local cross-check. Only generated decks using validated tokens reach ngspice.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  cp = require('node:child_process')
const Circuit = require('../circuit')
// Tighter simulator tolerances for nonlinear decks, so the reference is not the limiting error.
const tight = 'reltol=1e-6 abstol=1e-14 vntol=1e-9'
// Run one deck. The control block writes a text table that is returned as rows of numbers.
function simulate(deck, control) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-spice-'))
  try {
    fs.writeFileSync(
      path.join(dir, 'circuit.cir'),
      deck.replace(/\.end\s*$/, '.control\n' + control + '\nquit\n.endc\n.end\n')
    )
    cp.execFileSync('ngspice', ['-n', '-b', 'circuit.cir'], {
      cwd: dir,
      timeout: 15000,
      maxBuffer: 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    return fs
      .readFileSync(path.join(dir, 'table.txt'), 'utf8')
      .trim()
      .split(/\n/)
      .map((line) => line.trim().split(/\s+/).map(Number))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
// Transient voltage at one node against the sampled model. Options is an optional validated
// list of simulator tolerances for nonlinear decks. Linear decks keep the simulator defaults.
function compare(config, probe = 'out', options = '') {
  const { nodes, rows } = Circuit.run(config)
  if (!nodes.includes(probe)) throw Error('Choose a simulated node')
  if (!/^(?:[a-z0-9]+=[-+.e0-9]+(?: |$))*$/.test(options)) throw Error('Check simulator options')
  const deck = Circuit.spice(config).replace(
    /\.tran /,
    (options ? '.options ' + options + '\n' : '') + '.tran '
  )
  const ref = simulate(
    deck,
    (options ? 'set numdgt=15\n' : '') + 'run\nwrdata table.txt v(' + probe + ')'
  )
  let j = 1,
    n = 0,
    sum = 0,
    peak = 0
  for (const r of rows) {
    while (j < ref.length - 1 && ref[j][0] < r.t) j++
    const [t0, v0] = ref[j - 1],
      [t1, v1] = ref[j]
    if (t0 > r.t || t1 < r.t - 1e-10 || t1 <= t0) continue
    const delta = r['v_' + probe] - (v0 + ((v1 - v0) * (r.t - t0)) / (t1 - t0))
    n++
    sum += delta ** 2
    peak = Math.max(peak, Math.abs(delta))
  }
  if (n !== rows.length || !Number.isFinite(sum)) throw Error('Incomplete ngspice comparison')
  return { probe, n, rmseV: Math.sqrt(sum / n), maxV: peak }
}
// DC operating points of one diode while a fixed voltage source takes each listed value.
function sweep(config, source, diode, volts) {
  const { parts, nodes } = Circuit.parse(config.net),
    d = parts.find((p) => p.name === diode && p.type === 'D'),
    v = parts.find((p) => p.name === source && p.type === 'V' && p.mode === 'fixed')
  if (!d || !v || !volts.length || !volts.every(Number.isFinite))
    throw Error('Choose a fixed voltage source, a diode and finite sweep values')
  const lines = config.net.split('\n'),
    junction =
      d.a < 0
        ? '0-v(' + nodes[d.b] + ')'
        : 'v(' + nodes[d.a] + (d.b < 0 ? ')' : ',' + nodes[d.b] + ')')
  return volts.map((value) => {
    const edited = [...lines],
      tokens = lines[v.line].split('//')[0].trim().split(/\s+/)
    tokens[3] = String(value)
    edited[v.line] = tokens.join(' ')
    const cfg = { ...config, net: edited.join('\n') },
      row = Circuit.run(cfg, true).rows[0],
      mine = {
        v: (row['v_' + nodes[d.a]] ?? 0) - (row['v_' + nodes[d.b]] ?? 0),
        i: row['i_' + diode],
      }
    const deck = Circuit.spice(cfg).replace(/\.tran .*\n/, '.options ' + tight + '\n')
    const ref = simulate(
      deck,
      'set numdgt=15\nop\nwrdata table.txt ' + junction + ' @' + diode.toLowerCase() + '[id]'
    )[0]
    return {
      source: value,
      vd: mine.v,
      id: mine.i,
      ngspiceVd: ref[1],
      ngspiceId: ref[3],
      errorV: mine.v - ref[1],
      errorA: mine.i - ref[3],
      errorRel: Math.abs(ref[3]) < 1e-18 ? 0 : (mine.i - ref[3]) / ref[3],
    }
  })
}
// Cases reported in docs/BENCHMARKS.md under the nonlinear diode cross-check.
const bench = { code: 'command = 1', mass: 1, friction: 0, spring: 0 }
const diodeCases = {
  sweep: { ...bench, net: 'V1 in 0 1\nR1 in a 1k\nD1 a 0 IS=1e-14 N=1', duration: 0.01, steps: 10 },
  rectifier: {
    ...bench,
    net: 'V1 in 0 SIN 5 100\nD1 in out IS=1e-14 N=1\nR1 out 0 1k\nC1 out 0 10u',
    duration: 0.05,
    steps: 1000,
  },
  bridge: {
    ...bench,
    net: 'V1 p n SIN 10 50\nD1 p out\nD2 n out\nD3 0 p\nD4 0 n\nR1 out 0 1k\nC1 out 0 1000u',
    duration: 0.06,
    steps: 1200,
  },
}
const sweepVolts = [-5, -1, 0, 0.3, 0.5, 0.7, 1, 2, 5, 12]
if (require.main === module) {
  const file = process.argv[2]
  if (file)
    console.log(JSON.stringify(compare(JSON.parse(fs.readFileSync(file, 'utf8')), process.argv[3])))
  else {
    console.log(
      cp.execFileSync('ngspice', ['--version'], { encoding: 'utf8' }).match(/ngspice-\S+/)[0]
    )
    for (const key of ['divider', 'rc', 'ringing', 'filter'])
      console.log(key, compare(Circuit.presets[key]))
    console.log('rectifier preset', compare(Circuit.presets.rectifier, 'out', tight))
    for (const row of sweep(diodeCases.sweep, 'V1', 'D1', sweepVolts)) console.log('diode dc', row)
    for (const key of ['rectifier', 'bridge'])
      for (const mult of [1, 2, 4]) {
        const cfg = { ...diodeCases[key], steps: diodeCases[key].steps * mult }
        console.log(key, cfg.steps, compare(cfg, 'out', tight))
      }
  }
}
module.exports = Object.assign(compare, { compare, sweep, diodeCases, sweepVolts, tight })
