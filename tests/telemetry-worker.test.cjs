'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createTelemetryWorker, limits } = require('../telemetry-worker.js')

test('UTF-8 names, quoted units, missing values and exact nearest samples survive CSV ingestion', async () => {
  const request = createTelemetryWorker()
  const header = '\uFEFFtime_s,"up, °C","I ""A""",__proto__'
  const csv =
    header +
    '\r\n-0.1,NaN,.125,7\r\n0,"1.23456789012345",,8\r\n0.1,-2.5e-3, +5.,9\r\n0.2,N/A,null,NA'
  const loaded = await request({ type: 'load', id: 'file', file: new Blob([csv]) })
  assert.equal(loaded.ok, true)
  assert.equal(loaded.id, 'file')
  assert.equal(loaded.rows, 4)
  assert.equal(loaded.timeKey, 'time_s')
  assert.equal(loaded.start, -0.1)
  assert.equal(loaded.end, 0.2)
  assert.deepEqual(
    loaded.channels.map((c) => c.name),
    ['up, °C', 'I "A"', '__proto__']
  )
  const channel = loaded.channels[0]
  assert.deepEqual([channel.count, channel.missing, channel.first, channel.last], [2, 2, 0, 0.1])
  assert.equal(channel.min, -0.0025)
  assert.equal(channel.max, 1.23456789012345)
  assert.ok(Math.abs(channel.mean - (channel.min + channel.max) / 2) < 1e-15)
  const found = await request({ type: 'seek', time: 0.03, channel: 'up, °C' })
  assert.equal(found.index, 1)
  assert.equal(found.time, 0)
  assert.equal(found.value, 1.23456789012345)
  assert.equal(found.values['I "A"'], null)
  assert.equal(found.values.__proto__, 8)
  assert.equal((await request({ type: 'seek', time: 0.2, channel: 'up, °C' })).value, null)
  assert.equal((await request({ type: 'seek', time: -999 })).time, -0.1)
  assert.equal((await request({ type: 'seek', time: 999 })).time, 0.2)
})

test('a single pixel keeps ordered extrema and disconnected spans without inventing crossings', async () => {
  const request = createTelemetryWorker()
  const text = 't,v\n0,2\n1,6\n2,6\n3,4\n4,\n5,1\n6,2\n20,7\n21,-4\n22,7\n23,2'
  const loaded = await request({ type: 'load', text })
  assert.equal(loaded.gapSeconds, 5)
  const q = { type: 'query', channel: 'v', threshold: 6 }
  const coarse = await request({ ...q, width: 1 })
  assert.deepEqual(coarse.samples, [[0, 2], null, [20, 7], [21, -4], [23, 2]])
  assert.equal(coarse.eventCount, 5)
  assert.deepEqual(
    coarse.events.map((e) => [e.time, e.direction]),
    [
      [1, 'up'],
      [3, 'down'],
      [21, 'down'],
      [22, 'up'],
      [23, 'down'],
    ]
  )
  const fine = await request({ ...q, width: 400 })
  assert.deepEqual(fine.stats, loaded.channels[0])
  assert.equal(fine.samples.filter((x) => !x).length, 2)
  assert.deepEqual(fine.events, coarse.events)
  const window = await request({ ...q, start: 3, end: 20 })
  assert.equal(window.rows, 5)
  assert.deepEqual(window.samples, [[3, 4], null, [5, 1], [6, 2], null, [20, 7]])
  assert.deepEqual(window.events, [{ time: 3, value: 4, direction: 'down' }])
  assert.equal(window.stats.mean, 3.5)
  assert.equal(window.stats.count, 4)
  assert.equal(window.stats.missing, 1)
  assert.equal((await request({ ...q, gapSeconds: 20 })).eventCount, 6)
  assert.equal((await request({ type: 'seek', time: 13 })).time, 6)
  const empty = await request({ ...q, start: 9, end: 11 })
  assert.equal(empty.rows, 0)
  assert.deepEqual(empty.samples, [])
  assert.equal(empty.stats.mean, null)
  const single = await request({ ...q, start: 22, end: 22 })
  assert.deepEqual(single.samples, [[22, 7]])
  assert.equal(single.events.length, 1)
})

test('250,000 rows are sliced, indexed and queried without losing a narrow spike or event totals', async () => {
  const parts = ['t,V [mV],flag\n']
  const rows = 250000,
    spike = 131072
  for (let begin = 0; begin < rows; begin += 5000) {
    const lines = []
    for (let i = begin; i < begin + 5000; i++)
      lines.push(
        i +
          ',' +
          (i === spike ? '985.123456789' : i === spike - 1 ? '-42' : '3') +
          ',' +
          (i % 2) +
          '\n'
      )
    parts.push(lines.join(''))
  }
  class SlicedOnly extends Blob {
    text() {
      throw Error('Whole-file text read')
    }
    arrayBuffer() {
      throw Error('Whole-file buffer read')
    }
  }
  const request = createTelemetryWorker()
  const loaded = await request({ type: 'load', file: new SlicedOnly(parts) })
  assert.equal(loaded.ok, true)
  assert.equal(loaded.rows, rows)
  assert.equal(loaded.channels[0].count, rows)
  assert.equal(loaded.channels[0].max, 985.123456789)
  const query = await request({ type: 'query', channel: 'V [mV]', width: 192, threshold: 850 })
  assert.ok(query.samples.length <= 192 * 4)
  const index = query.samples.findIndex((row) => row[0] === spike)
  assert.deepEqual(query.samples[index], [spike, 985.123456789])
  assert.deepEqual(query.samples[index - 1], [spike - 1, -42])
  assert.equal(query.eventCount, 2)
  const alternating = await request({ type: 'query', channel: 'flag', width: 5, threshold: 1 })
  assert.equal(alternating.eventCount, rows - 1)
  assert.equal(alternating.events.length, limits.events)
  assert.equal(
    (await request({ type: 'seek', time: spike + 0.25, channel: 'V [mV]' })).value,
    985.123456789
  )
})

