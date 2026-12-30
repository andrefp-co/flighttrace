'use strict'
// Applies only to staged copies. The measured native engines never pass here.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
function powers(code, parse) {
  // Rewrite syntax nodes instead of searching strings. Rewrite nested powers
  // from the inside out. Each operand is still evaluated once, left to right.
  for (let iteration = 0; iteration < 12; iteration++) {
    const edits = []
    const visit = (node) => {
      if (!node || typeof node !== 'object') return
      const before = edits.length
      for (const key of Object.keys(node)) visit(node[key])
      if (node.type !== 'BinaryExpression' || node.operator !== '**' || before !== edits.length)
        return
      const expr = (n) => code.slice(n.start, n.end)
      edits.push([
        node.start,
        node.end,
        '(Math.pow((' + expr(node.left) + '),(' + expr(node.right) + ')))',
      ])
    }
    visit(parse(code, { ecmaVersion: 2024 }))
    if (!edits.length) return code
    for (const [start, end, out] of edits.reverse())
      code = code.slice(0, start) + out + code.slice(end)
  }
  throw Error('Unsupported deeply nested exponentiation')
}
function transform(code, parse) {
  assert(!code.startsWith('#!'))
  return (
    "'use strict';const Math = require('./scalar.cjs');\n" +
    (code.includes('**') ? powers(code, parse) : code)
  )
}
function stage(folder) {
  const parse = require('acorn').parse
  for (const name of ['scalar.cjs', 'kernel.wasm'])
    fs.copyFileSync(path.join(__dirname, name), path.join(folder, name), fs.constants.COPYFILE_EXCL)
  for (const file of fs.readdirSync(folder)) {
    if (!file.endsWith('.js')) continue
    const p = path.join(folder, file)
    assert(fs.lstatSync(p).isFile())
    fs.writeFileSync(p, transform(fs.readFileSync(p, 'utf8'), parse))
  }
}
module.exports = { stage, transform }
