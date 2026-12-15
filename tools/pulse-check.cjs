// Compare the hardware editor's own exported deck to the displayed trace.
// Run with ngspice on PATH. Inputs are fixed examples, not arbitrary decks.
const H = require('../hardware'),
  E = require('../ecad'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  cp = require('node:child_process')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ft-board-'))
try {
  for (const [name, net] of Object.entries({
    RC: H.initial.net,
    ...Object.fromEntries(
      Object.entries(E.library.lines).map(([name, line]) => [
        name,
        'V1 in 0 5\nR1 in out 1k\nD1 out 0 ' + line,
      ])
    ),
  })) {
    const { rows, deck } = H.compile({ ...H.initial, net })
    fs.writeFileSync(
      path.join(dir, 'pulse.cir'),
      deck.replace(
        /\.end\s*$/,
        '.options reltol=1e-6 abstol=1e-14 vntol=1e-9\n.control\nset numdgt=15\nrun\nwrdata out.txt v(out)\nquit\n.endc\n.end\n'
      )
    )
    cp.execFileSync('ngspice', ['-n', '-b', 'pulse.cir'], {
      cwd: dir,
      stdio: 'pipe',
      timeout: 15000,
    })
    const trace = fs
      .readFileSync(path.join(dir, 'out.txt'), 'utf8')
      .trim()
      .split('\n')
      .map((line) => line.trim().split(/\s+/).map(Number))
    let sum = 0,
      peak = 0,
      i = 1
    for (const row of rows) {
      while (i < trace.length - 1 && trace[i][0] < row.t) i++
      const [a, x] = trace[i - 1],
        [b, y] = trace[i]
      if (row.t < a || row.t > b + 1e-10 || a >= b) throw Error('Invalid time overlap')
      const error = row.v_out - (x + ((y - x) * (row.t - a)) / (b - a))
      sum += error * error
      peak = Math.max(peak, Math.abs(error))
    }
    console.log({ name, samples: rows.length, rmsV: Math.sqrt(sum / rows.length), peakV: peak })
    if (!(peak < (name === 'RC' ? 0.02 : 0.001))) process.exitCode = 1
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
