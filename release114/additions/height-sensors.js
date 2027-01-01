'use strict'
// Simulated readings for a radar altimeter and footprint numbers for a nadir camera, so that
// two height sources can be compared over the same track and terrain. Models, not sensors:
// which return an altimeter reports depends on its signal processing, so the mode is a
// stated assumption to be confirmed on a bench. See docs/REVIEW-CHECKS.md.
;(() => {
  const fail = (reason) => ({ ok: false, reason })
  const rad = Math.PI / 180
  // Seeded uniform and normal samples, so a run can be repeated exactly.
  function random(seed) {
    let state = seed >>> 0
    const uniform = () => {
      state = (state + 0x6d2b79f5) >>> 0
      let t = state
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    return {
      uniform,
      normal: () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform()),
    }
  }
  function quantile(list, q) {
    if (!list.length) return null
    const a = [...list].sort((p, r) => p - r),
      u = (a.length - 1) * q,
      i = Math.floor(u)
    return a[i] + (a[Math.ceil(u)] - a[i]) * (u - i)
  }
  // Vertical drop at which a ray first meets the terrain, or null within the limit. The ray
  // moves (ux, uy) sideways per metre of drop. Marched in 64 steps, then bisected, so relief
  // narrower than a step can be missed.
  function drop(row, ux, uy, ground, limit) {
    const clearance = (s) => row.z - s - ground(row.x + s * ux, row.y + s * uy)
    let a = 0
    for (let i = 1; i <= 64; i++) {
      let b = (limit * i) / 64
      if (clearance(b) <= 0) {
        for (let k = 0; k < 30; k++) {
          const mid = (a + b) / 2
          if (clearance(mid) <= 0) b = mid
          else a = mid
        }
        return b
      }
      a = b
    }
    return null
  }
  // track rows: { t, x, y, z, yawRad }. z is height above the terrain datum, positive up.
  // ground(x, y) returns terrain height above the same datum.
  function radar(x) {
    if (!x || !Array.isArray(x.track) || !x.track.length)
      return fail('track needs at least one row.')
    if (typeof x.ground !== 'function') return fail('ground must be a function of x and y.')
    const [along, across] = x.halfAnglesDeg || []
    if (!(along > 0 && along < 60 && across > 0 && across < 60))
      return fail('halfAnglesDeg must be [along, across], each above 0 and under 60.')
    const mode = x.mode ?? 'nearest'
    if (!['nearest', 'nadir', 'mean'].includes(mode))
      return fail('mode must be nearest, nadir or mean.')
    const biasM = x.biasM ?? 0,
      sigmaM = x.sigmaM ?? 0,
      minM = x.minM ?? 0,
      maxM = x.maxM ?? Infinity,
      rings = x.rings ?? 6
    if (![biasM, sigmaM, minM].every(Number.isFinite) || sigmaM < 0 || !(maxM > minM))
      return fail('Check biasM, sigmaM, minM and maxM.')
    if (!(Number.isInteger(rings) && rings >= 1 && rings <= 40))
      return fail('rings must be 1 to 40.')
    const dropouts = x.dropouts || []
    const noise = random(x.seed ?? 1).normal
    const tanA = Math.tan(along * rad),
      tanB = Math.tan(across * rad)
    const readings = []
    let lost = 0,
      outOfRange = 0
    for (const row of x.track) {
      if (![row?.t, row?.x, row?.y, row?.z].every(Number.isFinite))
        return fail('Each track row needs finite t, x, y and z.')
      const yaw = row.yawRad ?? 0,
        cy = Math.cos(yaw),
        sy = Math.sin(yaw)
      const below = x.ground(row.x, row.y)
      if (!Number.isFinite(below)) return fail('ground returned a non-finite height.')
      const nadir = row.z - below
      if (!(nadir > 0)) return fail('The track is at or below the terrain at t = ' + row.t + '.')
      // Sample a level elliptical cone about the vertical. Attitude is not applied to the beam.
      let nearest = nadir,
        sum = nadir,
        count = 1
      for (let i = 1; i <= rings; i++)
        for (let j = 0; j < 6 * i; j++) {
          const r = i / rings,
            a = (2 * Math.PI * j) / (6 * i)
          const u = r * Math.cos(a) * tanA,
            w = r * Math.sin(a) * tanB
          const h = drop(row, u * cy - w * sy, u * sy + w * cy, x.ground, 2 * nadir + 1)
          if (h === null) continue
          const slant = h * Math.sqrt(1 + u * u + w * w)
          if (slant < nearest) nearest = slant
          sum += slant
          count++
        }
      const ideal = mode === 'nadir' ? nadir : mode === 'nearest' ? nearest : sum / count
      const dropped = dropouts.some(([a, b]) => row.t >= a && row.t < b)
      const inRange = ideal >= minM && ideal <= maxM
      if (dropped) lost++
      else if (!inRange) outOfRange++
      readings.push({
        t: row.t,
        nadirM: nadir,
        idealM: ideal,
        readingM: dropped || !inRange ? null : ideal + biasM + sigmaM * noise(),
      })
    }
    const errors = readings.filter((r) => r.readingM !== null).map((r) => r.readingM - r.nadirM)
    return {
      ok: true,
      mode,
      readings,
      lost,
      outOfRange,
      recorded: errors.length,
      meanErrorM: errors.length ? errors.reduce((a, b) => a + b, 0) / errors.length : null,
      p95AbsErrorM: quantile(errors.map(Math.abs), 0.95),
      notes: [
        'Error is the reading minus the true height directly below the sensor.',
        'The beam points straight down. Roll and pitch do not tilt it in this model.',
      ],
    }
  }
  // Compare two reading series sample by sample. Rows pair up by index and must share times.
  function disagreement(a, b, gateM) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length)
      return fail('Give two series of the same length.')
    if (!(gateM > 0)) return fail('gateM must be positive.')
    const diffs = []
    let missing = 0
    for (let i = 0; i < a.length; i++) {
      if (a[i].t !== b[i].t) return fail('Series are not on the same times at row ' + i + '.')
      if (a[i].readingM === null || b[i].readingM === null) missing++
      else diffs.push(a[i].readingM - b[i].readingM)
    }
    const over = diffs.filter((d) => Math.abs(d) > gateM).length
    return {
      ok: true,
      compared: diffs.length,
      missing,
      meanM: diffs.length ? diffs.reduce((p, q) => p + q, 0) / diffs.length : null,
      p95AbsM: quantile(diffs.map(Math.abs), 0.95),
      maxAbsM: diffs.length ? Math.max(...diffs.map(Math.abs)) : null,
      overGate: over,
      overGatePct: diffs.length ? (100 * over) / diffs.length : null,
    }
  }
  // Pinhole camera looking straight down over level ground.
  function camera(x) {
    const need = ['aglM', 'focalMm', 'sensorWidthMm', 'sensorHeightMm', 'widthPx', 'heightPx']
    if (!x || !need.every((k) => Number.isFinite(x[k]) && x[k] > 0))
      return fail(need.join(', ') + ' must be positive numbers.')
    const acrossM = (x.aglM * x.sensorWidthMm) / x.focalMm,
      alongM = (x.aglM * x.sensorHeightMm) / x.focalMm
    const out = {
      ok: true,
      acrossM,
      alongM,
      gsdAcrossM: acrossM / x.widthPx,
      gsdAlongM: alongM / x.heightPx,
      fovAcrossDeg: (2 * Math.atan(x.sensorWidthMm / (2 * x.focalMm))) / rad,
      fovAlongDeg: (2 * Math.atan(x.sensorHeightMm / (2 * x.focalMm))) / rad,
      notes: ['Level ground and a level camera with the image width across track.'],
    }
    if (Number.isFinite(x.speedMps) && x.speedMps >= 0) {
      if (Number.isFinite(x.exposureS) && x.exposureS > 0)
        out.blurPx = (x.speedMps * x.exposureS) / out.gsdAlongM
      if (Number.isFinite(x.frameHz) && x.frameHz > 0)
        out.forwardOverlap = 1 - x.speedMps / (x.frameHz * alongM)
    }
    return out
  }
  // Terrain from a regular grid of heights, bilinear between posts and held flat past the edge.
  // heightsM[j][i] is the height at x = originM[0] + i * stepM, y = originM[1] + j * stepM.
  function grid({ originM = [0, 0], stepM, heightsM } = {}) {
    const rows = heightsM?.length,
      cols = heightsM?.[0]?.length
    if (
      !(stepM > 0) ||
      !(rows >= 1 && cols >= 1) ||
      !originM.every(Number.isFinite) ||
      !heightsM.every((r) => Array.isArray(r) && r.length === cols && r.every(Number.isFinite))
    )
      throw Error('ground needs stepM above 0 and a rectangular heightsM table of numbers.')
    const clamp = (v, hi) => Math.min(Math.max(v, 0), hi)
    return (x, y) => {
      const u = clamp((x - originM[0]) / stepM, cols - 1),
        v = clamp((y - originM[1]) / stepM, rows - 1)
      const i = Math.min(Math.floor(u), Math.max(cols - 2, 0)),
        j = Math.min(Math.floor(v), Math.max(rows - 2, 0)),
        a = u - i,
        b = v - j
      const at = (jj, ii) => heightsM[Math.min(jj, rows - 1)][Math.min(ii, cols - 1)]
      return (
        at(j, i) * (1 - a) * (1 - b) +
        at(j, i + 1) * a * (1 - b) +
        at(j + 1, i) * (1 - a) * b +
        at(j + 1, i + 1) * a * b
      )
    }
  }
  const api = Object.freeze({ radar, disagreement, camera, grid, random })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  if (typeof globalThis !== 'undefined') globalThis.HeightSensors = api
})()
