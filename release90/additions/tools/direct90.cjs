'use strict'

// Two consenting workstations, one receipt. No discovery, forwarding, cloud
// service, background listener, external trust store or remote file names.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const net = require('node:net')
const tls = require('node:tls')
const https = require('node:https')
const { execFileSync } = require('node:child_process')
const { randomBytes, timingSafeEqual, X509Certificate } = require('node:crypto')

const identity = 'peer.flighttrace.invalid'
const protocol = 'FT90-TLS/1'
const lifetime = 120000
const maxSize = 65536
const route = '/xr/receipt'
const requireThat = (ok, why) => {
  if (!ok) throw new Error(why)
}

function address(host) {
  requireThat(net.isIPv4(host), 'Use a literal private IPv4 address')
  const [a, b] = host.split('.').map(Number)
  requireThat(
    host === '127.0.0.1' ||
      a === 10 ||
      (a === 172 && b >= 16 && b < 32) ||
      (a === 192 && b === 168),
    'Only loopback or private IPv4 is accepted'
  )
  return host
}
function strictText(bytes) {
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
}
function localFile(file, limit) {
  // Never follow an invitation or receipt symlink.
  requireThat(fs.lstatSync(file).isFile(), 'A regular file is required')
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
  try {
    const info = fs.fstatSync(fd)
    requireThat(info.isFile() && info.size > 0 && info.size <= limit, 'Unexpected file size')
    const buf = Buffer.alloc(limit + 1)
    let n = 0
    while (n < buf.length) {
      const used = fs.readSync(fd, buf, n, buf.length - n, null)
      if (!used) break
      n += used
    }
    requireThat(n === info.size, 'File changed during read')
    return buf.subarray(0, n)
  } finally {
    fs.closeSync(fd)
  }
}
function publish(file, bytes) {
  // link creates a new entry atomically and fails if any file already exists.
  const dir = fs.mkdtempSync(path.join(path.dirname(file), '.flighttrace-'))
  try {
    const stage = path.join(dir, 'pending')
    fs.writeFileSync(stage, bytes, { flag: 'wx', mode: 0o600, flush: true })
    fs.linkSync(stage, file)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
function credentials() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flighttrace-'))
  try {
    fs.chmodSync(dir, 0o700)
    const config = [
      '[req]',
      'prompt=no',
      'distinguished_name=dn',
      'x509_extensions=ext',
      '[dn]',
      'CN=' + identity,
      '[ext]',
      'subjectAltName=DNS:' + identity,
      'basicConstraints=critical,CA:FALSE',
      'extendedKeyUsage=serverAuth',
      'keyUsage=critical,digitalSignature,keyEncipherment',
      '',
    ].join('\n')
    fs.writeFileSync(path.join(dir, 'cfg'), config, { flag: 'wx', mode: 0o600 })
    // Use the system tool, including stock LibreSSL on macOS. All arguments
    // are constants. The temporary private key never enters the invitation.
    const binary =
      process.platform === 'darwin' || fs.existsSync('/usr/bin/openssl')
        ? '/usr/bin/openssl'
        : 'openssl'
    execFileSync(
      binary,
      [
        'req',
        '-new',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-sha256',
        '-config',
        'cfg',
        '-keyout',
        'key.pem',
        '-out',
        'cert.pem',
      ],
      {
        cwd: dir,
        timeout: 12000,
        stdio: 'ignore',
        shell: false,
        env: { PATH: '/usr/bin:/bin', HOME: dir },
      }
    )
    const cert = fs.readFileSync(path.join(dir, 'cert.pem'))
    return {
      cert,
      key: fs.readFileSync(path.join(dir, 'key.pem')),
      info: new X509Certificate(cert),
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
function invitation(raw, expected) {
  const value = JSON.parse(strictText(raw))
  requireThat(value?.protocol === protocol, 'Wrong invitation format')
  const { host, port, expires, certificate, token } = value
  address(host)
  requireThat(
    Number.isInteger(port) && port >= 1024 && port <= 65535 && expected === host + ':' + port,
    'The invitation does not match the intended endpoint'
  )
  requireThat(
    Number.isSafeInteger(expires) &&
      expires > Date.now() &&
      expires <= Date.now() + lifetime + 15000,
    'Invitation expired or clocks differ'
  )
  requireThat(typeof token === 'string' && /^[0-9a-f]{64}$/.test(token), 'Invalid invitation')
  const cert = new X509Certificate(Buffer.from(certificate, 'base64'))
  requireThat(!cert.ca && cert.checkHost(identity) === identity, 'Invalid recipient certificate')
  return { host, port, expires, cert, token }
}
async function verifyReceipt(bytes) {
  requireThat(bytes.length > 0 && bytes.length <= maxSize, 'Receipt too large')
  const raw = strictText(bytes)
  const receipt = JSON.parse(raw)
  requireThat(receipt?.format === 'XR89/1', 'Expected XR89/1')
  const pressure = await require('../api/thermal89.cjs').create().read()
  requireThat(!['serious', 'critical'].includes(pressure.level), 'Workstation cooling hold')
  const source = await require('../r14-mesh').load()
  const checked = await require('../evidence89').create(source).verify(raw)
  requireThat(checked.status === 'match' && checked.proof === receipt.proof, 'Local review failed')
  return {
    status: 'match',
    proof: checked.proof,
    numbers: checked.counts.numbers,
    bytes: bytes.length,
  }
}
async function boundedBody(stream, limit) {
  const n = Number(stream.headers['content-length'])
  requireThat(
    Number.isSafeInteger(n) &&
      n > 0 &&
      n <= limit &&
      !stream.headers['transfer-encoding'] &&
      !stream.headers['content-encoding'] &&
      stream.headers['content-type'] === 'application/json',
    'Invalid payload'
  )
  const output = Buffer.alloc(n)
  let count = 0
  for await (const chunk of stream) {
    requireThat(chunk.length + count <= n, 'Oversized payload')
    count += chunk.copy(output, count)
  }
  requireThat(count === n && stream.complete, 'Incomplete payload')
  return output
}
async function receive({ out, invite, bind = '127.0.0.1' }) {
  address(bind)
  requireThat(
    out?.endsWith('.json') && invite?.endsWith('.fti'),
    'Choose output.json and invite.fti'
  )
  requireThat(!fs.existsSync(out) && !fs.existsSync(invite), 'Choose new, unused filenames')
  const { key, cert, info } = credentials()
  const secret = randomBytes(32).toString('hex')
  const server = https.createServer({
    key,
    cert,
    minVersion: 'TLSv1.3',
    handshakeTimeout: 5000,
    headersTimeout: 8000,
    requestTimeout: 12000,
    keepAliveTimeout: 1000,
    maxHeaderSize: 4096,
  })
  key.fill(0)
  server.maxConnections = 1
  server.maxRequestsPerSocket = 1
  server.setTimeout(12000, (s) => s.destroy())
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen({ host: bind, port: 0, exclusive: true }, resolve)
  })
  const port = server.address().port
  const target = bind + ':' + port
  const expires = Date.now() + lifetime
  const invitationData = JSON.stringify({
    protocol,
    host: bind,
    port,
    expires,
    certificate: info.raw.toString('base64'),
    token: secret,
  })
  try {
    publish(invite, invitationData)
  } catch (e) {
    server.close()
    throw e
  }
  let settle,
    done = false,
    claimed = false
  const finished = new Promise((resolve) => {
    settle = resolve
  })
  const timer = setTimeout(() => end({ status: 'expired' }), lifetime)
  function end(result) {
    if (done) return
    done = true
    clearTimeout(timer)
    server.close()
    server.closeAllConnections()
    settle(result)
  }
  server.on('error', () => end({ status: 'hold' }))
  server.on('request', async (req, res) => {
    if (done || claimed) {
      req.socket.destroy()
      return
    }
    claimed = true
    // Stop accepting new sockets before parsing the first request.
    server.close()
    let result = { status: 'hold' }
    res.once('close', () => end(result))
    try {
      const auth = Buffer.from(req.headers.authorization || '')
      const expected = Buffer.from('Bearer ' + secret)
      requireThat(
        req.method === 'POST' &&
          req.url === route &&
          req.headers.host === target &&
          req.socket.getProtocol() === 'TLSv1.3' &&
          Date.now() < expires &&
          auth.length === expected.length &&
          timingSafeEqual(auth, expected),
        'Pairing failed'
      )
      const body = await boundedBody(req, maxSize)
      const verified = await verifyReceipt(body)
      requireThat(!done && !res.destroyed && Date.now() < expires, 'Transfer expired')
      publish(out, body)
      result = verified
    } catch {
      // No solver errors, paths, identity data, secrets or edits in replies.
    }
    if (done || res.destroyed) return
    const body = JSON.stringify(result)
    res.writeHead(result.status === 'match' ? 200 : 403, {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(body),
      'cache-control': 'no-store',
      connection: 'close',
    })
    res.end(body)
  })
  return {
    target,
    fingerprint: info.fingerprint256,
    expires,
    finished,
    close: () => end({ status: 'cancelled' }),
  }
}
async function send({ file, to, invite, pin }) {
  const peer = invitation(localFile(invite, 4096), to)
  if (pin !== undefined)
    requireThat(
      peer.cert.fingerprint256 === pin,
      'The invitation fingerprint differs from the expected peer'
    )
  const bytes = localFile(file, maxSize)
  const checked = await verifyReceipt(bytes)
  requireThat(Date.now() < peer.expires, 'Expired invitation')
  const answer = await new Promise((resolve, reject) => {
    const options = {
      host: peer.host,
      port: peer.port,
      family: 4,
      method: 'POST',
      path: route,
      agent: false,
      servername: identity,
      ca: peer.cert.toString(),
      rejectUnauthorized: true,
      minVersion: 'TLSv1.3',
      maxHeaderSize: 4096,
      checkServerIdentity: (name, presented) => {
        const err = tls.checkServerIdentity(name, presented)
        return err || (presented.raw.equals(peer.cert.raw) ? undefined : Error('Recipient differs'))
      },
      headers: {
        host: to,
        'content-type': 'application/json',
        'content-length': bytes.length,
        authorization: 'Bearer ' + peer.token,
        connection: 'close',
      },
    }
    const req = https.request(options, async (response) => {
      try {
        requireThat(response.statusCode === 200, 'Recipient held the transfer')
        resolve(JSON.parse(strictText(await boundedBody(response, 1024))))
      } catch (e) {
        response.destroy()
        reject(e)
      }
    })
    const timer = setTimeout(
      () => req.destroy(Error('Transfer timed out')),
      Math.min(30000, Math.max(1, peer.expires - Date.now()))
    )
    req.once('close', () => clearTimeout(timer))
    req.once('error', reject)
    req.end(bytes)
  })
  requireThat(
    answer?.status === 'match' &&
      answer.proof === checked.proof &&
      answer.bytes === bytes.length &&
      answer.numbers === checked.numbers,
    'Missing matching acknowledgement'
  )
  return { ...checked, recipient: peer.cert.fingerprint256 }
}
function argumentsFor(action, args) {
  const keys = action === 'receive' ? ['bind', 'out', 'invite'] : ['file', 'to', 'invite', 'pin']
  requireThat(['receive', 'send'].includes(action) && args.length % 2 === 0, 'See --help')
  const opts = {}
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i].slice(2)
    requireThat(
      args[i].startsWith('--') &&
        keys.includes(key) &&
        !Object.hasOwn(opts, key) &&
        args[i + 1] &&
        !args[i + 1].startsWith('--'),
      'See --help'
    )
    opts[key] = args[i + 1]
  }
  requireThat(
    keys.filter((k) => k !== 'bind' && k !== 'pin').every((k) => opts[k]),
    'See --help'
  )
  return opts
}
async function main([action, ...args]) {
  if (!action || action === '--help') {
    console.log(
      'node tools/direct90.cjs receive --out received.json --invite invite.fti [--bind private-IP]\n' +
        'node tools/direct90.cjs send --file receipt.json --invite invite.fti --to IP:port [--pin SHA256-FINGERPRINT]\n' +
        'Hand off the one-use invitation privately to a trusted teammate. Delete both copies afterwards.'
    )
    return
  }
  const options = argumentsFor(action, args)
  if (action === 'send') {
    console.log(JSON.stringify(await send(options)))
    return
  }
  const session = await receive(options)
  const { target, fingerprint, expires } = session
  process.once('SIGINT', session.close)
  process.once('SIGTERM', session.close)
  console.log(
    JSON.stringify({
      status: 'ready',
      target,
      fingerprint,
      expires: new Date(expires).toISOString(),
    })
  )
  const result = await session.finished
  console.log(JSON.stringify(result))
  if (result.status !== 'match') process.exitCode = 1
}
if (require.main === module)
  main(process.argv.slice(2)).catch((e) => {
    // Avoid echoing potentially private inputs in exceptions.
    const known =
      /^(Use a literal|Only loopback|Choose |See --help|A regular file|Unexpected file size|File changed|Wrong invitation|The invitation|Invitation expired|Invalid invitation|Invalid recipient|Receipt too large|Expected XR89|Workstation cooling|Local review failed|Expired invitation|Recipient held|Missing matching|Transfer timed)/
    console.error(
      known.test(e.message)
        ? e.message
        : 'Transfer held. Check OpenSSL, addresses, invitation, files and local verification.'
    )
    process.exitCode = 1
  })
module.exports = { address, invitation, receive, send, verifyReceipt, maxSize }
