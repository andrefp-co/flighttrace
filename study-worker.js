'use strict'
importScripts(
  'compute.js?v=58',
  'dynamics.js?v=58',
  'circuit.js?v=58',
  'review.js?v=58',
  'move-search.js?v=58'
)
onmessage = ({ data: { kind, input } }) => {
  try {
    if (!['flight', 'power', 'bench'].includes(kind)) throw Error('Unknown study')
    postMessage({ result: MoveSearch[kind](input) })
  } catch (e) {
    postMessage({ error: e.message })
  }
}
