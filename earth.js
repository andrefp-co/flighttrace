'use strict'
const Earth = (() => {
  async function inflate(base64) {
    const bytes = Uint8Array.fromBase64
      ? Uint8Array.fromBase64(base64)
      : Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Uint8Array(await new Response(stream).arrayBuffer())
  }

  // Elevations affect flight and must be ready before simulating. The 32 MB
  // shoreline mask affects colors only. Decode it after the first World frame.
  let shore, coastWork
  function loadCoast() {
    if (coastWork) return coastWork
    coastWork = new Promise((resolve) => {
      const script = document.createElement('script')
      script.src = 'data/coast.js?v=66'
      script.onerror = () => {
        script.remove()
        resolve()
      }
      script.onload = async () => {
        try {
          const bits = await inflate(globalThis.ftCoast)
          if (bits.length === 32040000) shore = bits
        } catch {
          /* Coarse relief also encodes ocean. */
        } finally {
          script.remove()
          delete globalThis.ftCoast
          resolve()
        }
      }
      document.head.append(script)
    }).finally(() => {
      if (!shore) coastWork = null
    })
    return coastWork
  }
  function bit(i, j, local) {
    const col = local ? i : ((i % 21600) + 21600) % 21600
    const k = local
      ? 29160000 + j * 600 + (col >> 3)
      : Math.max(0, Math.min(10799, j)) * 2700 + (col >> 3)
    return (shore[k] >> (7 - (col & 7))) & 1
  }
  function land(x, y, v) {
    if (!shore) return v < 0.55 ? 0 : 1
    const local = x >= 324 && x < 353.99 && y >= 810 && y < 839.99
    const u = local ? (x - 324) * 160 : x * 10,
      w = local ? (y - 810) * 160 : y * 10
    const i = Math.floor(u),
      j = Math.floor(w),
      a = u - i,
      b = w - j
    return (
      (1 - b) * ((1 - a) * bit(i, j, local) + a * bit(i + 1, j, local)) +
      b * ((1 - a) * bit(i, j + 1, local) + a * bit(i + 1, j + 1, local))
    )
  }
  let grid, pending, map, buf, px
  const step = 2161,
    rad = Math.PI / 180
  let texture
  function noise(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j,
      u = a * a * (3 - 2 * a),
      v = b * b * (3 - 2 * b)
    const p = (j & 255) * 256,
      q = ((j + 1) & 255) * 256,
      l = i & 255,
      r = (i + 1) & 255
    return (
      ((texture[p + l] * (1 - u) + texture[p + r] * u) * (1 - v) +
        (texture[q + l] * (1 - u) + texture[q + r] * u) * v) /
      255
    )
  }
  function load() {
    if (grid) return Promise.resolve()
    if (pending) return pending
    pending = new Promise((ok, fail) => {
      const script = document.createElement('script')
      script.src = 'data/relief.js?v=66'
      script.onerror = () => {
        script.remove()
        fail(Error('Elevation download failed. Retry when online.'))
      }
      script.onload = async () => {
        try {
          const values = await inflate(globalThis.ftRelief)
          if (values.length !== 2161 * 1081) throw Error('Invalid relief size')
          grid = values
          ok()
        } catch (e) {
          fail(e)
        } finally {
          script.remove()
          delete globalThis.ftRelief
        }
      }
      document.head.append(script)
    }).catch((e) => {
      pending = null
      throw e
    })
    return pending
  }
  function height(x, y) {
    x -= Math.floor(x / 2160) * 2160
    y = Math.min(1079.9999, Math.max(0, y))
    const i = (y | 0) * step + (x | 0),
      a = x % 1,
      b = y % 1
    return (
      (grid[i] * (1 - a) + grid[i + 1] * a) * (1 - b) +
      (grid[i + step] * (1 - a) + grid[i + step + 1] * a) * b
    )
  }
  function ground(lat, lon) {
    return grid ? Math.max(0, 32 * (height((lon + 180) * 6, (lat + 90) * 6) - 1)) : 0
  }
  function inset(ctx, w, h, s) {
    if (!map) {
      map = document.createElement('canvas')
      map.width = 1080
      map.height = 540
      const c = map.getContext('2d'),
        image = c.createImageData(1080, 540)
      for (let j = 0; j < 540; j++)
        for (let i = 0; i < 1080; i++) {
          const v = grid[(1080 - 2 * j) * step + i * 2],
            k = (j * 1080 + i) * 4
          image.data[k] = v ? 91 + v : 14
          image.data[k + 1] = v ? 110 + v : 29
          image.data[k + 2] = v ? 115 + v : 43
          image.data[k + 3] = 255
        }
      c.putImageData(image, 0, 0)
    }
    const width = Math.min(w * 0.26, 248),
      x = w - width - 20,
      y = h - width / 2 - 18
    ctx.drawImage(map, x, y, width, width / 2)
    ctx.strokeStyle = '#ffffff66'
    ctx.strokeRect(x, y, width, width / 2)
    ctx.save()
    ctx.translate(x + ((s.lon + 180) * width) / 360, y + ((90 - s.lat) * width) / 360)
    ctx.rotate(s.heading * rad)
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.moveTo(0, -8)
    ctx.lineTo(5, 5)
    ctx.lineTo(0, 3)
    ctx.lineTo(-5, 5)
    ctx.fill()
    ctx.restore()
  }
  // NASA GIBS Blue Marble, EPSG:4326 level 7, 160 by 80 tiles.
  const imagery = new Map()
  let tileEpoch = 0,
    centerKey = -1
  function clearImages() {
    tileEpoch++
    imagery.clear()
    centerKey = -1
  }
  async function images(state, notify) {
    const x = Math.floor((180 + state.lon) / 2.25) % 160,
      y = Math.min(79, Math.floor((90 - state.lat) / 2.25))
    if (centerKey === x + 160 * y) return
    centerKey = x + 160 * y
    const epoch = ++tileEpoch,
      near = new Set()
    for (let j = Math.max(0, y - 1); j <= Math.min(79, y + 1); j++)
      for (let i = x - 1; i <= x + 1; i++) near.add(j * 160 + ((i + 160) % 160))
    for (const k of imagery.keys()) if (!near.has(k)) imagery.delete(k)
    notify('Loading NASA Blue Marble…')
    await Promise.all(
      [...near].map(async (k) => {
        if (imagery.has(k)) return
        try {
          const url =
            'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/BlueMarble_ShadedRelief_Bathymetry/default/500m/7/' +
            Math.floor(k / 160) +
            '/' +
            (k % 160) +
            '.jpeg'
          const r = await fetch(url, {
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            signal: AbortSignal.timeout(12000),
          })
          if (!r.ok || epoch !== tileEpoch) return
          const img = await createImageBitmap(await r.blob()),
            c = document.createElement('canvas')
          c.width = c.height = 512
          const ctx = c.getContext('2d')
          ctx.drawImage(img, 0, 0)
          img.close()
          if (epoch === tileEpoch) imagery.set(k, ctx.getImageData(0, 0, 512, 512).data)
        } catch {
          /* Offline relief remains available. */
        }
      })
    )
    if (epoch === tileEpoch)
      notify(
        imagery.size
          ? 'NASA GIBS · Blue Marble · ' + imagery.size + '/' + near.size + ' tiles'
          : 'Imagery unavailable · offline relief'
      )
  }
  function render(
    ctx,
    w,
    h,
    state,
    yaw,
    dip,
    light,
    high = false,
    cloud = 0,
    ultra = false,
    quality = 1
  ) {
    if (!grid) return
    texture ??= Uint8Array.from({ length: 65536 }, (_, i) =>
      Math.floor(127.5 + 127.5 * Math.sin(i * 8434.843 + Math.sin(i * 38.27) * 43))
    )
    const W = high
        ? w
        : ultra
          ? Math.min(3840, Math.round(w * Math.min(2, devicePixelRatio || 1)))
          : Math.min(1920, Math.round(w * quality)),
      H = Math.round((h * W) / w),
      f = 0.84 * W
    if (!buf || buf.width !== W || buf.height !== H) {
      buf = document.createElement('canvas')
      buf.width = W
      buf.height = H
      px = buf.getContext('2d').createImageData(W, H)
    }
    const out = new Uint32Array(px.data.buffer),
      alt = state.alt,
      base = H * 0.43 + f * dip
    const ox = (180 + state.lon) * 6,
      oy = (90 + state.lat) * 6
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw),
      k = 6 / 111195,
      lonScale = k / Math.max(0.08, Math.cos(state.lat * rad))
    const agl = alt - ground(state.lat, state.lon)
    const depth = Math.min(1100000, Math.sqrt(2 * 6371000 * alt) + 215000),
      dark = Math.exp(-alt / 17000)
    const dawn = light === 'Dusk',
      night = light === 'Night',
      sun = night ? 0.19 : dawn ? 0.72 : 1
    const horizonR = night ? 33 : dawn ? 252 : 193,
      horizonG = night ? 45 : dawn ? 167 : 217,
      horizonB = night ? 68 : dawn ? 117 : 237
    for (let j = 0; j < H; j++) {
      const haze = Math.exp(-Math.abs(j - base - f * Math.sqrt((2 * alt) / 6371000)) / (W * 0.105)),
        mix = 1 - haze
      const r = 16 * dark * sun * mix + horizonR * haze,
        g = 83 * dark * sun * mix + horizonG * haze,
        b = (176 * dark * sun + 12) * mix + horizonB * haze
      out.fill(0xff000000 | (b << 16) | (g << 8) | r, j * W, (j + 1) * W)
    }
    if (night || alt > 29000)
      for (let i = 0; i < 310; i++) {
        const j = Math.floor(((i * 0.61803398875) % 1) * H)
        if (j < base - 25)
          out[j * W + ((((i * 757 + Math.floor(1e5 - yaw * f)) % W) + W) % W)] = 0xffa3938c
      }
    for (let i = 0; i < W; i++) {
      const ratio = (i - W * 0.5) / f,
        dx = (sin + ratio * cos) * lonScale,
        dy = (cos - ratio * sin) * k
      let top = H,
        nearR,
        nearG,
        nearB
      for (
        let d = Math.min(10, Math.max(0.15, agl * 0.28));
        d < depth && top > 0;
        d +=
          d < 120 && agl < 120
            ? Math.max(0.4, d * 0.11)
            : Math.max(high ? 12 : 42, Math.min(2400, d * (high || ultra ? 0.002 : 0.012)))
      ) {
        const x = ox + d * dx,
          y = oy + d * dy,
          v = height(x, y),
          z = Math.max(0, (v - 1) * 32)
        const j = Math.max(
          0,
          Math.round(base + f * ((alt - z) / d + (d * (1 + ratio * ratio)) / 12742000))
        )
        if (j >= top) continue
        const coverage = land(x, y, v),
          water = coverage < 0.5
        const slope = (v - height(x - 0.29, y + 0.29)) * 0.024
        const tint =
          noise(x * 19, y * 19) * 0.5 + noise(x * 5, y * 5) * 0.32 + noise(x * 60, y * 60) * 0.18
        const lat = Math.abs(y / 6 - 90),
          snow = Math.min(1, Math.max(0, (z + lat * 61 - 4280) / 610))
        const dry = Math.min(1, Math.max(0, 1 - Math.abs(lat - 26) / 10))
        const a = Math.max(0.45, Math.min(1.37, 0.86 + slope + tint * 0.14)) * sun
        const haze =
          Math.exp(-d / (52000 + alt * 3.5)) * Math.min(1, Math.max(0, (depth - d) / 90000))
        let r, g, b
        // Keep fractional shoreline coverage when blending land and water.
        // A hard threshold turned individual mask cells into visible stairs.
        const landMix = coverage * coverage * (3 - 2 * coverage)
        const stone = Math.min(1, z / 3100),
          t = 1 - snow
        const shallow = coverage * 2 + noise(x * 40, y * 40) * 0.28
        r =
          ((64 + stone * 62 + dry * 87) * t + snow * 231) * landMix +
          (11 + 7 * tint) * (1 - landMix)
        g =
          ((94 + stone * 17 + dry * 32) * t + snow * 238) * landMix +
          (50 + 21 * tint + shallow * 13) * (1 - landMix)
        b =
          ((67 + stone * 37 + dry * 12) * t + snow * 244) * landMix +
          (81 + 24 * tint + shallow * 9) * (1 - landMix)
        if (imagery.size) {
          const tx = x / 13.5,
            ty = (1080 - y) / 13.5,
            ix = Math.floor(tx),
            iy = Math.floor(ty)
          const img = imagery.get(160 * iy + (((ix % 160) + 160) % 160))
          if (img) {
            const ax = (tx - ix) * 511,
              ay = (ty - iy) * 511,
              q = 4 * (512 * Math.floor(ay) + Math.floor(ax)),
              fx = ax % 1,
              fy = ay % 1
            const sample = (i) =>
              (img[i] * (1 - fx) + img[i + 4] * fx) * (1 - fy) +
              (img[i + 2048] * (1 - fx) + img[i + 2052] * fx) * fy
            r = sample(q) * 1.21
            g = sample(q + 1) * 1.19
            b = sample(q + 2) * 1.14
          }
        }
        if (water && !imagery.size) {
          const shimmer =
            Math.pow(Math.max(0, Math.cos(yaw + ratio - 5.28)), 85) *
            (0.3 + noise(x * 610, y * 300))
          r += shimmer * 148 * (1 - landMix)
          g += shimmer * 121 * (1 - landMix)
          b += shimmer * 88 * (1 - landMix)
        }
        r = Math.min(255, r * a * haze + horizonR * (1 - haze))
        g = Math.min(255, g * a * haze + horizonG * (1 - haze))
        b = Math.min(255, b * a * haze + horizonB * (1 - haze))
        const color = 0xff000000 | (b << 16) | (g << 8) | r
        if (!water && d < 1200 && agl < 320 && !imagery.size) {
          // Procedural ground texture projected onto the local relief surface.
          for (let row = j; row < top; row++) {
            const depth = Math.min(1400, (Math.max(0.1, alt - z) * f) / Math.max(0.01, row - base))
            const east = (ox + depth * dx) * 18532,
              north = (oy + depth * dy) * 18532
            const u = east / 53,
              v = north / 76
            const field = Math.sin(Math.floor(u) * 43 + Math.floor(v) * 77)
            const road = Math.abs(u - Math.round(u)) < 0.018 || Math.abs(v - Math.round(v)) < 0.012
            const lightness =
              (0.21 * field + 0.13 * (noise(east * 0.24, north * 0.24) - 0.5)) * (1 - depth / 1400)
            const fade = road ? 0.31 * (1 - depth / 1400) : 0
            const tint = 1 + lightness - fade
            out[row * W + i] =
              0xff000000 |
              (Math.min(255, b * tint + fade * 147 * sun) << 16) |
              (Math.min(255, g * tint + fade * 155 * sun) << 8) |
              Math.min(255, r * tint + fade * 160 * sun)
          }
        } else if (top - j > 1 && top < H) {
          // A single march step may span many screen rows on steep rays.
          // Reconstruct color between consecutive samples instead of streaks.
          const count = top - j
          for (let row = j; row < top; row++) {
            const u = (row - j) / count
            out[row * W + i] =
              0xff000000 |
              ((b + (nearB - b) * u) << 16) |
              ((g + (nearG - g) * u) << 8) |
              (r + (nearR - r) * u)
          }
        } else for (let t = j; t < top; t++) out[t * W + i] = color
        nearR = r
        nearG = g
        nearB = b
        top = j
      }
    }
    // Procedural cloud layer. Cosmetic only, with no meteorological meaning.
    if (cloud && Math.abs(alt - 3100) > 60) {
      for (let j = 0; j < H; j++) {
        const distance = ((alt - 3100) * f) / (j - base)
        if (!(distance > 0 && distance < 160000)) continue
        const fade = Math.min(1, Math.abs(alt - 3100) / 650) * (1 - distance / 160000)
        const span = distance / (f * 5500)
        let u = state.lon * 15 + (distance * sin) / 5500 - W * 0.5 * cos * span + state.time * 0.001
        let v = state.lat * 15 + (distance * cos) / 5500 + W * 0.5 * sin * span
        for (let i = 0; i < W; i++, u += cos * span, v -= sin * span) {
          const f0 =
            noise(u, v) * 0.55 +
            noise(u * 2.8, v * 2.8) * 0.23 +
            noise(u * 7, v * 7) * 0.14 +
            noise(u * 17, v * 17) * 0.08
          if (f0 <= cloud) continue
          const alpha = Math.min(0.95, (f0 - cloud) * 4) * fade
          const tint = (alt < 3100 ? 167 : 206) * sun + sun * Math.min(48, (f0 - cloud) * 220)
          const k = j * W + i,
            c = out[k],
            r = (c & 255) * (1 - alpha) + alpha * tint,
            g = ((c >> 8) & 255) * (1 - alpha) + alpha * tint,
            b = ((c >> 16) & 255) * (1 - alpha) + alpha * Math.min(255, tint + 9)
          out[k] = 0xff000000 | (b << 16) | (g << 8) | r
        }
      }
    }
    buf.getContext('2d').putImageData(px, 0, 0)
    ctx.drawImage(buf, 0, 0, w, h)
    ctx.save()
    const angle = 5.28 - yaw
    if (!night && Math.cos(angle) > 0.6) {
      const sx = w * (0.5 + 0.84 * Math.tan(angle)),
        sy = ((base - W * (dawn ? 0.047 : 0.31)) * w) / W
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, w * 0.44)
      glow.addColorStop(0, '#fffff6')
      glow.addColorStop(0.023, '#fffde9')
      glow.addColorStop(0.035, '#fff4cdbb')
      glow.addColorStop(0.13, dawn ? '#ffb56977' : '#fff4df60')
      glow.addColorStop(1, '#ffdcb500')
      ctx.globalCompositeOperation = 'screen'
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, w, h)
    }
    ctx.globalCompositeOperation = 'source-over'
    const vignette = ctx.createRadialGradient(
      w / 2,
      h * 0.42,
      0,
      w / 2,
      h * 0.42,
      Math.hypot(w, h) * 0.59
    )
    vignette.addColorStop(0.36, '#06142500')
    vignette.addColorStop(1, '#06142568')
    ctx.fillStyle = vignette
    ctx.fillRect(0, 0, w, h)
    if (imagery.size) {
      ctx.fillStyle = '#fffd'
      ctx.font = Math.max(11, w / 220) + 'px system-ui'
      ctx.textAlign = 'right'
      ctx.fillText('NASA GIBS  /  Blue Marble', w - 16, h - 18)
    }
    ctx.restore()
  }
  return { images, clearImages, load, loadCoast, render, ground, inset, ready: () => !!grid }
})()

