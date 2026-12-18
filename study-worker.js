'use strict'
importScripts(
  'compute.js?v=63',
  'dynamics.js?v=63',
  'circuit.js?v=63',
  'review.js?v=63',
  'move-search.js?v=63'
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
