'use strict'
// Server-private authenticated stock. Only the two local, read-only review
// modules call this builder. Never accept a geometry buffer from the caller.
const M = require('../r14-mesh')
let loaded, idle
function clear() {
  clearTimeout(idle)
  loaded = undefined
}
async function build(raw, { fresh = false } = {}) {
  if (fresh) {
    const stock = await M.load()
    return M.build(stock, M.parse(raw, stock).edits)
  }
  const ticket = (loaded ||= M.load())
  try {
    const stock = await ticket
    return M.build(stock, M.parse(raw, stock).edits)
  } catch (e) {
    if (ticket === loaded) clear()
    throw e
  } finally {
    if (ticket === loaded) {
      clearTimeout(idle)
      idle = setTimeout(clear, 25000).unref()
    }
  }
}
module.exports = { build, clear }
