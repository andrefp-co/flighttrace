'use strict'
const { test } = require('node:test'),
  assert = require('node:assert/strict')
const { Readable } = require('node:stream')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const create = require('../api/adapt89.cjs').create
const source = 'a'.repeat(64)
const recipe = JSON.stringify({ schema: 'flighttrace.r14-edit.1', sourceSha256: source, edits: {} })
async function call(handler, body = recipe, res = new EventEmitter()) {
  const req = Readable.from([Buffer.from(body)])
  req.headers = {}
  req.complete = true
  res.setHeader = () => {}
  let response
  await handler(req, res, {
    send: (x) => {
      response = x
    },
    refuse: () => {
      throw Error('Request denied')
    },
  })
  return response
}
test('One bounded local solve, cleanup, no result on disconnect or thermal hold', async () => {
  let level = 'nominal',
    file,
    called = 0
  const thermal = { read: async () => ({ level }) }
  const run = async (cwd, python, args, stdin, signal) => {
    file = args[2]
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), JSON.parse(recipe))
    called++
    if (called === 1) await new Promise((r) => signal.addEventListener('abort', r, { once: true }))
    return JSON.stringify({
      status: 'pass',
      source,
      meets_target: true,
      interval: [0, 0.00001],
      radius: 0.000005,
    })
  }
  const handler = create({ run, python: 'python3', thermal })
  for (const row of ['{}', '[', recipe.padEnd(524289)])
    assert.equal((await call(handler, row)).status, 'hold')
  level = 'serious'
  assert.equal((await call(handler)).status, 'hold')
  assert.equal(called, 0)
  level = 'fair'
  const res = new EventEmitter()
  const pending = call(handler, recipe, res)
  for (let i = 0; !called && i < 1000; i++) await new Promise((r) => setTimeout(r, 5))
  assert.equal(called, 1)
  assert.equal((await call(handler)).status, 'hold')
  res.destroyed = true
  res.emit('close')
  assert.notEqual((await pending)?.status, 'pass')
  assert.ok(!fs.existsSync(file))
  assert.equal((await call(handler)).status, 'pass')
  assert.ok(!fs.existsSync(file))
  assert.equal(
    (await call(create({ thermal, run: async () => '{"status":"pass"}' }))).status,
    'hold'
  )
})
