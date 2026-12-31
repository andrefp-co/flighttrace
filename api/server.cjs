#!/usr/bin/env node
'use strict'
// Authenticated local HTTP wrapper. Use api/cli.cjs for direct, single-user commands.
const http = require('node:http')
const { Worker } = require('node:worker_threads')
const { token, matches, privateFile, listen, failure } = require('./local.cjs')
const ft = require('./flighttrace.cjs')
const MiB = 1024 * 1024
const limits = {
  concurrency: 2,
  waiting: 2,
  ms: 12000,
  cpuMicros: 8000000,
  maxOutput: 16 * MiB,
}
const errors = {
  work_limit: [413, 'Reduce the number of rows, channels or simulation steps.'],
  output_limit: [413, 'Request fewer rows or disable rows_out.'],
  invalid_input: [400, 'Check the JSON and command inputs.'],
  time_limit: [504, 'This job exceeded its compute budget. Reduce the workload.'],
  worker_failed: [503, 'The job ended before completing. Reduce the workload.'],
}

function create({ onKey = () => {}, budget = {} } = {}) {
  const key = token()
  onKey(key)
  // Options can tighten budgets for controlled hosts and tests, never expand them.
  const settings = Object.fromEntries(
    Object.entries(limits).map(([k, v]) => [
      k,
      Number.isSafeInteger(budget[k]) && budget[k] > 0 ? Math.min(budget[k], v) : v,
    ])
  )
  let running = 0,
    admitted = 0
  const queue = []
  function dispatch() {
    while (running < settings.concurrency && queue.length) {
      const job = queue.shift()
      if (job.res.destroyed) {
        job.release()
        continue
      }
      running++
      run(job)
    }
  }
  function run(job) {
    const { res, name, bytes } = job
    let worker,
      timer,
      cpu,
      finished = false
    function finish(result) {
      if (finished) return
      finished = true
      clearTimeout(timer)
      clearInterval(cpu)
      res.removeListener('close', cancel)
      const clean = () => {
        running--
        job.release()
        dispatch()
      }
      if (worker) worker.terminate().then(clean, clean)
      else clean()
      if (res.destroyed) return
      if (typeof result?.out === 'string') {
        res.writeHead(200)
        res.end(result.out)
      } else {
        const code = Object.hasOwn(errors, result?.error) ? result.error : 'worker_failed'
        const [status, message] = errors[code]
        failure(res, status, code, message)
      }
    }
    function cancel() {
      finish()
    }
    const expire = () => finish({ error: 'time_limit' })
    try {
      worker = new Worker(require.resolve('./job-worker.cjs'), {
        workerData: { name, bytes, maxOutput: settings.maxOutput },
        transferList: [bytes],
        resourceLimits: {
          maxOldGenerationSizeMb: 192,
          maxYoungGenerationSizeMb: 24,
          stackSizeMb: 4,
        },
        env: {},
        execArgv: [],
      })
      worker.once('message', finish)
      worker.once('error', cancel)
      worker.once('exit', cancel)
      res.once('close', cancel)
      // Older Node releases lack per-worker CPU sampling. Use the tighter wall limit there.
      const sample = typeof worker.cpuUsage === 'function'
      timer = setTimeout(
        expire,
        sample ? settings.ms : Math.min(settings.ms, settings.cpuMicros / 1000)
      )
      if (sample)
        cpu = setInterval(() => {
          worker
            .cpuUsage()
            .then(({ user, system }) => {
              if (user + system > settings.cpuMicros) expire()
            })
            .catch(() => {})
        }, 100)
    } catch {
      cancel()
    }
  }
  const server = http.createServer(
    { maxHeaderSize: 16384, headersTimeout: 10000, requestTimeout: 30000, keepAliveTimeout: 5000 },
    (req, res) => {
      const reject = (status, code, message) => failure(res, status, code, message)
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
      )
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      const port = req.socket.localPort
      if (
        req.headers.origin ||
        req.headers['sec-fetch-site'] ||
        !['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host)
      )
        return reject(403, 'local_only', 'Use a native loopback client.')
      if (!matches(req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1], key))
        return reject(401, 'unauthorized', 'Provide the current private API header.')
      const path = req.url.split('?')[0].replace(/\/+$/, '')
      if (req.method === 'GET' && (path === '/v1' || path === ''))
        return res.end(JSON.stringify(ft.describe()))
      const name = path.match(/^\/v1\/([a-z]+)$/)?.[1]
      if (!name || !ft.commands.includes(name))
        return reject(404, 'unknown_path', 'GET /v1 lists commands.')
      if (req.method !== 'POST') return reject(405, 'method', 'Use POST with a JSON body.')
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || ''))
        return reject(415, 'content_type', 'Send application/json.')
      const limit = ['log', 'scan', 'diagnose', 'mask'].includes(name) ? 32 * MiB : 8 * MiB
      const tooLarge = () =>
        reject(413, 'body_limit', 'This request exceeds ' + limit / MiB + ' MiB.')
      if (Number(req.headers['content-length']) > limit) return tooLarge()
      if (admitted >= settings.concurrency + settings.waiting)
        return reject(429, 'busy', 'Compute queue full. Retry shortly.')
      admitted++
      let released = false
      const release = () => {
        if (!released) {
          released = true
          admitted--
        }
      }
      const chunks = []
      let size = 0
      const abandon = () => {
        const i = queue.findIndex((j) => j.res === res)
        if (i !== -1) queue.splice(i, 1)
        release()
      }
      res.once('close', abandon)
      req.on('error', () => res.destroy())
      req.on('data', (chunk) => {
        if (res.writableEnded || released) return
        size += chunk.length
        if (size > limit) {
          release()
          tooLarge()
          return
        }
        chunks.push(chunk)
      })
      req.on('end', () => {
        if (res.writableEnded || released) return
        const bytes = new ArrayBuffer(size)
        let offset = 0
        const dest = new Uint8Array(bytes)
        for (const chunk of chunks) {
          dest.set(chunk, offset)
          offset += chunk.length
        }
        chunks.length = 0
        queue.push({ res, name, bytes, release })
        dispatch()
      })
    }
  )
  server.maxConnections = 24
  server.setTimeout(30000)
  return server
}

if (require.main === module) {
  const privateHeader = privateFile('api-header.txt')
  const server = create({
    onKey: (key) => privateHeader.write('Authorization: Bearer ' + key + '\n'),
  })
  listen(
    server,
    Number(process.env.PORT || process.argv[2] || 8787),
    (port) =>
      'FlightTrace API on http://127.0.0.1:' +
      port +
      '/v1\nPrivate header file for this launch: ' +
      privateHeader.file
  )
}
module.exports = { create }
