'use strict'
importScripts(
  'compute.js?v=66',
  'dynamics.js?v=66',
  'circuit.js?v=66',
  'review.js?v=66',
  'move-search.js?v=66'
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
