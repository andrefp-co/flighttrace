'use strict'

// One local recording per dedicated worker. Files are decoded a slice at a time.
// No row objects, CSV strings or downsampled copies survive a successful import.
const limits = Object.freeze({
  bytes: 256 * 1024 * 1024,
  rows: 2_000_000,
  cells: 10_000_000,
  channels: 256,
  line: 65536,
  width: 8192,
  events: 1000,
})
const chunk = 512 * 1024
const block = 4096
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i
const absent = /^(?:na|n\/a|null|nan)?$/i

function summary(name) {
  return { name, min: null, max: null, mean: null, count: 0, missing: 0, first: null, last: null }
}
function record(stats, t, value) {
  if (!Number.isFinite(value)) {
    stats.missing++
    return
  }
  if (++stats.count === 1) {
    stats.first = t
    stats.min = stats.max = stats.mean = value
  } else {
    stats.min = Math.min(stats.min, value)
    stats.max = Math.max(stats.max, value)
    const diff = value - stats.mean
    // Fall back to scaled operands for opposite signs close to the Float64 limit.
    stats.mean += Number.isFinite(diff)
      ? diff / stats.count
      : value / stats.count - stats.mean / stats.count
  }
  stats.last = t
}

// Headers may include units, commas and escaped double quotes. Each record
// occupies one physical line. Multi-line fields are outside this numeric format.
function fields(line, n) {
  if (!line.includes('"')) return line.split(',', limits.channels + 2)
  const cells = []
  const cell = /(?:[ \t]*"((?:[^"]|"")*)"[ \t]*|([^",]*))(,|$)/y
  for (;;) {
    const m = cell.exec(line)
    if (!m) throw Error('Malformed CSV quoting on line ' + n + '.')
    cells.push(m[1] === undefined ? m[2] : m[1].replace(/""/g, '"'))
    if (!m[3]) return cells
    if (cells.length > limits.channels) throw Error('Too many fields on line ' + n + '.')
  }
}
async function* fragments({ file, text }) {
  if (file != null) {
    if (!(file instanceof Blob)) throw Error('Choose a CSV file.')
    if (file.size > limits.bytes) throw Error('CSV exceeds the 256 MiB limit.')
    const decoder = new TextDecoder('utf-8', { fatal: true })
    for (let i = 0; i < file.size; i += chunk) {
      const bytes = await file.slice(i, i + chunk).arrayBuffer()
      yield decoder.decode(bytes, { stream: true })
    }
    yield decoder.decode()
  } else {
    if (typeof text !== 'string') throw Error('Choose a CSV file or supply CSV text.')
    if (text.length > limits.bytes) throw Error('CSV exceeds the 256 MiB limit.')
    let bytes = 0
    const encoder = new TextEncoder()
    for (let i = 0; i < text.length; i += chunk) {
      const part = text.slice(i, i + chunk)
      bytes += encoder.encode(part).length
      if (bytes > limits.bytes) throw Error('CSV exceeds the 256 MiB limit.')
      yield part
    }
  }
}
function cadence(times, rows) {
  if (rows < 2) return null
  const size = Math.min(4096, rows - 1)
  const intervals = new Float64Array(size)
  for (let i = 0; i < size; i++) {
    const row = Math.floor((i * (rows - 1)) / size)
    intervals[i] = at(times, row + 1) - at(times, row)
  }
  intervals.sort()
  return Math.min(Number.MAX_VALUE, 5 * intervals[(size - 1) >> 1])
}
function at(column, i) {
  return column[Math.floor(i / block)][i % block]
}
async function ingest(input, active) {
  let names, channels, columns, capacity, start, end, pages
  let rows = 0,
    lineNumber = 0,
    tail = ''
  function parse(raw) {
    ++lineNumber
    if (raw.length > limits.line) throw Error('CSV record too long on line ' + lineNumber + '.')
    const line = raw.trim()
    if (!line) return
    const cells = fields(line, lineNumber)
    if (!names) {
      names = cells.map((c) => c.trim())
      if (!['t', 'time_s'].includes(names[0]) || names.length < 2)
        throw Error('Start with t or time_s in seconds, followed by numeric channels.')
      if (names.length > limits.channels + 1) throw Error('CSV has more than 256 channels.')
      if (
        names.some((n) => !n || n.length > 128 || /[\u0000-\u001f\u007f]/.test(n)) ||
        new Set(names).size !== names.length
      )
        throw Error('Use unique, nonempty channel names up to 128 characters.')
      channels = names.slice(1).map(summary)
      columns = names.map(() => [])
      capacity = Math.min(limits.rows, Math.floor(limits.cells / names.length))
      return
    }
    if (rows >= capacity)
      throw Error('CSV exceeds the limit of ' + capacity + ' rows for this channel count.')
    if (cells.length !== names.length)
      throw Error('Expected ' + names.length + ' columns on line ' + lineNumber + '.')
    const offset = rows % block
    if (!offset) {
      pages = columns.map((column) => {
        const page = new Float64Array(Math.min(block, capacity - rows))
        column.push(page)
        return page
      })
    }
    for (let i = 0; i < cells.length; i++) {
      const token = cells[i].trim()
      const missing = i > 0 && absent.test(token)
      const number = missing ? NaN : Number(token)
      if (!missing && (!Number.isFinite(number) || !decimal.test(token)))
        throw Error(
          'Invalid ' +
            (i === 0 ? 'time' : 'number') +
            ' on line ' +
            lineNumber +
            ', column ' +
            (i + 1) +
            '.'
        )
      if (!i) {
        if (!rows) start = number
        else if (number <= end || !Number.isFinite(number - start))
          throw Error('Time must increase strictly in seconds. Check line ' + lineNumber + '.')
        end = number
      } else record(channels[i - 1], end, number)
      pages[i][offset] = number
    }
    ++rows
  }
  for await (const piece of fragments(input)) {
    if (!active()) throw Error('Import superseded.')
    const source = tail + piece
    let from = 0
    for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', from)) {
      parse(source.slice(from, i))
      from = i + 1
    }
    tail = source.slice(from)
    if (tail.length > limits.line)
      throw Error('CSV record too long on line ' + (lineNumber + 1) + '.')
  }
  if (tail) parse(tail)
  if (!rows) throw Error('CSV has no sample rows.')
  const meta = {
    rows,
    start,
    end,
    timeKey: names[0],
    channels,
    gapSeconds: cadence(columns[0], rows),
  }
  return { meta, columns }
}

