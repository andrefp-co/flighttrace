'use strict'
importScripts(
  'compute.js?v=64',
  'dynamics.js?v=64',
  'circuit.js?v=64',
  'review.js?v=64',
  'move-search.js?v=64'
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
