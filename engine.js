'use strict'
// All stored timestamps are elapsed seconds. Channels keep their native rates.
const Flight = (() => {
  const finite = Number.isFinite
  // Estimate cadence using positive deltas so duplicate timestamps cannot
  // force a zero period. Use the lower median for short, uneven samples.
  function gapLimit(times, floor = 0.5) {
    const gaps = []
    for (let i = 1; i < Math.min(2000, times.length); i++) {
      const dt = times[i] - times[i - 1]
      if (dt > 0) gaps.push(dt)
    }
    gaps.sort((a, b) => a - b)
    return Math.max(floor, 5 * (gaps[(gaps.length - 1) >> 1] || 0))
  }
  function dataset() {
    const signals = {},
      events = [],
      path = [],
      notes = new Set()
    let first = Infinity,
      last = -Infinity,
      total = 0
    function includeTime(t) {
      first = Math.min(t, first)
      last = Math.max(t, last)
    }
    function add(key, t, v) {
      if (!finite(v) || !finite(t)) return
      if (Math.abs(v) > 1e100) throw Error('Numeric value outside supported range.')
      if (++total > 6000000) throw Error('More than 6 million values. Try a shorter log.')
      const s = (signals[key] ??= { t: [], v: [] })
      if (t < s.t.at(-1)) {
        notes.add('Out-of-order values omitted')
        return
      }
      s.t.push(t)
      s.v.push(v)
      includeTime(t)
    }
    function event(t, label) {
      if (events.length < 50000) events.push({ t, label })
      else notes.add('Event list capped at 50,000')
    }
    function point(t, e, n) {
      if (finite(e) && finite(n) && !(t < path.at(-1)?.t)) path.push({ t, e, n })
    }
    const geoPath = []
    let origin
    function geo(t, lat, lon, local = true) {
      if (!finite(lat) || !finite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return
      if (t < geoPath.at(-1)?.t) return
      geoPath.push({ t, lat, lon })
      if (!local) return
      origin ??= [lat, lon]
      point(
        t,
        111195 * (((lon - origin[1] + 540) % 360) - 180) * Math.cos((origin[0] * Math.PI) / 180),
        111195 * (lat - origin[0])
      )
    }
    function finish(source) {
      if (!total || !(last > first) || !finite(last - first))
        throw Error('Need numeric data and at least two distinct recording times.')
      for (const s of Object.values(signals)) {
        for (let i = 0; i < s.t.length; i++) s.t[i] -= first
        s.t = Float64Array.from(s.t)
        s.v = Float64Array.from(s.v)
        s.gap = gapLimit(s.t)
      }
      for (const p of path) p.t -= first
      for (const p of geoPath) p.t -= first
      for (const e of events) e.t = Math.max(0, Math.min(last - first, e.t - first))
      events.sort((a, b) => a.t - b.t)
      return { signals, path, geoPath, events, source, notes: [...notes], duration: last - first }
    }
    return { includeTime, add, event, point, geo, finish, notes, signals }
  }
  const aliases = {
    altitude_m: 'Altitude · m',
    alt_m: 'Altitude · m',
    height_m: 'Height · m',
    speed_m_s: 'Ground speed · m/s',
    speed_mps: 'Ground speed · m/s',
    groundspeed_m_s: 'Ground speed · m/s',
    bus_v: 'Bus · V',
    accel_x: 'IMU X · m/s²',
    accel_y: 'IMU Y · m/s²',
    accel_z: 'IMU Z · m/s²',
    voltage_v: 'Battery · V',
    battery_v: 'Battery · V',
    amps: 'Current · A',
    current_a: 'Current · A',
    roll_deg: 'Roll · °',
    pitch_deg: 'Pitch · °',
    yaw_deg: 'Yaw · °',
    satellites: 'Satellites',
    satellites_used: 'Satellites',
    fix_type: 'GPS fix',
    airspeed_mps: 'Airspeed · m/s',
    climb_m_s: 'Climb · m/s',
    eph: 'Horizontal error · m',
  }
  function csv(text) {
    const d = dataset(),
      lines = text.replace(/[\r\n]+$/, '').split(/\r\n?|\n/, 500002)
    if (lines.length > 500001) throw Error('CSV limit is 500,000 rows.')
    const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ','
    function split(line) {
      if (!line.includes('"')) return line.split(sep, 129)
      let quoted = false,
        field = '',
        out = []
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '"') {
          if (quoted && line[i + 1] === '"') {
            field += '"'
            i++
          } else quoted = !quoted
        } else if (line[i] === sep && !quoted) {
          out.push(field)
          if (out.length > 128) return out
          field = ''
        } else field += line[i]
      }
      if (quoted) throw Error('Unclosed quote or multiline CSV field.')
      return [...out, field]
    }
    const names = split(lines.shift()).map((s) =>
      s
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/_+$/, '')
    )
    const ti = names.findIndex((n) => /^(time|timestamp|t|elapsed)(_(us|ms|s))?$/.test(n))
    if (ti < 0) throw Error('Missing time column. Use time_s, time_ms or timestamp_us.')
    const scale = names[ti].endsWith('_ms') ? 1000 : /_us$|^timestamp$/.test(names[ti]) ? 1e6 : 1
    const keys = names.map((n) => (Object.hasOwn(aliases, n) ? aliases[n] : 'CSV · ' + n))
    if (
      names.length > 128 ||
      names.some((n) => !n || n.length > 80) ||
      new Set(keys).size !== keys.length
    )
      throw Error('Use up to 128 unique named columns, one per channel.')
    const idx = (...a) => names.findIndex((n) => a.includes(n))
    const lat = idx('lat', 'latitude', 'lat_deg', 'latitude_deg'),
      lon = idx('lon', 'longitude', 'lon_deg', 'longitude_deg')
    const east = idx('east_m'),
      north = idx('north_m'),
      ev = idx('event')
    // Decimal notation only. Number() would also accept hex and return NaN for 11,5.
    const decimal = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i
    let prev = -Infinity,
      skipped = 0,
      ignored = 0,
      origin
    for (const line of lines) {
      if (!line.trim()) continue
      const row = split(line),
        cell = (i) => row[i]?.trim() || '',
        num = (i) => (decimal.test(cell(i)) ? Number(cell(i)) : NaN),
        raw = num(ti)
      if (row.length !== names.length || !finite(raw)) {
        skipped++
        continue
      }
      // Subtract in the source unit before converting epoch timestamps to seconds.
      origin ??= raw
      const t = (raw - origin) / scale
      if (!finite(t) || t > 1e12) throw Error('CSV time span is too large.')
      d.includeTime(t)
      if (t < prev) throw Error('CSV time runs backwards. Sort or split the recording first.')
      if (t - prev > 2 && finite(prev)) d.event(t, 'Row gap · ' + (t - prev).toFixed(2) + ' s')
      prev = t
      for (let i = 0; i < row.length; i++)
        if (i !== ti && i !== ev) {
          const x = num(i)
          if (!finite(x) && cell(i) && !/^nan$/i.test(cell(i))) ignored++
          d.add(keys[i], t, x)
        }
      if (row[ev]?.trim()) d.event(t, row[ev].trim().slice(0, 100))
      if (east >= 0 && north >= 0) d.point(t, num(east), num(north))
      d.geo(t, num(lat), num(lon), east < 0 || north < 0)
    }
    if (skipped) d.notes.add(skipped + ' malformed rows skipped')
    if (ignored) d.notes.add(ignored + ' non-numeric cells ignored')
    return d.finish('CSV')
  }

  // Decode only known topic instances. Offsets come from each log's F records.
  const sizes = {
    bool: 1,
    char: 1,
    uint8_t: 1,
    int8_t: 1,
    uint16_t: 2,
    int16_t: 2,
    uint32_t: 4,
    int32_t: 4,
    uint64_t: 8,
    int64_t: 8,
    float: 4,
    double: 8,
  }
  const getters = {
    bool: 'Uint8',
    char: 'Uint8',
    float: 'Float32',
    double: 'Float64',
    uint64_t: 'BigUint64',
    int64_t: 'BigInt64',
  }
  function layout(fmt) {
    const map = new Map()
    let offset = 0
    for (const part of fmt.split(';')) {
      if (!part.trim()) continue
      const match = /^(\w+)(?:\[(\d+)\])?\s+(\w+)$/.exec(part.trim())
      if (!match || !Object.hasOwn(sizes, match[1])) return null
      const [, type, count, name] = match,
        size = sizes[type],
        length = Number(count || 1)
      const getter =
        'get' + (getters[type] || type.replace('_t', '').replace(/^./, (x) => x.toUpperCase()))
      map.set(name, { offset, size, length, getter })
      offset += length * size
      if (offset > 65535) return null
    }
    return map
  }
  function ulog(buf) {
    const b = new Uint8Array(buf),
      v = new DataView(buf),
      decoder = new TextDecoder()
    const str = (a, z) => decoder.decode(b.subarray(a, z)).replace(/\0+$/, '')
    if (b.length < 16 || ![85, 76, 111, 103, 1, 18, 53].every((x, i) => x === b[i]))
      throw Error('Invalid PX4 ULog header.')
    const d = dataset(),
      formats = new Map(),
      subs = new Map(),
      secondary = new Set()
    let clock,
      origin,
      local = false,
      gpsSource,
      previous = {},
      drops = 0
    const gpsPath = []
    const supported = [
      'vehicle_local_position',
      'vehicle_attitude',
      'battery_status',
      'vehicle_gps_position',
      'sensor_gps',
      'vehicle_status',
      'vehicle_land_detected',
      'vehicle_angular_velocity',
      'sensor_combined',
      'airspeed',
      'vehicle_global_position',
    ]
    for (let pos = 16; pos < b.length; ) {
      // A log cut by power loss keeps every complete record before the cut.
      if (pos + 3 > b.length || pos + 3 + v.getUint16(pos, true) > b.length) {
        d.notes.add('Incomplete ULog record at byte ' + pos + ', later data omitted')
        break
      }
      const len = v.getUint16(pos, true),
        type = String.fromCharCode(b[pos + 2]),
        p = pos + 3
      pos = p + len
      if (type === 'B' && len < 16) throw Error('Incomplete ULog flag record.')
      if (type === 'B' && b.subarray(p + 8, p + 16).some((x) => x))
        throw Error('Appended or incompatible ULog data. Export to CSV first.')
      if (type === 'F') {
        const fmt = str(p, pos),
          k = fmt.indexOf(':'),
          topic = fmt.slice(0, k)
        if (supported.includes(topic)) formats.set(topic, layout(fmt.slice(k + 1)))
      }
      if (type === 'A' && len >= 3) {
        const topic = str(p + 3, pos),
          id = v.getUint16(p + 1, true),
          fields = formats.get(topic)
        secondary.delete(id)
        if (!b[p] && fields?.has('timestamp')) subs.set(id, { topic, fields })
        else {
          subs.delete(id)
          if (b[p] && supported.includes(topic)) secondary.add(id)
          else if (supported.includes(topic)) d.notes.add('Unsupported layout for ' + topic)
        }
      }
      if (type === 'R' && len >= 2) subs.delete(v.getUint16(p, true))
      if (type === 'O' && len >= 2) {
        drops++
        d.event(clock ?? 0, 'Log dropout · ' + v.getUint16(p, true) + ' ms')
      }
      if (type !== 'D' || len < 10) continue
      const sub = subs.get(v.getUint16(p, true))
      if (!sub) {
        if (secondary.has(v.getUint16(p, true))) d.notes.add('Primary topic instances only')
        continue
      }
      const { topic, fields } = sub
      function get(name, i = 0) {
        const f = fields.get(name)
        if (!f || i >= f.length) return NaN
        const a = p + 2 + f.offset + i * f.size
        return a + f.size <= pos ? Number(v[f.getter](a, true)) : NaN
      }
      // Subtract in microseconds first. Epoch stamps near 1.7e15 lose 0.2 us as float seconds.
      const stamp = get('timestamp')
      if (!finite(stamp) || stamp <= 0) continue
      origin ??= stamp
      const t = (stamp - origin) / 1e6
      clock = t
      const add = (k, x) => d.add(k, t, x)
      function change(key, label) {
        const x = get(key)
        if (!finite(x)) return
        if (previous[key] !== undefined && previous[key] !== x) d.event(t, label + ' → ' + x)
        previous[key] = x
        add(label, x)
      }
      switch (topic) {
        case 'vehicle_local_position':
          if (get('xy_valid') !== 0 && finite(get('x')) && finite(get('y'))) {
            local = true
            d.point(t, get('y'), get('x'))
          }
          if (get('z_valid') !== 0) add('Local height · m', -get('z'))
          if (get('v_xy_valid') !== 0) add('Ground speed · m/s', Math.hypot(get('vx'), get('vy')))
          if (get('v_z_valid') !== 0) add('Climb · m/s', -get('vz'))
          add('Horizontal error · m', get('eph'))
          change('xy_reset_counter', 'XY reset count')
          break
        case 'vehicle_global_position':
          add('MSL altitude · m', get('alt'))
          if (finite(get('lat')) && finite(get('lon'))) gpsPath.push([t, get('lat'), get('lon')])
          break
        case 'vehicle_attitude': {
          let [w, x, y, z] = [0, 1, 2, 3].map((i) => get('q', i))
          const norm = Math.hypot(w, x, y, z),
            deg = 180 / Math.PI
          if (!finite(norm) || !norm) break
          w /= norm
          x /= norm
          y /= norm
          z /= norm
          add('Roll · °', deg * Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)))
          add('Pitch · °', deg * Math.asin(Math.min(1, Math.max(-1, 2 * (w * y - z * x)))))
          add('Yaw · °', deg * Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)))
          break
        }
        case 'battery_status':
          if (get('voltage_v') > 0) add('Battery · V', get('voltage_v'))
          if (get('current_a') >= 0) add('Current · A', get('current_a'))
          if (get('remaining') >= 0 && get('remaining') <= 1)
            add('Charge · %', 100 * get('remaining'))
          break
        case 'sensor_gps':
        case 'vehicle_gps_position':
          gpsSource ??= topic
          if (topic !== gpsSource) break
          add('Satellites', get('satellites_used'))
          change('fix_type', 'GPS fix')
          add('GPS error · m', get('eph'))
          break
        case 'vehicle_status':
          change('nav_state', 'Nav state')
          change('arming_state', 'Arming state')
          change('failsafe', 'Failsafe')
          break
        case 'vehicle_land_detected':
          change('landed', 'Landed')
          break
        case 'vehicle_angular_velocity':
          for (let i = 0; i < 3; i++)
            add(['Roll', 'Pitch', 'Yaw'][i] + ' rate · °/s', (get('xyz', i) * 180) / Math.PI)
          break
        case 'sensor_combined':
          add(
            'Acceleration · m/s²',
            Math.hypot(...[0, 1, 2].map((i) => get('accelerometer_m_s2', i)))
          )
          break
        case 'airspeed':
          add('Airspeed · m/s', get('indicated_airspeed_m_s'))
          break
      }
    }
    for (const args of gpsPath) d.geo(...args, !local)
    const data = d.finish('PX4 ULog')
    data.dropouts = drops
    return data
  }
  // DataFlash records carry their own little-endian layout in FMT packets.
  function dataflash(buffer) {
    const u = new Uint8Array(buffer),
      dv = new DataView(buffer),
      d = dataset(),
      decoder = new TextDecoder()
    const str = (i, n) =>
      decoder
        .decode(u.subarray(i, i + n))
        .split('\0')[0]
        .trim()
    const sizes = {
      a: 64,
      b: 1,
      B: 1,
      M: 1,
      g: 2,
      h: 2,
      H: 2,
      i: 4,
      I: 4,
      f: 4,
      n: 4,
      N: 16,
      Z: 64,
      c: 2,
      C: 2,
      e: 4,
      E: 4,
      L: 4,
      d: 8,
      q: 8,
      Q: 8,
    }
    const formats = new Map(),
      keep = new Set([
        'BAT',
        'CURR',
        'GPS',
        'ATT',
        'BARO',
        'IMU',
        'ACC',
        'VIBE',
        'CTUN',
        'MODE',
        'ERR',
      ])
    function number(type, pos) {
      const methods = {
        B: 'Uint8',
        M: 'Uint8',
        b: 'Int8',
        I: 'Uint32',
        i: 'Int32',
        H: 'Uint16',
        h: 'Int16',
        f: 'Float32',
        d: 'Float64',
        q: 'BigInt64',
        Q: 'BigUint64',
        c: 'Int16',
        C: 'Uint16',
        e: 'Int32',
        E: 'Uint32',
        L: 'Int32',
      }
      if (type === 'g') {
        const bits = dv.getUint16(pos, true),
          exp = (bits >> 10) & 31
        return exp === 31
          ? NaN
          : (bits & 32768 ? -1 : 1) *
              (exp ? 1 + (bits & 1023) / 1024 : (bits & 1023) / 1024) *
              2 ** ((exp || 1) - 15)
      }
      if (!methods[type]) return NaN
      return (
        Number(dv['get' + methods[type]](pos, true)) *
        (type === 'L' ? 1e-7 : 'cCeE'.includes(type) ? 0.01 : 1)
      )
    }
    // Unit letters the channel labels assume. FMTU may state otherwise.
    const assumed = {
      BAT: { Volt: 'v', Curr: 'A' },
      GPS: { Alt: 'm', Spd: 'n' },
      ATT: { Roll: 'd', Pitch: 'd', Yaw: 'dh' },
      BARO: { Alt: 'm', CRt: 'n' },
      IMU: { AccX: 'o', AccY: 'o', AccZ: 'o' },
      VIBE: { VibeX: 'o', VibeY: 'o', VibeZ: 'o' },
    }
    assumed.CURR = assumed.BAT
    assumed.ACC = assumed.IMU
    const partial = () => d.notes.add('Partial final DataFlash record omitted')
    if (u[0] !== 163 || u[1] !== 149 || u[2] !== 128)
      throw Error('Expected a binary DataFlash FMT header.')
    // Accept a complete record only at a known boundary, with a second
    // plausible header or exact EOF. Never infer a layout from payload bytes.
    function packet(q) {
      if (u[q] !== 163 || u[q + 1] !== 149) return 0
      if (u[q + 2] !== 128) return formats.get(u[q + 2])?.len || 0
      if (q + 89 > u.length || u[q + 4] < 3) return 0
      const size = Array.from(str(q + 9, 16)).reduce((n, c) => n + sizes[c], 3)
      return size === u[q + 4] && /^\w{1,4}$/.test(str(q + 5, 4)) ? 89 : 0
    }
    for (let p = 0; p < u.length; ) {
      if (
        u[p] !== 163 ||
        (p + 1 < u.length && u[p + 1] !== 149) ||
        (p + 3 <= u.length && u[p + 2] !== 128 && !formats.has(u[p + 2]))
      ) {
        if (u.subarray(p).every((b) => b === 255 || b === 0)) break
        let q = p + 1
        for (; q < u.length; q++) {
          const len = packet(q)
          if (len && (q + len === u.length || packet(q + len))) break
        }
        if (q === u.length) throw Error('DataFlash sync lost at byte ' + p)
        d.notes.add(
          'DataFlash recovered at byte ' +
            q +
            ' after skipping ' +
            (q - p) +
            ' bytes. Inspect the time gap.'
        )
        p = q
      }
      if (p + 3 > u.length) {
        partial()
        break
      }
      const id = u[p + 2]
      if (id === 128) {
        if (p + 89 > u.length) {
          partial()
          break
        }
        const len = u[p + 4],
          name = str(p + 5, 4),
          fmt = str(p + 9, 16),
          names = str(p + 25, 64).split(',')
        if (len < 3) throw Error('Invalid DataFlash record length')
        let offset = 3
        const fields = Array.from(fmt, (type, i) => {
          const entry = [names[i]?.trim(), offset, type]
          offset += sizes[type]
          return entry
        })
        if (keep.has(name) && offset !== len) throw Error('Unsupported layout for ' + name)
        // Instance labels by generation: Instance, Inst, I, and IMU in VIBE.
        const inst = ['Instance', 'Inst', 'I', name === 'VIBE' && 'IMU'].find((k) =>
          fields.some((f) => f[0] === k)
        )
        formats.set(u[p + 3], { name, len, fields, inst })
        p += 89
        continue
      }
      const format = formats.get(id)
      if (!format) throw Error('Missing DataFlash FMT for ' + id)
      const { name, len, fields } = format
      if (p + len > u.length) {
        partial()
        break
      }
      const start = p
      p += len
      if (name === 'FMTU') {
        // FMTU names the instance field with # and gives one unit and multiplier letter per field.
        const at = (k) => start + fields.find((f) => f[0] === k)?.[1],
          target = formats.get(u[at('FmtType')])
        if (!target || !keep.has(target.name)) continue
        const labels = assumed[target.name] || {}
        const units = str(at('UnitIds'), 16),
          mults = str(at('MultIds'), 16)
        if (target.fields[units.indexOf('#')]) target.inst = target.fields[units.indexOf('#')][0]
        target.fields.forEach(([key, , type], i) => {
          if (!Object.hasOwn(labels, key)) return
          const unit = units[i] || '-',
            mult = mults[i] || '-'
          if (
            !('-?' + labels[key]).includes(unit) ||
            !('-?0'.includes(mult) || 'cCeEL'.includes(type))
          )
            d.notes.add(target.name + ' ' + key + ' unit metadata differs from the channel label')
        })
        continue
      }
      if (!keep.has(name)) continue
      const o = Object.create(null)
      for (const [key, off, type] of fields) o[key] = number(type, start + off)
      if ((o[format.inst] ?? 0) !== 0) {
        d.notes.add('Primary sensor instances only')
        continue
      }
      // Millisecond generation GPS records put GPS time of week in TimeMS and system time in T.
      const t =
        o.TimeUS != null ? o.TimeUS / 1e6 : (name === 'GPS' && o.T != null ? o.T : o.TimeMS) / 1000
      if (!finite(t)) {
        d.notes.add('Records without a supported time field omitted')
        continue
      }
      const add = (k, v) => d.add(k, t, v)
      switch (name) {
        case 'BAT':
        case 'CURR':
          // Integer Volt and Curr are scaled counts in the millisecond generation.
          if (fields.some((f) => (f[0] === 'Volt' || f[0] === 'Curr') && 'bBhHiI'.includes(f[2]))) {
            d.notes.add(name + ' integer Volt and Curr omitted, scale not stated in the log')
            break
          }
          if (o.Volt > 0) add('Battery · V', o.Volt)
          add('Current · A', o.Curr)
          break
        case 'GPS':
          add('GPS fix', o.Status)
          add('Satellites', o.NSats)
          if (o.Status >= 3) {
            d.geo(t, o.Lat, o.Lng)
            add('MSL altitude · m', o.Alt)
            add('Ground speed · m/s', o.Spd)
          }
          break
        case 'ATT':
          for (const k of ['Roll', 'Pitch', 'Yaw']) add(k + ' · °', o[k])
          break
        case 'BARO':
          add('Height · m', o.Alt)
          add('Climb · m/s', o.CRt)
          break
        case 'IMU':
        case 'ACC':
          for (const a of 'XYZ') add(name + ' ' + a + ' · m/s²', o['Acc' + a])
          if (name === 'IMU') add('Acceleration · m/s²', Math.hypot(o.AccX, o.AccY, o.AccZ))
          break
        case 'VIBE':
          for (const a of 'XYZ') add('Vibe ' + a + ' · m/s²', o['Vibe' + a])
          break
        case 'CTUN':
          add('Throttle', o.ThO)
          break
        case 'MODE':
          d.event(t, 'Mode ' + o.Mode)
          break
        case 'ERR':
          d.event(t, 'Subsystem ' + o.Subsys + ' code ' + o.ECode)
          break
      }
    }
    return d.finish('ArduPilot DataFlash')
  }
  function binary(buffer) {
    return new Uint8Array(buffer)[0] === 163 ? dataflash(buffer) : ulog(buffer)
  }
  return { csv, ulog, binary, dataflash, gapLimit }
})()
if (typeof module !== 'undefined') module.exports = Flight
