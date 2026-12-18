'use strict'
// Generated credentials stay outside the checkout and out of terminal logs.
// One private directory per server launch also keeps simultaneous launches separate.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { randomBytes, timingSafeEqual, randomUUID } = require('node:crypto')

const token = () => randomBytes(32).toString('hex')
const matches = (actual, expected) =>
  typeof actual === 'string' &&
  /^[0-9a-f]{64}$/.test(actual) &&
  timingSafeEqual(Buffer.from(actual), Buffer.from(expected))

function privateFile(name) {
  const dir = fs.mkdtempSync(path.join(os.homedir(), '.flighttrace-'))
  const file = path.join(dir, name)
  const remove = () => fs.rmSync(dir, { recursive: true, force: true })
  const write = (content) => {
    const temp = path.join(dir, randomUUID())
    fs.writeFileSync(temp, content, { flag: 'wx', mode: 0o600 })
    fs.renameSync(temp, file)
  }
  process.once('exit', remove)
  return { file, write, remove }
}

function listen(server, port, message) {
  server.listen(port, '127.0.0.1', () => {
    console.log(message(server.address().port))
    for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => process.exit(0))
  })
}

function failure(res, status, code, message, requestId) {
  if (res.destroyed || res.writableEnded) return
  const id = requestId || randomUUID()
  // Even opt-in operator logs never contain the job, request headers, paths or child output.
  if (process.env.FLIGHTTRACE_DIAGNOSTICS === '1') console.warn('FlightTrace', id, status, code)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(status === 429 ? { 'Retry-After': '2' } : {}),
    ...(!res.req.complete ? { Connection: 'close' } : {}),
  })
  res.end(JSON.stringify({ error: message, code, requestId: id }))
}

module.exports = { matches, token, privateFile, listen, failure }
