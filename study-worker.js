'use strict'
importScripts(
  'compute.js?v=62',
  'dynamics.js?v=62',
  'circuit.js?v=62',
  'review.js?v=62',
  'move-search.js?v=62'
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
