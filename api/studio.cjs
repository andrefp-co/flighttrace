'use strict'
const http = require('node:http'),
  fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path')
const { execFile } = require('node:child_process')
const N = require('../native'),
  H = require('../hardware'),
  A = require('../assembly')
const { resolvePublic } = require('../tools/public-assets.cjs')
const { token, matches, privateFile, listen, failure } = require('./local.cjs')
const exists = require('node:fs').existsSync
const debian = exists('/usr/lib/freecad/lib/FreeCAD.so')
const python =
  process.env.PYTHON ||
  (debian ? '/usr/bin/python3' : process.platform === 'win32' ? 'python' : 'python3')
const bins = {
  'kicad-cli': process.env.KICAD_CLI || 'kicad-cli',
  ngspice: process.env.NGSPICE || 'ngspice',
}
// Never inherit cloud credentials, npm tokens or arbitrary loader settings.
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
]
const env = Object.fromEntries(
  allowed.filter((k) => process.env[k]).map((k) => [k, process.env[k]])
)
if (process.env.PYTHONPATH) env.PYTHONPATH = process.env.PYTHONPATH
if (debian)
  env.PYTHONPATH = [env.PYTHONPATH, '/usr/lib/freecad/lib'].filter(Boolean).join(path.delimiter)
function run(cwd, bin, args, input = '') {
  return new Promise((resolve, reject) => {
    const child = execFile(
      bins[bin] || bin,
      args,
      {
        cwd,
        env: {
          ...env,
          HOME: cwd,
          USERPROFILE: cwd,
          APPDATA: cwd,
          LOCALAPPDATA: cwd,
          TMPDIR: cwd,
          TEMP: cwd,
          TMP: cwd,
          PYTHONNOUSERSITE: '1',
          PYTHONDONTWRITEBYTECODE: '1',
        },
        timeout: 30000,
        maxBuffer: 6 * 1024 * 1024,
        windowsHide: true,
        killSignal: 'SIGKILL',
      },
      (error, out) => {
        if (error) {
          const unavailable = error.code === 'ENOENT'
          const e = Error(
            unavailable
              ? 'Native engine unavailable. Check the installation.'
              : 'Native engine could not complete the job.'
          )
          e.engineStatus = unavailable ? 'missing_engine' : 'engine_failed'
          reject(e)
        } else resolve(out)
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
  FCStd: 'application/octet-stream',
  xml: 'application/xml',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  csv: 'text/csv',
  ico: 'image/x-icon',
  wasm: 'application/wasm',
  webmanifest: 'application/manifest+json',
  pdf: 'application/pdf',
  zip: 'application/zip',
  md: 'text/plain',
  txt: 'text/plain',
}
const approvedSites = new Set(['https://andrefp-co.github.io', 'https://swort.org'])
const idleMs = 15 * 60 * 1000,
  maxMs = 8 * 60 * 60 * 1000
function create({ onPairingKey = () => {}, now = Date.now } = {}) {
  let active = 0
  const sessions = new Map()
  // Exchange a private, single-use code for an origin-bound, tab-only capability.
  let code
  function rotate() {
    code = token()
    onPairingKey(code)
  }
  rotate()
  function authorize(id, origin) {
    const time = now()
    for (const [key, entry] of sessions)
      if (entry.expiry <= time || entry.last + idleMs <= time) sessions.delete(key)
    const session = sessions.get(id)
    if (!session || session.origin !== origin) return false
    session.last = time
    return true
  }
  const server = http.createServer(
    { maxHeaderSize: 16384, headersTimeout: 10000, requestTimeout: 30000, keepAliveTimeout: 5000 },
    async (req, res) => {
      const send = (value) => {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        res.end(JSON.stringify(value))
      }
      const refuse = () => failure(res, 403, 'unauthorized', 'Pair this tab with the local Studio.')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader(
        'Content-Security-Policy',
        "frame-ancestors 'none'; base-uri 'none'; object-src 'none'"
      )
      res.setHeader('Referrer-Policy', 'no-referrer')
      const host = '127.0.0.1:' + req.socket.localPort
      if (req.headers.host !== host) return refuse()
      const origin = req.headers.origin
      const local = origin === 'http://' + host
      const remote = approvedSites.has(origin)
      const route = req.url.split('?')[0]
      const name = route.match(/^\/engine\/(solid|board|spice|hello|disconnect)$/)?.[1]
      if (remote && name) {
        res.setHeader('Vary', 'Origin')
        res.setHeader('Access-Control-Allow-Origin', origin)
        res.setHeader('Access-Control-Allow-Private-Network', 'true')
        res.setHeader('Access-Control-Allow-Methods', 'POST')
        res.setHeader('Access-Control-Allow-Headers', 'content-type,x-flighttrace')
        if (req.method === 'OPTIONS') return res.writeHead(204).end()
      }
      try {
        if (req.method === 'GET' && (!origin || local)) {
          const file = route === '/' ? '/index.html' : route
          const ext = file.split('.').at(-1)
          const asset = resolvePublic(file.slice(1))
          if (!asset || !Object.hasOwn(types, ext))
            return failure(res, 404, 'not_found', 'Missing asset.')
          const bytes = await fs.readFile(asset)
          res.writeHead(200, {
            'Content-Type': types[ext],
            'Cache-Control': 'no-cache',
            'Cross-Origin-Resource-Policy': 'same-origin',
          })
          return res.end(
            file === '/index.html'
              ? bytes.toString().replace('<head>', '<head><meta name="local-engine" content="1">')
              : bytes
          )
        }
        if (
          !name ||
          req.method !== 'POST' ||
          (!local && !remote) ||
          req.headers['content-type'] !== 'application/json'
        )
          return refuse()
        const id = req.headers['x-flighttrace']
        if (name === 'hello' ? !matches(id, code) : !authorize(id, origin)) return refuse()
        if (active >= 4 && name !== 'disconnect')
          return failure(res, 429, 'busy', 'Engines busy. Retry shortly.')
        const limit = name === 'hello' || name === 'disconnect' ? 256 : 150000
        const tooLarge = () => failure(res, 413, 'body_limit', 'Job exceeds the input limit.')
        if (Number(req.headers['content-length']) > limit) return tooLarge()
        const chunks = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > limit) return tooLarge()
          chunks.push(chunk)
        }
        const data = JSON.parse(Buffer.concat(chunks).toString())
        if (name === 'hello') {
          // Recheck after streaming. Parallel requests must not reuse a single invitation.
          if (!matches(id, code)) return refuse()
          rotate()
          if (sessions.size >= 4) sessions.delete(sessions.keys().next().value)
          const session = token()
          sessions.set(session, { origin, last: now(), expiry: now() + maxMs })
          return send({ connected: true, session })
        }
        if (!authorize(id, origin)) return refuse()
        if (name === 'disconnect') {
          sessions.delete(id)
          rotate()
          return send({ connected: false })
        }
        if (active >= 4) return failure(res, 429, 'busy', 'Engines busy. Retry shortly.')
        active++
        try {
          const result = await solve(name, data)
          if (!authorize(id, origin)) return refuse()
          return send(result)
        } finally {
          active--
        }
      } catch (e) {
        if (e.engineStatus === 'missing_engine')
          return failure(
            res,
            503,
            'missing_engine',
            'Native engine unavailable. Check its installation.'
          )
        if (e.engineStatus === 'engine_failed')
          return failure(res, 422, 'engine_failed', 'Native engine could not complete this job.')
        failure(res, 422, 'invalid_job', 'Check the geometry or circuit inputs.')
      }
    }
  )
  server.maxConnections = 24
  server.setTimeout(30000)
  server.once('close', () => {
    sessions.clear()
    code = token()
  })
  return server
}
if (require.main === module) {
  const invite = privateFile('pairing-code.txt')
  const server = create({ onPairingKey: (value) => invite.write(value + '\n') })
  listen(
    server,
    Number(process.env.PORT || 8790),
    (port) =>
      'FlightTrace Studio http://127.0.0.1:' +
      port +
      '/#cad\nPrivate one-time pairing file: ' +
      invite.file +
      '\nOpen Engines and paste its current contents. Reopen the file to pair again.'
  )
}
module.exports = { create, solve }
