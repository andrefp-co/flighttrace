'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const project = require('../teton-project.json')
const { inspect } = require('../review-board.js')

test('launch trace is the Teton simulation at 1 s intervals and each limit crossing', () => {
  const html = fs.readFileSync(path.join(__dirname, '../hub.html'), 'utf8')
  const { trace, exceptions, firstS, samples } = inspect(project).metrics
  const points = trace
    .filter((row, i) => i % 10 === 0 || row.warning !== trace[i - 1].warning)
    .map((r) =>
      [Number((r.t * 5).toFixed(1)), Number(((2.4 - r.current) * 100).toFixed(1))].join(',')
    )
    .join(' ')
  assert.equal(html.match(/id="busCurve"\s+points="([^"]+)"/)[1], points)
  assert.ok(html.includes(exceptions + ' of ' + samples + ' samples outside limits'))
  assert.ok(html.includes('First overcurrent at ' + firstS.toFixed(1) + ' s'))
  assert.equal(project.workspace.bus.limit, 2.2)
})
