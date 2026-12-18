'use strict'
importScripts(
  'compute.js?v=61',
  'dynamics.js?v=61',
  'circuit.js?v=61',
  'review.js?v=61',
  'move-search.js?v=61'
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
