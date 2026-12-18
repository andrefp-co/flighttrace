'use strict'
importScripts(
  'compute.js?v=60',
  'dynamics.js?v=60',
  'circuit.js?v=60',
  'review.js?v=60',
  'move-search.js?v=60'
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
