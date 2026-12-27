'use strict'
// Use only a shared, trusted installation of FlightTrace 89. No network.
const fs = require('node:fs')
const M = require('../r14-mesh'),
  P = require('../r14-properties'),
  X = require('../xr87'),
  E = require('../evidence89')
async function main([action, file]) {
  if (!['send', 'verify'].includes(action))
    throw Error('Use send [design.json | --p26] or verify receipt.json')
  const s = await M.load(),
    peer = E.create(s)
  if (action === 'verify') {
    if (!file || fs.statSync(file).size > E.limit) throw Error('Expected a receipt up to 64 KiB')
    const { design, ...result } = await peer.verify(fs.readFileSync(file, 'utf8'))
    console.log(JSON.stringify(result))
    return
  }
  const d =
    file && file !== '--p26'
      ? M.parse(fs.readFileSync(file, 'utf8'), s)
      : { name: 'XR-AHE-1', edits: M.repairedEdits(s), equipment: P.defaults() }
  if (file === '--p26') d.edits.P26 = { move: [0, 0, 1] }
  const { data } = X.create().run(M.build(s, d.edits), JSON.parse(M.stringify(d, s)))
  process.stdout.write(await peer.issue(d, data))
}
main(process.argv.slice(2)).catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
