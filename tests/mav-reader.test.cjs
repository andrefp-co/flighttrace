'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const receiver = require('../xr/mav.js')

// Synthetic in-memory messages only. Use a bit-by-bit checksum independent of the reader.
function heartbeat({ v2 = true, system = 1, component = 1, signed = false, corrupt = false } = {}) {
  const h = v2
    ? [253, 9, Number(signed), 0, 0, system, component, 0, 0, 0]
    : [254, 9, 0, system, component, 0]
  const frame = [...h, 1, 0, 0, 0, 0, 0, 0, 0, 3]
  let crc = 65535
  for (const b of [...frame.slice(1), 50]) {
    crc ^= b
    for (let i = 0; i < 8; i++) crc = (crc >> 1) ^ (crc & 1 ? 0x8408 : 0)
  }
  if (corrupt) crc ^= 1
  return Uint8Array.from([...frame, crc & 255, crc >> 8, ...(signed ? new Array(13).fill(0) : [])])
}

test('passive decoder accepts fragmented frames at every byte boundary', () => {
  for (const v2 of [false, true]) {
    const pkt = heartbeat({ v2 })
    for (let n = 0; n < pkt.length; n++) {
      const reader = receiver()
      assert.equal(reader.add(pkt.slice(0, n)).checked, 0)
      const r = reader.add(pkt.slice(n))
      assert.equal(r.heartbeats, 1)
      assert.equal(r.last.armed, false)
      assert.equal(r.pending, 0)
    }
  }
})

test('passive decoder rejects damaged data and isolates the first valid source', () => {
  const r = receiver().add(
    Uint8Array.from([
      12,
      42,
      ...heartbeat({ corrupt: true }),
      ...heartbeat({ component: 2 }),
      ...heartbeat({ system: 0 }),
      ...heartbeat(),
      ...heartbeat({ system: 8 }),
    ])
  )
  assert.equal(r.invalid, 1)
  assert.equal(r.rejected, 3)
  assert.equal(r.sys, 1)
  assert.equal(r.checked, 1)
})

test('signed trailer is consumed without claiming authentication', () => {
  const reader = receiver()
  const p = heartbeat({ signed: true })
  assert.equal(reader.add(p.slice(0, -1)).checked, 0)
  const r = reader.add(Uint8Array.from([p.at(-1), ...heartbeat({ v2: false })]))
  assert.equal(r.signed, 1)
  assert.equal(r.checked, 2)
  assert.equal(r.pending, 0)
  assert.equal(r.authenticated, undefined)
})

test('history stays bounded while the accepted count keeps increasing', () => {
  const reader = receiver()
  const p = heartbeat()
  for (let n = 0; n < 18001; n++) reader.add(p)
  assert.equal(reader.report.checked, 18001)
  assert.ok(reader.report.history.length <= 18000)
})