test('invalid files and query ranges fail without replacing the last good recording', async () => {
  const request = createTelemetryWorker()
  const bad = async (input) => {
    const result = await request(input)
    assert.equal(result.ok, false)
    assert.equal(typeof result.error, 'string')
    assert.equal(result.stack, undefined)
  }
  await bad({ type: 'seek', time: 1 })
  await request({ type: 'load', text: 't,x\n2,\n' })
  for (const text of [
    '',
    't,x',
    't\n0',
    'x,v\n0,1',
    't,x,x\n1,2,3',
    't, \n1,2',
    't,v\n1,1\n1,2',
    't,v\n1,2\n0,3',
    't,x\n,1',
    't,x\n1,Infinity',
    't,x\n1,2,3',
    't,x\n1,"bad',
    't,x\n1,0x1',
    't,x\n1,=2+2',
    't,x\n1,' + '0'.repeat(limits.line),
    't,' + Array.from({ length: 257 }, (_, i) => 'c' + i).join(',') + '\n0,1',
  ])
    await bad({ type: 'load', text })
  await bad({ type: 'load', file: new Blob([Uint8Array.from([0xff, 0xff])]) })
  for (const property of [
    { channel: 'wrong' },
    { start: 9, end: 8 },
    { threshold: NaN },
    { gapSeconds: 0 },
    { width: 0 },
    { width: limits.width + 1 },
  ])
    await bad({ type: 'query', channel: 'x', ...property })
  await bad({ type: 'seek', time: NaN })
  await bad({ type: 'seek', time: 2, channel: 'wrong' })
  const original = await request({ type: 'query', channel: 'x' })
  assert.equal(original.rows, 1)
  assert.deepEqual(original.stats, {
    name: 'x',
    count: 0,
    missing: 1,
    min: null,
    max: null,
    mean: null,
    first: null,
    last: null,
  })
  assert.equal((await request({ type: 'reset' })).ok, true)
  await bad({ type: 'query', channel: 'x' })
})

test('overlapping imports and reset cannot revive a superseded recording', async () => {
  const request = createTelemetryWorker()
  const pending = request({ type: 'load', file: new Blob(['t,v\n0,100']) })
  assert.equal((await request({ type: 'query', channel: 'v' })).ok, false)
  await request({ type: 'load', text: 't,v\n1,200' })
  assert.equal((await pending).ok, false)
  assert.equal((await request({ type: 'seek', time: 0, channel: 'v' })).value, 200)
  const next = request({ type: 'load', file: new Blob(['t,v\n0,300']) })
  await request({ type: 'reset' })
  assert.equal((await next).ok, false)
  assert.equal((await request({ type: 'seek', time: 0 })).ok, false)
})

test('every occupied pixel retains its extrema and no line bridges a missing sample', async () => {
  const request = createTelemetryWorker()
  const rows = Array.from({ length: 2700 }, (_, i) => [
    i * 2 + (i % 2),
    i % 19 === 1 || i % 31 === 2 ? null : ((i * 41) % 103) - 51,
  ])
  const text = ['t,v', ...rows.map(([time, y]) => time + ',' + (y ?? ''))].join('\n')
  await request({ type: 'load', text })
  const start = 7,
    end = 5361
  for (const width of [1, 2, 9, 103, 8192]) {
    const { samples, stats } = await request({
      type: 'query',
      channel: 'v',
      width,
      start,
      end,
      gapSeconds: 100,
    })
    const bins = new Map()
    const byTime = new Map()
    let segment = 0
    for (const [t, y] of rows) {
      if (t < start || t > end) continue
      if (y === null) {
        segment++
        continue
      }
      byTime.set(t, { y, segment })
      const key = Math.min(width - 1, Math.floor(((t - start) / (end - start)) * width))
      if (!bins.has(key)) bins.set(key, [])
      bins.get(key).push(y)
    }
    assert.equal(stats.count, byTime.size)
    let prior = -Infinity,
      last = null
    const picked = new Map()
    for (const sample of samples) {
      if (!sample) {
        last = null
        continue
      }
      const [t, value] = sample
      const raw = byTime.get(t)
      assert.ok(t > prior)
      assert.equal(value, raw.y)
      if (last !== null) assert.equal(last, raw.segment)
      last = raw.segment
      prior = t
      const key = Math.min(width - 1, Math.floor(((t - start) / (end - start)) * width))
      if (!picked.has(key)) picked.set(key, [])
      picked.get(key).push(value)
    }
    for (const [k, orig] of bins) {
      const points = picked.get(k)
      assert.ok(points.length <= 4)
      assert.equal(Math.min(...points), Math.min(...orig))
      assert.equal(Math.max(...points), Math.max(...orig))
    }
  }
})
