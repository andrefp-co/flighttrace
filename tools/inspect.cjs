#!/usr/bin/env node
'use strict'
const fs = require('node:fs')
const Flight = require('../engine')
const Inspector = require('../inspect')
const [file, channel, threshold = '5', floor = '0'] = process.argv.slice(2)
try {
  if (!file) throw Error('Usage: node tools/inspect.cjs LOG [CHANNEL [THRESHOLD [SCALE_FLOOR]]]')
  const binary = /\.(ulg|ulog)$/i.test(file)
  if (fs.statSync(file).size > (binary ? 128 : 24) * 1048576)
    throw Error('File exceeds import limit.')
  const log = binary
    ? Flight.ulog(Uint8Array.from(fs.readFileSync(file)).buffer)
    : Flight.csv(fs.readFileSync(file, 'utf8'))
  const keys = Object.keys(log.signals)
  if (channel && !Object.hasOwn(log.signals, channel))
    throw Error('Choose a channel from ' + keys.join(', '))
  const result = channel
    ? Inspector.scan(log.signals[channel], {
        start: 0,
        end: log.duration,
        threshold: Number(threshold),
        floor: Number(floor),
      })
    : { keys }
  console.log(JSON.stringify({ source: log.source, channel, notes: log.notes, ...result }, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
