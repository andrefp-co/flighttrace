'use strict'
importScripts(
  'compute.js?v=67',
  'dynamics.js?v=67',
  'circuit.js?v=67',
  'review.js?v=67',
  'move-search.js?v=67'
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
