'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { protocol, anchor, packet, pairing, gate } = require('../team-relay.js')

const reference = { run: 'a'.repeat(64), t: 8.4, channel: 'bus_v' }
const note = { v: protocol, kind: 'note', body: 'Check the harness', at: null }
const guest = (data) => packet(JSON.stringify({ ...note, ...data }), true)
const response = (data) => packet(JSON.stringify({ ...note, from: 3, ...data }), false)

test('timestamp opt-in carries only the run, channel and time', () => {
  assert.deepEqual(anchor({ ...reference, privateValue: 52.5 }), reference)
  assert.deepEqual(guest({ at: { ...reference, filename: 'a.csv' } }).at, reference)
  assert.equal(guest({ at: undefined }), null)
  assert.equal(guest({}).at, null)
  for (const bad of [
    { run: 'teton' },
    { run: 'f'.repeat(65) },
    { t: -1 },
    { t: Infinity },
    { t: '5' },
    { channel: '' },
    { channel: '\ndate' },
    { channel: 'x'.repeat(97) },
  ])
    assert.equal(anchor({ ...reference, ...bad }), null)
})
test('host owns sender labels and membership and discards all extra fields', () => {
  assert.deepEqual(guest({ from: 0, privateLog: [1, 2, 3], self: 4 }), {
    kind: 'note',
    body: note.body,
    at: null,
  })
  assert.equal(guest({ kind: 'roster', seats: [0, 1], self: 1 }), null)
  assert.equal(response({ from: -1 }), null)
  assert.equal(response({ from: 0 }).from, 0)
  const roster = { kind: 'roster', seats: [0, 2, 3, 4, 9], self: 4 }
  assert.deepEqual(response(roster), roster)
  for (const seats of [
    [0, 1, 2, 3, 4, 5],
    [0, 4, 4],
    [4, 0],
    [0, 1, 3],
    [0, 4, -1],
    [0, 4, 2.4],
    [0, 4, 'name'],
  ])
    assert.equal(response({ ...roster, seats }), null)
})
test('malformed, binary, oversized and misleading chat messages are rejected', () => {
  for (const raw of [new Uint8Array(), null, '', 'oops', '[]', ' '.repeat(4097)])
    assert.equal(packet(raw, true), null)
  for (const body of [' \n', {}, 'x'.repeat(601), 'Host\u202e', '\0hi'])
    assert.equal(guest({ body }), null)
  assert.equal(guest({ v: 'v0' }), null)
  assert.equal(guest({ body: '  ready\nwhen you are  ' }).body, 'ready\nwhen you are')
})
test('pairing rejects mismatches, streaming media and relay candidates', () => {
  const id = 'b'.repeat(32)
  const sdp =
    'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=candidate:1 1 udp 42 machine.local 15000 typ host\r\n'
  const code = (data = {}) => JSON.stringify({ v: protocol, id, type: 'answer', sdp, ...data })
  assert.deepEqual(pairing(code(), 'answer', id), { id, type: 'answer', sdp })
  assert.equal(pairing(code(), 'offer'), null)
  assert.equal(pairing(code(), 'answer', 'c'.repeat(32)), null)
  for (const text of [
    sdp + 'm=audio 0 RTP/AVP 0\r\n',
    sdp.replace('typ host', 'typ relay'),
    sdp.split('a=')[0],
    sdp.replace('udp', 'tls'),
    sdp + 'x'.repeat(24000),
  ])
    assert.equal(pairing(code({ sdp: text }), 'answer', id), null)
})
test('rate controls are independent and recover after the sliding window', () => {
  const a = gate(8),
    b = gate(8)
  for (let i = 0; i < 8; i++) assert.equal(a(i), true)
  assert.equal(a(9999), false)
  assert.equal(b(9999), true)
  assert.equal(a(10000), true)
  assert.equal(a(10000), false)
})
