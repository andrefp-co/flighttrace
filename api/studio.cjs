'use strict'
const http = require('node:http'),
  fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path')
const { execFile } = require('node:child_process')
const N = require('../native'),
  H = require('../hardware'),
  A = require('../assembly')
const root = path.dirname(__dirname)
const exists = require('node:fs').existsSync
const debian = exists('/usr/lib/freecad/lib/FreeCAD.so')
const python =
  process.env.PYTHON ||
  (debian ? '/usr/bin/python3' : process.platform === 'win32' ? 'python' : 'python3')
const bins = {
  'kicad-cli': process.env.KICAD_CLI || 'kicad-cli',
  ngspice: process.env.NGSPICE || 'ngspice',
}
const env = { ...process.env }
if (debian)
  env.PYTHONPATH = [env.PYTHONPATH, '/usr/lib/freecad/lib'].filter(Boolean).join(path.delimiter)
function run(cwd, bin, args, input = '') {
  return new Promise((resolve, reject) => {
    const child = execFile(
      bins[bin] || bin,
      args,
      {
        cwd,
        env,
        timeout: 30000,
        maxBuffer: 6 * 1024 * 1024,
        windowsHide: true,
        killSignal: 'SIGKILL',
      },
      (e, out, err) => {
        if (e)
          reject(
            Error(
              bin +
                ' failed. ' +
                (e.code === 'ENOENT'
                  ? 'Install it and check PATH.'
                  : (err || out || e.message).trim().slice(-220))
            )
          )
        else resolve(out)
      }
    )
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}
async function solid(q, cwd) {
  const { plane, offset, depth, edge = 'sharp', radius = 1 } = q
  if (
    !['sharp', 'fillet', 'chamfer'].includes(edge) ||
    !Number.isFinite(radius) ||
    radius <= 0 ||
    radius > 500
  )
    throw Error('Use a corner size above 0 and up to 500 mm')
  const rings = N.geometry(q)
  const out = await run(
    cwd,
    python,
    [path.join(__dirname, 'solid.py')],
    JSON.stringify({ plane, offset, depth, edge, radius, rings })
  )
  const result = JSON.parse(out.trim().split('\n').at(-1))
  if (result.error) throw Error(result.error)
  A.check([{ ...A.make(7), shape: result.shape }])
  return result
}
async function spice(job, cwd) {
  const { deck, devices } = H.compile(job)
  const nodes = [...new Set(devices.flatMap((d) => [d.a, d.b]))].filter((n) => n !== '0')
  const columns = nodes.map((n) => 'v(' + n + ')').join(' ')
  const src = deck.replace(
    /\.end\s*$/,
    '.control\nset wr_singlescale\nrun\nwrdata signals.dat ' + columns + '\nquit\n.endc\n.end\n'
  )
  await fs.writeFile(path.join(cwd, 'input.cir'), src)
  await run(cwd, 'ngspice', ['-n', '-b', 'input.cir'])
  const rows = (await fs.readFile(path.join(cwd, 'signals.dat'), 'utf8'))
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/).map(Number))
  if (
    rows.length < 2 ||
    rows.some((r) => r.length !== nodes.length + 1 || !r.every(Number.isFinite)) ||
    rows.at(-1)[0] < (job.on + job.off) * 0.00099999
  )
    throw Error('Incomplete transient analysis')
  return { nodes, rows }
}
async function board(job, cwd) {
  const files = N.project(job)
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(cwd, name)
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(file, text)
  }
  const cli = (...args) => run(cwd, 'kicad-cli', args)
  const read = (file) => fs.readFile(path.join(cwd, file), 'utf8')
  await Promise.all([
    cli('sch', 'erc', '--format', 'json', '-o', 'erc.json', 'board.kicad_sch'),
    cli(
      'pcb',
      'drc',
      '--schematic-parity',
      '--format',
      'json',
      '-o',
      'drc.json',
      'board.kicad_pcb'
    ),
  ])
  await Promise.all([
    cli(
      'pcb',
      'export',
      'svg',
      '--layers',
      'F.Cu,B.Cu,F.Silkscreen,Edge.Cuts',
      '--page-size-mode',
      '2',
      '--exclude-drawing-sheet',
      '--mode-single',
      '-o',
      'view.svg',
      'board.kicad_pcb'
    ),
    cli('sch', 'export', 'svg', '--exclude-drawing-sheet', '-o', './', 'board.kicad_sch'),
  ])
  const e = JSON.parse(await read('erc.json')),
    d = JSON.parse(await read('drc.json'))
  const issues = (arr) => arr.map((x) => x.severity + ' · ' + x.description)
  const count = H.compile(job).devices.length
  const schematic = (await read('board.svg')).replace(
    /width="[^"]+" height="[^"]+" viewBox="[^"]+"/,
    'viewBox="9 19 ' + Math.min(count, 3) * 88 + ' ' + Math.ceil(count / 3) * 35.56 + '"'
  )
  return {
    version: d.kicad_version,
    erc: issues(e.sheets.flatMap((s) => s.violations)),
    drc: issues([...d.violations, ...d.unconnected_items, ...d.schematic_parity]),
    schematic,
    pcb: await read('view.svg'),
  }
}
const jobs = { solid, spice, board }
async function solve(name, data) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'flighttrace-'))
  try {
    return await jobs[name](data, cwd)
  } finally {
    await fs.rm(cwd, { recursive: true, force: true })
  }
}
const types = {
  html: 'text/html',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  json: 'application/json',
  gz: 'application/octet-stream',
  xml: 'application/xml',
  woff2: 'font/woff2',
  csv: 'text/csv',
  ico: 'image/x-icon',
  wasm: 'application/wasm',
}
const pairing = require('node:crypto').randomBytes(16).toString('hex')
function create() {
  let active = 0
  return http.createServer(async (req, res) => {
    const send = (code, value) => {
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(value))
    }
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
    const host = '127.0.0.1:' + req.socket.localPort
    if (req.headers.host !== host) return send(403, { error: 'Loopback only' })
    const paired = req.headers.origin === 'https://andrefp-co.github.io'
    if (paired) {
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin)
      res.setHeader('Access-Control-Allow-Private-Network', 'true')
      res.setHeader('Access-Control-Allow-Methods', 'POST')
      res.setHeader('Access-Control-Allow-Headers', 'content-type,x-flighttrace')
      if (req.method === 'OPTIONS') return res.writeHead(204).end()
    }
    const route = req.url.split('?')[0]
    try {
      if (req.method === 'GET' && !paired) {
        const file = route === '/' ? '/index.html' : route
        const ext = file.split('.').at(-1)
        if (!/^\/(?:[\w-]+\/)*[\w.-]+$/.test(file) || !Object.hasOwn(types, ext))
          return send(404, { error: 'Missing asset' })
        const bytes = await fs.readFile(path.join(root, file))
        res.writeHead(200, { 'Content-Type': types[ext], 'Cache-Control': 'no-cache' })
        return res.end(
          file === '/index.html'
            ? bytes.toString().replace('<head>', '<head><meta name="local-engine" content="1">')
            : bytes
        )
      }
      const name = route.match(/^\/engine\/(solid|board|spice|hello)$/)?.[1]
      const trusted = paired
        ? req.headers['x-flighttrace'] === pairing
        : req.headers.origin === 'http://' + host && req.headers['x-flighttrace'] === 'studio'
      if (
        !name ||
        req.method !== 'POST' ||
        req.headers['content-type'] !== 'application/json' ||
        !trusted
      )
        return send(403, { error: 'Open the local studio' })
      if (name === 'hello') return send(200, { connected: true })
      if (active >= 4) return send(429, { error: 'Engines busy. Retry shortly.' })
      const chunks = []
      let size = 0
      for await (const chunk of req) {
        size += chunk.length
        if (size > 150000) return send(413, { error: 'Job exceeds 150 KB' })
        chunks.push(chunk)
      }
      const data = JSON.parse(Buffer.concat(chunks).toString())
      if (active >= 4) return send(429, { error: 'Engines busy. Retry shortly.' })
      active++
      try {
        send(200, await solve(name, data))
      } finally {
        active--
      }
    } catch (e) {
      send(e.code === 'ENOENT' ? 404 : 422, { error: e.message })
    }
  })
}
if (require.main === module)
  create().listen(Number(process.env.PORT || 8790), '127.0.0.1', function () {
    console.log(
      'FlightTrace Studio http://127.0.0.1:' +
        this.address().port +
        '/#cad\nOptional pairing key for the published app on port 8790: ' +
        pairing
    )
  })
module.exports = { create, solve }
