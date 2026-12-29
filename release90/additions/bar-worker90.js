'use strict'
// Private dedicated worker, only the selected occurrence crosses this boundary.
importScripts('volume89.js', 'fem90.js')
const bar = globalThis.FTFem90.create()
self.onmessage = ({ data }) => {
  const { claim, ...summary } = bar.review([data.part], { id: data.part.id, loadN: data.loadN })
  self.postMessage(summary)
}
