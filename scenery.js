'use strict'
const Scenery = (() => {
  const size = 1024,
    mid = 511.5,
    lat = 43.707593504052944,
    lon = -110.7421875
  const cos = Math.cos((lat * Math.PI) / 180),
    m = (40075016.686 * cos) / 524288
  const dem = new Float32Array(size * size),
    shade = new Uint8ClampedArray(dem.length)
  const map = document.createElement('canvas'),
    screen = document.createElement('canvas')
  map.width = map.height = size
  const ctx = map.getContext('2d', { willReadFrequently: true }),
    c = screen.getContext('2d')
  let pixels,
    atlas,
    photo,
    aerial = true
  async function imagery() {
    const tiles = await Promise.all(
      [0, 1, 2, 3].map(async (i) => {
        const tile = new Image()
        tile.src = 'data/ortho' + i + '.webp?v=26'
        await tile.decode()
        return tile
      })
    )
    const sheet = document.createElement('canvas')
    sheet.width = sheet.height = 4096
    const brush = sheet.getContext('2d')
    tiles.forEach((tile, i) => brush.drawImage(tile, (i % 2) * 2048, (i >> 1) * 2048))
    photo = brush.getImageData(0, 0, 4096, 4096).data
    atlas = sheet
    dirty = true
  }
  let detailed = false,
    pending,
    photos
  function showPhotos() {
    photos ??= imagery().catch(() => console.warn('Using shaded relief'))
  }
  function detail() {
    if (!pending) {
      pending = new Promise((resolve, reject) => {
        if (typeof reliefPNG !== 'undefined') return resolve()
        const script = document.createElement('script')
        script.src = 'data/tetons.js?v=26'
        script.onload = resolve
        script.onerror = () => {
          script.remove()
          reject(Error('Full terrain unavailable. Try again.'))
        }
        document.head.append(script)
      })
        .then(() => load(true))
        .then(() => {
          detailed = true
          dirty = true
        })
        .catch((e) => {
          pending = null
          throw e
        })
    }
    return Promise.all([pending, Earth.load().catch(() => null)])
  }
  async function load(full = false) {
    const img = new Image()
    img.src = full ? reliefPNG : overviewPNG
    await img.decode()
    if (full) ctx.drawImage(img, 0, 0)
    else {
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(img, 0, 0, 128, 128, 0, 0, 1024, 1024)
      ctx.drawImage(img, 0, 128, 192, 192, 464, 496, 192, 192)
    }
    const frame = ctx.getImageData(0, 0, size, size),
      a = frame.data
    for (let i = 0; i < dem.length; i++) dem[i] = 256 * a[4 * i] + a[4 * i + 1]
    if (!full) {
      // Interpolate decoded heights, keeping the original samples along the tour.
      const small = dem.slice()
      const at = (x, y) => small[8 * (x + 1024 * y)]
      for (let y = 0; y < size; y++) {
        const b = Math.max(0, Math.min(126.9999, (y - 3.5) / 8)),
          j = Math.floor(b),
          v = b - j
        for (let x = 0; x < size; x++) {
          if (x >= 464 && x < 656 && y >= 496 && y < 688) continue
          const a = Math.max(0, Math.min(126.9999, (x - 3.5) / 8)),
            i = Math.floor(a),
            u = a - i
          dem[x + 1024 * y] =
            (1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) +
            v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1))
        }
      }
    }
    for (let y = 0; y < size; y++) {
      let ridge = 0
      for (let x = 0; x < size; x++) {
        const i = y * size + x,
          z = dem[i]
        const dx = ((dem[i + 1] || z) - (dem[i - 1] || z)) / (2 * m)
        const dy = ((dem[i + size] || z) - (dem[i - size] || z)) / (2 * m)
        const light = (dx + 0.55 * dy + 0.45) / Math.sqrt(1 + dx * dx + dy * dy)
        const snow = Math.max(0, Math.min(1, (z - 3000) / 500 - 0.35 * Math.abs(dx)))
        const value = 43 + 110 * Math.max(-0.22, light) + snow * 66 - (z < ridge ? 24 : 0)
        ridge = Math.max(ridge - m * 0.45, z)
        shade[i] = Math.min(248, value)
        const v = shade[i] * 0.83 + (z % 100 < 5 ? 24 : 0)
        a[4 * i] = a[4 * i + 1] = a[4 * i + 2] = v
      }
    }
    ctx.putImageData(frame, 0, 0)
  }
  const geo = (s) => [lon + s.x / (111319.4908 * cos), lat + s.y / 111319.4908, s.h]
  function sample(x, y) {
    if (x < 0 || y < 0 || x >= 1023 || y >= 1023) return NaN
    const i = (y | 0) * size + (x | 0),
      a = x % 1,
      b = y % 1
    return (
      (dem[i] * (1 - a) + dem[i + 1] * a) * (1 - b) +
      (dem[i + size] * (1 - a) + dem[i + size + 1] * a) * b
    )
  }
  function outside(s) {
    return Math.max(Math.abs(s.x), Math.abs(s.y)) > mid * m
  }
  function ground(s) {
    const u = mid + s.x / m,
      v = mid - s.y / m
    if (u >= 0 && v >= 0 && u < 1023 && v < 1023) return sample(u, v)
    if (!Earth.ready() || !Number.isFinite(s.x) || !Number.isFinite(s.y)) return NaN
    const [east, north] = geo(s)
    const f = Math.min(1, (Math.max(0, -u, -v, u - 1023, v - 1023) * m) / 4500)
    return (
      sample(Math.min(1022.999, Math.max(0, u)), Math.min(1022.999, Math.max(0, v))) * (1 - f) +
      Earth.ground(north, east) * f
    )
  }
  // Front-to-back height-field projection with a separate horizon for each ray.
  // quality below 1 renders fewer columns and rows and scales the result up. The flight loop
  // lowers it while the picture is moving and restores it when the picture is still.
  function landscape(ctx, w, h, s, yaw, pitch, quality = 1) {
    if (outside(s) && Earth.ready()) {
      const [lon, lat] = geo(s)
      return Earth.render(
        ctx,
        w,
        h,
        { lat, lon, alt: s.h, time: s.t },
        yaw,
        pitch,
        'Day',
        w === 3840
      )
    }
    const W = w === 3840 ? w : Math.round(Math.min(w, 1280) * quality),
      H = Math.round((h * W) / w)
    if (!pixels || W !== screen.width || H !== screen.height) {
      screen.width = W
      screen.height = H
      pixels = c.createImageData(W, H)
    }
    const a = new Uint32Array(pixels.data.buffer),
      focus = W * 0.87,
      horizon = H * 0.5 + pitch * focus
    // A reduced picture has wider pixels, so its rays can take longer steps. The far step
    // stays near one terrain cell so ridge lines hold their shape.
    const coarse = 1 / Math.min(1, quality),
      far = W === 3840 ? 15 : Math.min(42 * coarse, 60)
    const sx = mid + s.x / m,
      sy = mid - s.y / m,
      sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    for (let j = 0; j < H; j++) {
      const v = Math.floor(120 + 100 * Math.exp(-Math.max(0, horizon - j) / (0.22 * W)))
      const f = Math.exp(-Math.max(0, horizon - j) / (0.125 * W))
      const sky = (255 << 24) | ((159 + 86 * f) << 16) | ((104 + 130 * f) << 8) | (53 + 172 * f) | 0
      a.fill(aerial ? sky : (255 << 24) | (v * 65793), j * W, (j + 1) * W)
    }
    for (let x = 0; x < W; x++) {
      const r = (x - W / 2) / focus,
        dx = (sin + r * cos) / m,
        dy = (-cos + r * sin) / m
      let top = H,
        prev = 5,
        prevY = 1e10
      for (let z = 5; z < 46000 && top > 0; z += Math.min(far, (4 + z * 0.006) * coarse)) {
        const u = sx + dx * z,
          v = sy + dy * z
        if (u < 0 || v < 0 || u >= 1023 || v >= 1023) break
        const i = (v | 0) * 1024 + (u | 0),
          f = u % 1,
          g = v % 1
        const height =
          (dem[i] * (1 - f) + dem[i + 1] * f) * (1 - g) +
          (dem[i + 1024] * (1 - f) + dem[i + 1025] * f) * g
        const y = Math.max(0, Math.round(horizon + ((s.h - height) * focus) / z))
        if (y >= top) {
          prev = z
          prevY = y
          continue
        }
        const light =
          (shade[i] * (1 - f) + shade[i + 1] * f) * (1 - g) +
          (shade[i + 1024] * (1 - f) + shade[i + 1025] * f) * g
        const fog = z / (z + 14000),
          tone = Math.round(light * (1 - fog) + 210 * fog)
        const color = (255 << 24) | (tone * 65793)
        if (aerial && photo) {
          const haze = 1 - Math.exp(-z / 20800),
            gain = (0.83 + light * 0.003) * (1 - haze)
          // Map coordinates stay positive inside the terrain, so | 0 is a floor.
          const back = (z - prev) / (prevY - y),
            add = haze * 199,
            addG = haze * 218,
            addB = haze * 239
          for (let j = y; j < top; j++) {
            const d = z - back * (j - y)
            const k = 4 * ((((sy + dy * d + 0.5) * 4) | 0) * 4096 + (((sx + dx * d + 0.5) * 4) | 0))
            const R = Math.min(255, photo[k] * gain + add) | 0
            const G = Math.min(255, photo[k + 1] * gain + addG) | 0
            const B = Math.min(255, photo[k + 2] * gain + addB) | 0
            a[j * W + x] = (255 << 24) | (B << 16) | (G << 8) | R
          }
        } else for (let j = y; j < top; j++) a[j * W + x] = color
        prev = z
        prevY = y
        top = y
      }
    }
    c.putImageData(pixels, 0, 0)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(screen, 0, 0, w, h)
  }
  function plan(ctx, w, h, s, rows, scale) {
    if (outside(s) && Earth.ready()) {
      const [lon, lat] = geo(s)
      ctx.fillStyle = '#16212b'
      ctx.fillRect(0, 0, w, h)
      const factor = scale / 450
      for (let i = 0; i < w; i += 5)
        for (let j = 0; j < h; j += 5) {
          const [x, y] = geo({ x: s.x + (i - w / 2) / factor, y: s.y + (h / 2 - j) / factor })
          const value = Math.min(190, Earth.ground(y, x) / 24)
          ctx.fillStyle = 'rgb(' + value + ',' + (value + 22) + ',' + (value + 27) + ')'
          ctx.fillRect(i, j, 5, 5)
        }
      ctx.strokeStyle = '#fff'
      ctx.beginPath()
      for (const r of rows) ctx.lineTo(w / 2 + (r.x - s.x) * factor, h / 2 - (r.y - s.y) * factor)
      ctx.stroke()
      ctx.fillStyle = 'white'
      ctx.beginPath()
      ctx.arc(w / 2, h / 2, 5, 0, Math.PI * 2)
      ctx.fill()
      return
    }
    const k = (Math.max(w, h) * scale) / 1024
    const x = w / 2 - (mid + s.x / m) * k,
      y = h / 2 - (mid - s.y / m) * k
    ctx.fillStyle = '#111'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(aerial && atlas ? atlas : map, x, y, 1024 * k, 1024 * k)
    ctx.strokeStyle = '#ffffff38'
    ctx.lineWidth = 1
    const dist = scale > 5 ? 1000 : 5000
    for (let i = -28000; i <= 28000; i += dist) {
      const a = w / 2 + ((i - s.x) / m) * k,
        b = h / 2 - ((i - s.y) / m) * k
      ctx.beginPath()
      ctx.moveTo(a, 0)
      ctx.lineTo(a, h)
      ctx.moveTo(0, b)
      ctx.lineTo(w, b)
      ctx.stroke()
    }
    ctx.beginPath()
    for (const r of rows) ctx.lineTo(w / 2 + ((r.x - s.x) / m) * k, h / 2 - ((r.y - s.y) / m) * k)
    ctx.strokeStyle = 'black'
    ctx.lineWidth = 5
    ctx.stroke()
    ctx.strokeStyle = 'white'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.save()
    ctx.translate(w / 2, h / 2)
    ctx.rotate(s.psi)
    ctx.beginPath()
    ctx.moveTo(0, -17)
    ctx.lineTo(11, 13)
    ctx.lineTo(0, 7)
    ctx.lineTo(-11, 13)
    ctx.closePath()
    ctx.fillStyle = 'white'
    ctx.strokeStyle = 'black'
    ctx.stroke()
    ctx.fill()
    ctx.restore()
    ctx.fillStyle = 'white'
    ctx.font = '12px monospace'
    ctx.fillText('N ↑   GRID ' + dist / 1000 + ' km', 22, 59)
  }
  return {
    detail,
    showPhotos,
    detailed: () => detailed,
    toggle: () => (aerial = !aerial),
    available: () => aerial && !!photo,
    load,
    ground,
    outside,
    landscape,
    plan,
    geo,
  }
})()
