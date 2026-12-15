'use strict'
importScripts('engine.js?v=31')
onmessage = async ({ data: { file, binary } }) => {
  try {
    const log = binary ? Flight.binary(await file.arrayBuffer()) : Flight.csv(await file.text())
    const transfer = Object.values(log.signals).flatMap((s) => [s.t.buffer, s.v.buffer])
    postMessage(log, transfer)
  } catch (error) {
    postMessage({ error: error.message })
  }
}
