#!/usr/bin/env node
'use strict'
// node api/cli.cjs                      list commands
// node api/cli.cjs simulate             run with defaults
// node api/cli.cjs bus input.json       read input from a file
// echo '{"duration":30}' | node api/cli.cjs simulate -
// node api/cli.cjs log flight.csv       a .csv, .ulg or .ulog path is read as a recording
const fs = require('node:fs')
const ft = require('./flighttrace.cjs')
const [name, source] = process.argv.slice(2)
try {
  if (!name || name === 'help') {
    console.log(JSON.stringify(ft.describe(), null, 2))
  } else {
    let input = {}
    if (source === '-') input = JSON.parse(fs.readFileSync(0, 'utf8'))
    else if (source && name === 'csia' && /\.jsonl$/i.test(source))
      input = { jsonl: fs.readFileSync(source, 'utf8') }
    else if (source && name === 'adapt' && /\.scn$/i.test(source))
      input = { scenario: fs.readFileSync(source, 'utf8') }
    else if (source && /\.bin$/i.test(source))
      input = { dataflash_base64: fs.readFileSync(source).toString('base64') }
    else if (source && /\.(ulg|ulog)$/i.test(source))
      input = { ulog_base64: fs.readFileSync(source).toString('base64') }
    else if (source && /\.(csv|tsv)$/i.test(source))
      input = { csv: fs.readFileSync(source, 'utf8') }
    else if (source) input = JSON.parse(fs.readFileSync(source, 'utf8'))
    for (const arg of process.argv.slice(4)) {
      const [key, ...rest] = arg.split('=')
      const text = rest.join('=')
      input[key] =
        text !== '' && Number.isFinite(Number(text))
          ? Number(text)
          : text === 'true'
            ? true
            : text === 'false'
              ? false
              : text
    }
    console.log(JSON.stringify(ft.run(name, input), null, 2))
  }
} catch (error) {
  console.error(JSON.stringify({ error: error.message }))
  process.exitCode = 1
}