// Binary search over the original, strictly increasing Float64 timestamps.
function bound(data, t, after = false) {
  let low = 0,
    high = data.meta.rows
  while (low < high) {
    const mid = (low + high) >>> 1
    const value = at(data.columns[0], mid)
    if (value < t || (after && value === t)) low = mid + 1
    else high = mid
  }
  return low
}
function channelIndex(data, name) {
  const index = data.meta.channels.findIndex((s) => s.name === name)
  if (index < 0) throw Error('Select a channel in this recording.')
  return index + 1
}
function seek(data, { time, channel }) {
  if (!Number.isFinite(time)) throw Error('Seek requires a finite time in seconds.')
  const times = data.columns[0]
  let index = bound(data, time)
  if (
    index === data.meta.rows ||
    (index > 0 && time - at(times, index - 1) <= at(times, index) - time)
  )
    index--
  const values = Object.fromEntries(
    data.meta.channels.map(({ name }, i) => {
      const value = at(data.columns[i + 1], index)
      return [name, Number.isFinite(value) ? value : null]
    })
  )
  if (channel !== undefined) channelIndex(data, channel)
  return {
    index,
    time: at(times, index),
    values,
    value: channel === undefined ? null : values[channel],
  }
}
function query(data, request) {
  const { meta, columns } = data
  const { channel, start = meta.start, end = meta.end, width = 1024, threshold } = request
  const gapSeconds = request.gapSeconds ?? meta.gapSeconds ?? Infinity
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end < start ||
    !Number.isFinite(end - start)
  )
    throw Error('Use a finite, ordered interval in seconds.')
  if (!Number.isInteger(width) || width < 1 || width > limits.width)
    throw Error('Plot width must be an integer between 1 and 8192.')
  if (!(gapSeconds > 0) || (request.gapSeconds != null && !Number.isFinite(gapSeconds)))
    throw Error('Gap duration must be positive and finite.')
  const detect = threshold != null
  if (detect && !Number.isFinite(threshold)) throw Error('Use a finite threshold.')
  const times = columns[0],
    values = columns[channelIndex(data, channel)]
  const from = bound(data, start),
    to = bound(data, end, true)
  const stats = summary(channel),
    samples = [],
    events = []
  let eventCount = 0,
    segment = 0,
    emitted = -1,
    pixel = -1
  let first, lo, hi, last, loSegment, hiSegment, firstSegment, lastSegment
  // Keep four actual samples at most per horizontal pixel, in time order.
  // Segment ids follow source rows even when a gap falls inside one pixel.
  function emit(i, id) {
    if (emitted >= 0 && id !== emitted) samples.push(null)
    samples.push([at(times, i), at(values, i)])
    emitted = id
  }
  function flush() {
    if (pixel < 0) return
    emit(first, firstSegment)
    if (hi < lo && hi !== first) emit(hi, hiSegment)
    if (lo !== first) emit(lo, loSegment)
    if (hi > lo) emit(hi, hiSegment)
    if (last !== first && last !== lo && last !== hi) emit(last, lastSegment)
  }
  let previous = from ? at(values, from - 1) : NaN
  let previousTime = from ? at(times, from - 1) : NaN
  for (let i = from; i < to; i++) {
    const t = at(times, i),
      y = at(values, i)
    record(stats, t, y)
    if (Number.isFinite(y)) {
      if (!Number.isFinite(previous) || t - previousTime > gapSeconds) segment++
      else if (detect && previous >= threshold !== y >= threshold) {
        if (++eventCount <= limits.events)
          events.push({ time: t, value: y, direction: y >= threshold ? 'up' : 'down' })
      }
      const bucket =
        start === end ? 0 : Math.min(width - 1, Math.floor(((t - start) / (end - start)) * width))
      if (bucket !== pixel) {
        flush()
        pixel = bucket
        first = lo = hi = i
        firstSegment = loSegment = hiSegment = segment
      } else if (y < at(values, lo)) {
        lo = i
        loSegment = segment
      } else if (y > at(values, hi)) {
        hi = i
        hiSegment = segment
      }
      last = i
      lastSegment = segment
    }
    previous = y
    previousTime = t
  }
  flush()
  return { samples, events, eventCount, rows: to - from, stats, start, end }
}
function createTelemetryWorker() {
  let data,
    revision = 0,
    loading = false
  return async function request(input) {
    const id = input?.id,
      type = input?.type
    try {
      let result
      if (type === 'load') {
        const epoch = ++revision
        loading = true
        try {
          const next = await ingest(input, () => epoch === revision)
          if (epoch !== revision) throw Error('Import superseded.')
          data = next
          result = { ...data.meta, channels: data.meta.channels.map((s) => ({ ...s })) }
        } finally {
          if (epoch === revision) loading = false
        }
      } else if (type === 'reset') {
        revision++
        data = null
        loading = false
      } else {
        if (loading) throw Error('Wait for the current import to finish.')
        if (!data) throw Error('Load a CSV recording first.')
        if (type === 'query') result = query(data, input)
        else if (type === 'seek') result = seek(data, input)
        else throw Error('Unknown telemetry operation.')
      }
      return { id, type, ok: true, ...result }
    } catch (error) {
      return {
        id,
        type,
        ok: false,
        error:
          error instanceof TypeError ? 'Read a UTF-8 CSV with numeric channels.' : error.message,
      }
    }
  }
}
if (typeof module !== 'undefined') module.exports = { createTelemetryWorker, limits }
else if (typeof self !== 'undefined' && typeof document === 'undefined') {
  const request = createTelemetryWorker()
  self.onmessage = async ({ data }) => self.postMessage(await request(data))
}
