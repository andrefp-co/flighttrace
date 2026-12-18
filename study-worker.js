'use strict'
importScripts(
  'compute.js?v=59',
  'dynamics.js?v=59',
  'circuit.js?v=59',
  'review.js?v=59',
  'move-search.js?v=59'
)
onmessage = ({ data: { kind, input } }) => {
  try {
    if (!['flight', 'power', 'bench', 'joint'].includes(kind)) throw Error('Unknown study')
    const progress = (completed, total) => postMessage({ completed, total })
    postMessage({ result: MoveSearch[kind](input, progress) })
  } catch (e) {
    postMessage({ error: e.message })
  }
}
