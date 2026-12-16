#!/usr/bin/env node
'use strict'
// Local HTTP wrapper around the same commands.
//   node api/server.cjs            listens on http://127.0.0.1:8787
//   GET  /v1                       command catalogue
//   POST /v1/simulate              JSON body in, JSON result out
// It binds to this computer only, keeps no state and writes no files.
const http = require('node:http')
const ft = require('./flighttrace.cjs')
const limit = 32 * 1024 * 1024
function send(res, code, body) {
  const text = JSON.stringify(body)
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
    'cache-control': 'no-store',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  })
  res.end(text)
}
function create() {
  return http.createServer(
    { maxHeaderSize: 16384, headersTimeout: 10000, requestTimeout: 30000, keepAliveTimeout: 5000 },
    (req, res) => {
      if (
        req.headers.origin ||
        req.headers['sec-fetch-site'] ||
        !/^(?:localhost|127[.]0[.]0[.]1)(?::[0-9]+)?$/i.test(req.headers.host || '')
      )
        return send(res, 403, { error: 'Use the local command line or a native client.' })
      const path = req.url.split('?')[0].replace(/\/+$/, '')
      if (req.method === 'GET' && (path === '/v1' || path === ''))
        return send(res, 200, ft.describe())
      const name = path.match(/^\/v1\/([a-z]+)$/)?.[1]
      if (!name || !ft.commands.includes(name))
        return send(res, 404, { error: 'Unknown path. GET /v1 lists commands.' })
      if (req.method !== 'POST') return send(res, 405, { error: 'Use POST with a JSON body.' })
      // A JSON content type forces a browser preflight, which this server never approves,
      // so pages on other sites cannot drive it.
      if (!/^application\/json\b/i.test(req.headers['content-type'] || ''))
        return send(res, 415, { error: 'Send content-type: application/json.' })
      if (Number(req.headers['content-length']) > limit)
        return send(res, 413, { error: 'Body exceeds 32 MB.' })
      const chunks = []
      let size = 0
      req.on('data', (chunk) => {
        if (res.writableEnded) return
        size += chunk.length
        if (size > limit) {
          send(res, 413, { error: 'Body exceeds 32 MB.' })
          req.destroy()
        } else chunks.push(chunk)
      })
      req.on('end', () => {
        if (res.writableEnded) return
        try {
          const text = Buffer.concat(chunks).toString('utf8')
          send(res, 200, ft.run(name, text.trim() ? JSON.parse(text) : {}))
        } catch (error) {
          send(res, 400, { error: error.message })
        }
      })
    }
  )
}
if (require.main === module) {
  const port = Number(process.env.PORT || process.argv[2] || 8787)
  create().listen(port, '127.0.0.1', () =>
    console.log('FlightTrace API on http://127.0.0.1:' + port + '/v1')
  )
}
module.exports = { create }
