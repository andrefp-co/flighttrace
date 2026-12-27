'use strict'

// Studio authenticates the same-origin loopback route before calling this handler.
// The caller supplies only the original R14 bytes. The script, options, working
// directory and recipe filename are fixed locally.
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const script = path.resolve(__dirname, '../tools/adapt89.py')
const maxBytes = 524288
const hold = (reason) => ({ status: 'hold', reason })

function create({ run, python, thermal }) {
  let active = false

  return async function adapt(req, res, { send, refuse }) {
    if (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity')
      return refuse()

    // Reserve the slot before reading anything. Never queue a second recipe.
    function decline(reason) {
      res.setHeader('Connection', 'close')
      return send(hold(reason))
    }
    if (active) return decline('An XR section review is already running.')
    if (Number(req.headers['content-length']) > maxBytes) return decline('Recipe exceeds 512 KiB.')
    active = true
    const stop = new AbortController()
    const disconnect = () => stop.abort()
    res.once('close', disconnect)
    req.once('aborted', disconnect)
    let timer,
      dir,
      hot = false
    let output = hold(
      'Section review unavailable. Check the XR recipe and local Python installation.'
    )
    async function checkPressure() {
      const { level } = await thermal.read()
      if (level === 'serious' || level === 'critical') {
        hot = true
        stop.abort()
      }
    }

    try {
      // A fixed buffer bounds memory even if a sender uses many tiny chunks.
      const bytes = Buffer.allocUnsafe(maxBytes)
      let used = 0
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        if (chunk.length > maxBytes - used) return decline('Recipe exceeds 512 KiB.')
        used += chunk.copy(bytes, used)
      }
      if (!req.complete || res.destroyed) return
      const raw = bytes.subarray(0, used)
      let recipe
      try {
        recipe = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw))
      } catch {
        return send(hold('Supply a UTF-8 JSON recipe.'))
      }
      if (
        recipe?.schema !== 'flighttrace.r14-edit.1' ||
        !/^[a-f0-9]{64}$/.test(recipe.sourceSha256) ||
        !recipe.edits ||
        typeof recipe.edits !== 'object' ||
        Array.isArray(recipe.edits)
      )
        return send(hold('Supply the original R14 recipe.'))

      await checkPressure()
      stop.signal.throwIfAborted()
      dir = await fs.mkdtemp(path.resolve(os.tmpdir(), 'flighttrace-xr89-'))
      const file = path.join(dir, 'recipe.json')
      await fs.writeFile(file, raw, { flag: 'wx', mode: 0o600, signal: stop.signal })
      stop.signal.throwIfAborted()
      // thermal.read() shares pending requests and caches the macOS state.
      timer = setInterval(() => checkPressure().catch(() => stop.abort()), 1000)
      const rawResult = await run(dir, python, [script, '--design', file], '', stop.signal)
      clearInterval(timer)
      await checkPressure()
      stop.signal.throwIfAborted()
      const result = JSON.parse(rawResult)
      if (
        result.status === 'pass' &&
        result.meets_target === true &&
        result.source === recipe.sourceSha256 &&
        Number.isFinite(result.radius) &&
        result.radius > 0 &&
        result.radius <= 1e-5 &&
        Array.isArray(result.interval) &&
        result.interval.length === 2 &&
        result.interval.every(Number.isFinite) &&
        result.interval[0] < result.interval[1]
      )
        output = result
    } catch {
      // Avoid exposing raw engine errors, temporary paths or recipe contents.
    } finally {
      clearInterval(timer)
      if (dir) {
        try {
          await fs.rm(dir, { recursive: true, force: true, maxRetries: 2 })
        } catch {
          output = hold('The local review could not clear its temporary files.')
        }
      }
      req.off('aborted', disconnect)
      res.off('close', disconnect)
      active = false
    }
    if (!res.destroyed && !res.writableEnded)
      return send(hot ? hold('Mac thermal pressure is high. Let it cool before retrying.') : output)
  }
}

module.exports = { create }