// Studio uses Earth for remote terrain, but only the vehicle library and
// World use the fleet, renderer and mission engines. Share concurrent loads.
// Keep each successful classic script on a retry to avoid redeclaring globals.
;(() => {
  const loads = new Map()
  function script(src) {
    if (!loads.has(src)) {
      const task = new Promise((resolve, reject) => {
        const el = document.createElement('script')
        el.src = src
        el.onload = resolve
        el.onerror = () => {
          loads.delete(src)
          el.remove()
          reject(Error('World is unavailable. Close and reopen to retry.'))
        }
        document.head.append(el)
      })
      loads.set(src, task)
    }
    return loads.get(src)
  }

  async function load() {
    if (globalThis.FTModules?.world) return script(globalThis.FTModules.world)
    await Promise.all(
      [
        'fleet.js?v=66',
        'render.js?v=66',
        'trainer.js?v=66',
        'envelope.js?v=66',
        'replay.js?v=66',
      ].map(script)
    )
    await script('world.js?v=66')
  }

  let turn = 0
  for (const id of ['worldOpen', 'worldCAD', 'fleetOpen']) {
    const button = document.getElementById(id)
    const launch = async () => {
      const request = ++turn
      if (document.readyState === 'loading')
        await new Promise((resolve) =>
          document.addEventListener('DOMContentLoaded', resolve, { once: true })
        )
      if (request !== turn) return
      const fleet = id === 'fleetOpen'
      const dialog = document.getElementById(fleet ? 'fleetBox' : 'worldLab')
      const notice = document.getElementById(fleet ? 'fleetTitle' : 'worldNotice')
      document.getElementById(fleet ? 'fleetClose' : 'worldClose').onclick = () => dialog.close()
      if (!dialog.open) dialog.showModal()
      notice.textContent = fleet ? 'Loading aircraft library…' : 'Loading World…'
      dialog.setAttribute('aria-busy', 'true')
      try {
        await load()
        if (request !== turn || !dialog.open) return
        // world.js takes ownership of all three buttons. Call the action once,
        // without a second click that would also rerun the navigation handlers.
        if (button.onclick === launch) throw Error('World could not start. Reload this page.')
        button.onclick()
      } catch (error) {
        if (request === turn) notice.textContent = error.message
      } finally {
        if (request === turn || !dialog.open) dialog.removeAttribute('aria-busy')
      }
    }
    button.onclick = launch
  }
})()
