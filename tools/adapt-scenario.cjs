#!/usr/bin/env node
'use strict'
// Local post-test replay. The path is never interpreted as code or a URL.
const fs = require('node:fs')
const monitor = require('../adapt-monitor.js')
try {
  const file = process.argv[2]
  if (process.argv.length !== 3 || !/\.scn$/i.test(file))
    throw Error('Usage: node tools/adapt-scenario.cjs file.scn')
  const stats = fs.statSync(file)
  if (!stats.isFile() || stats.size > 1048576)
    throw Error('Choose a regular ADAPT-Lite .scn file up to 1 MiB')
  const result = monitor.scenario(fs.readFileSync(file, 'utf8'))
  process.stdout.write(JSON.stringify(result) + '\n')
} catch (error) {
  console.error(error.code ? 'Could not read local scenario' : error.message)
  process.exitCode = 1
}
