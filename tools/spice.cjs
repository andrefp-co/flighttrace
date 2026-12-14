// Optional local cross-check. Only generated decks using validated tokens reach ngspice.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  cp = require('node:child_process')
const Circuit = require('../circuit')
function compare(config, probe = 'out') {
  const { nodes, rows } = Circuit.run(config)
  if (!nodes.includes(probe)) throw Error('Choose a simulated node')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-spice-'))
  try {
    const deck = Circuit.spice(config).replace(
      /\.end\s*$/,
      '.control\nrun\nwrdata volts.txt v(' + probe + ')\nquit\n.endc\n.end\n'
    )
    fs.writeFileSync(path.join(dir, 'circuit.cir'), deck)
    cp.execFileSync('ngspice', ['-n', '-b', 'circuit.cir'], {
      cwd: dir,
      timeout: 15000,
      maxBuffer: 1024 * 1024,
    })
    const ref = fs
      .readFileSync(path.join(dir, 'volts.txt'), 'utf8')
      .trim()
      .split(/\n/)
      .map((line) => line.trim().split(/\s+/).map(Number))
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
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
if (require.main === module) {
  const file = process.argv[2]
  if (file)
    console.log(JSON.stringify(compare(JSON.parse(fs.readFileSync(file, 'utf8')), process.argv[3])))
  else
    for (const key of ['divider', 'rc', 'ringing', 'filter', 'rectifier'])
      console.log(key, compare(Circuit.presets[key]))
}
module.exports = compare
