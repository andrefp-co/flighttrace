'use strict'
const Scenery = (() => {
  const size = 1024,
    mid = 511.5,
    lat = 43.707593504052944,
    lon = -110.7421875
  const cos = Math.cos((lat * Math.PI) / 180),
    m = (40075016.686 * cos) / 524288
  let dem, shade, preview
  const map = document.createElement('canvas'),
    screen = document.createElement('canvas')
  const ctx = map.getContext('2d', { willReadFrequently: true }),
    c = screen.getContext('2d')
  let pixels,
    atlas,
    photo,
    aerial = true,
    demVersion = 0,
    photoVersion = 0
  async function imagery() {
    const tiles = await Promise.all(
      [0, 1, 2, 3].map(async (i) => {
        const tile = new Image()
        tile.src = 'data/ortho' + i + '.webp?v=64'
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
    photoVersion++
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
        script.src = 'data/tetons.js?v=64'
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
    if (!full) {
      // Drawing only queries the flight corridor. Decode its exact elevations
      // now and defer the million-pixel relief map until a view needs it.
      map.width = map.height = 192
      ctx.drawImage(img, 0, 128, 192, 192, 0, 0, 192, 192)
      const heights = new Uint16Array(192 * 192)
      const rgba = ctx.getImageData(0, 0, 192, 192).data
      for (let i = 0; i < heights.length; i++) heights[i] = 256 * rgba[4 * i] + rgba[4 * i + 1]
      preview = { img, heights }
      return
    }
    relief(img, true)
  }
  function expandPreview() {
    if (preview) relief(preview.img, false)
  }
  function relief(img, full) {
    dem ??= new Float32Array(size * size)
    shade ??= new Uint8ClampedArray(dem.length)
    if (map.width !== size) map.width = map.height = size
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
    preview = null
    demVersion++
  }
  const geo = (s) => [lon + s.x / (111319.4908 * cos), lat + s.y / 111319.4908, s.h]
  function sample(x, y) {
    if (x < 0 || y < 0 || x >= 1023 || y >= 1023) return NaN
    // Use the inset only when all four interpolation samples lie inside it.
    if (preview && (x < 464 || x >= 655 || y < 496 || y >= 687)) expandPreview()
    const grid = preview ? preview.heights : dem,
      stride = preview ? 192 : size,
      i = preview ? ((y | 0) - 496) * stride + (x | 0) - 464 : (y | 0) * stride + (x | 0),
      a = x % 1,
      b = y % 1
    return (
      (grid[i] * (1 - a) + grid[i + 1] * a) * (1 - b) +
      (grid[i + stride] * (1 - a) + grid[i + stride + 1] * a) * b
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

  // Illustrative high clouds for the local replay. Neither the atmospheric
  // model nor the elevation samples depend on the visual layer.
  // Generate one seamless tile on demand and share it between both renderers.
  let cloudMap
  function clouds() {
    if (cloudMap) return cloudMap
    let seed = 613
    const heights = new Float32Array(512 * 512)
    for (let cells = 4, amp = 0.52; cells <= 256; cells *= 2, amp *= 0.56) {
      const grid = new Float32Array(cells * cells)
      for (let i = 0; i < grid.length; i++) {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
        grid[i] = seed / 4294967296
      }
      const step = cells / 512
      for (let y = 0; y < 512; y++) {
        const j = (y * step) | 0,
          a = j * cells,
          b = ((j + 1) % cells) * cells
        let t = y * step - j
        t *= t * (3 - 2 * t)
        for (let x = 0; x < 512; x++) {
          const i = (x * step) | 0,
            k = (i + 1) % cells
          let u = x * step - i
          u *= u * (3 - 2 * u)
          heights[y * 512 + x] +=
            amp *
            ((1 - t) * (grid[a + i] + u * (grid[a + k] - grid[a + i])) +
              t * (grid[b + i] + u * (grid[b + k] - grid[b + i])))
        }
      }
    }
    // Store opacity and a sun-facing light estimate in RG. The second sample
    // follows the westward light used by the terrain slope shader.
    const tile = new Uint8ClampedArray(512 * 512 * 2)
    for (let i = 0; i < heights.length; i++) {
      const h = heights[i],
        x = i & 511,
        y = i >>> 9
      const near = heights[((y - 2) & 511) * 512 + ((x - 4) & 511)]
      const far = heights[((y - 6) & 511) * 512 + ((x - 11) & 511)]
      tile[2 * i] = (h - 0.575) * 1450
      tile[2 * i + 1] = 148 + 660 * (h - near) + 365 * (h - far) - 640 * Math.max(0, h - 0.685)
    }
    return (cloudMap = tile)
  }
  const layer = 6150,
    period = 22400
  function skyRow(a, row, w, above, focus, s, sin, cos) {
    const rise = Math.max(0, above),
      haze = Math.exp(-rise / (0.145 * w))
    const r = 45 + 184 * haze,
      g = 91 + 143 * haze,
      b = 132 + 106 * haze
    const distance = rise > 0 ? ((layer - s.h) * focus) / rise : Infinity
    if (distance <= 0 || distance >= 118000) {
      a.fill(0xff000000 | (b << 16) | (g << 8) | r, row, row + w)
      return
    }
    const tile = clouds(),
      scale = 512 / period,
      span = (distance / focus) * scale
    const dx = cos * span,
      dy = -sin * span
    let u = (s.x + sin * distance + (s.t || 0) * 8) * scale - w * 0.5 * dx + 4096
    let v = (s.y + cos * distance) * scale - w * 0.5 * dy + 4096
    const extinction = (0.88 * (1 - distance / 118000) * Math.min(1, (layer - s.h) / 1400)) / 255
    for (let x = 0; x < w; x++, u += dx, v += dy) {
      const i = (((v | 0) & 511) * 512 + ((u | 0) & 511)) * 2
      const mix = tile[i] * extinction,
        sun = tile[i + 1]
      a[row + x] =
        0xff000000 |
        ((b + mix * (211 + 0.17 * sun - b)) << 16) |
        ((g + mix * (183 + 0.28 * sun - g)) << 8) |
        (r + mix * (166 + 0.34 * sun - r))
    }
  }
  // Reuse the march and atmospheric attenuation for every column and frame.
  // The altitude samples and interpolation are unchanged.
  let march
  function distances(coarse, far) {
    if (march?.coarse === coarse && march.far === far) return march
    const range = [],
      fade = [],
      fog = []
    for (let z = 5; z < 46000; z += Math.min(far, (4 + z * 0.006) * coarse)) {
      range.push(z)
      fade.push(1 - Math.exp(-z / 26400 - (z / 32300) ** 2))
      fog.push(z / (z + 14000))
    }
    return (march = { coarse, far, range, fade, fog })
  }

  // Graphics card path. The same projection as the software renderer below, drawn as a mesh:
  // one 64 by 64 cell patch reused for every visible block of the height field. The software
  // renderer remains the fallback when WebGL 2 is missing, software-emulated or lost.
  const blocks = 64,
    kx = 0.87
  let gl,
    glState = 'untried',
    glCanvas,
    trial
  const shaders = {
    land: [
      `#version 300 es
      layout(location=0) in vec2 cell;
      uniform sampler2D dem;
      uniform vec2 origin, eye, fwd;
      uniform vec4 lens; // metres per cell, eye height, vertical scale, vertical shift
      out vec3 at;
      void main() {
        vec2 g = min(origin + cell, vec2(1023.0));
        float height = texelFetch(dem, ivec2(g), 0).r;
        vec2 rel = (g - eye) * lens.x;
        float z = dot(rel, fwd), side = dot(rel, vec2(-fwd.y, fwd.x));
        at = vec3(g, z);
        gl_Position = vec4(side * ${2 * kx}, z * lens.w + (height - lens.y) * lens.z,
          (z * 46005.0 - 460000.0) / 45995.0, z);
      }`,
      `#version 300 es
      precision highp float;
      uniform sampler2D shade, photo;
      uniform float aerial;
      in vec3 at;
      out vec4 color;
      void main() {
        vec2 uv = (at.xy + 0.5) / 1024.0;
        float light = texture(shade, uv).r * 255.0, z = at.z;
        if (aerial > 0.5) {
          float haze = 1.0 - exp(-z / 26400.0 - z*z / (32300.0*32300.0)), gain = (0.63 + light * 0.0046) * (1.0 - haze);
          color = vec4(min(vec3(1.0), texture(photo, uv, -0.6).rgb * gain + haze * vec3(202.0, 217.0, 229.0) / 255.0), 1.0);
        } else {
          float fog = z / (z + 14000.0);
          color = vec4(vec3(light * (1.0 - fog) + 210.0 * fog) / 255.0, 1.0);
        }
      }`,
    ],
    sky: [
      `#version 300 es
      void main() {
        gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4.0 - 1.0, 1.0, 1.0);
      }`,
      `#version 300 es
      precision highp float;
      uniform vec3 view; // horizon row from the top, picture width, picture height
      uniform float aerial;
      uniform sampler2D clouds;
      uniform vec4 layer;
      uniform vec2 axis;
      out vec4 color;
      void main() {
        float above=max(0.0,view.x-(view.z-gl_FragCoord.y));
        if(aerial<0.5){
          float grey=floor(120.0+100.0*exp(-above/(0.22*view.y)))/255.0;
          color=vec4(vec3(grey),1.0);
          return;
        }
        float haze=exp(-above/(.145*view.y));
        vec3 sky=vec3(45.,91.,132.)+vec3(184.,143.,106.)*haze;
        float d=layer.z*.87*view.y/max(.001,above);
        if(d>0.&&d<118000.){
          float side=(gl_FragCoord.x-.5*view.y)/(.87*view.y);
          vec2 pos=layer.xy+d*(axis+side*vec2(axis.y,-axis.x));
          vec2 sampleRG=texture(clouds,pos/layer.w).rg;
          float opacity=.88*(1.-d/118000.)*min(1.,layer.z/1400.)*sampleRG.x;
          vec3 light=vec3(166.,183.,211.)+vec3(.34,.28,.17)*sampleRG.y*255.;
          sky=mix(sky,light,opacity);
        }
        color=vec4(sky/255.,1.);
      }`,
    ],
  }
  function program(vs, fs) {
    const p = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const sh = gl.createShader(type)
      gl.shaderSource(sh, source)
      gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh))
      gl.attachShader(p, sh)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p))
    const uniforms = {}
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name
      uniforms[name] = gl.getUniformLocation(p, name)
    }
    return { p, u: uniforms }
  }
  // force skips the check that refuses software-emulated WebGL. Tests use it.
  function startGPU(force) {
    try {
      glCanvas = document.createElement('canvas')
      gl = glCanvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: true,
        failIfMajorPerformanceCaveat: !force,
      })
      if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) throw Error('No suitable WebGL 2')
      // Browsers do not reliably refuse software-emulated WebGL, which is far slower than the
      // software renderer here. Check the renderer name as well, and time the first frames.
      const info = gl.getExtension('WEBGL_debug_renderer_info'),
        name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
      if (!force && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name))
        throw Error('Software WebGL')
      trial = force ? null : { frames: 0, slow: 0 }
      const side = blocks + 1,
        cells = new Uint8Array(side * side * 2),
        index = new Uint16Array(blocks * blocks * 6)
      for (let i = 0; i < side * side; i++) cells.set([i % side, (i / side) | 0], i * 2)
      for (let y = 0, n = 0; y < blocks; y++)
        for (let x = 0; x < blocks; x++) {
          const a = y * side + x
          index.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], n)
          n += 6
        }
      gl.bindVertexArray(gl.createVertexArray())
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, cells, gl.STATIC_DRAW)
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 2, gl.UNSIGNED_BYTE, false, 0, 0)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
      const texture = (unit, filter) => {
        const t = gl.createTexture()
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, t)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
        gl.texParameteri(
          gl.TEXTURE_2D,
          gl.TEXTURE_MAG_FILTER,
          filter === gl.NEAREST ? filter : gl.LINEAR
        )
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
        return t
      }
      texture(0, gl.NEAREST)
      texture(1, gl.LINEAR)
      texture(2, gl.LINEAR_MIPMAP_LINEAR)
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic')
      if (sharp)
        gl.texParameterf(
          gl.TEXTURE_2D,
          sharp.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT))
        )
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      texture(3, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RG8,
        512,
        512,
        0,
        gl.RG,
        gl.UNSIGNED_BYTE,
        new Uint8Array(clouds().buffer)
      )
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.land = program(...shaders.land)
      gl.sky = program(...shaders.sky)
      gl.seen = [-1, 0]
      glCanvas.addEventListener('webglcontextlost', () => {
        glState = 'lost'
        dirty = true
      })
      glState = 'ready'
    } catch (e) {
      glState = 'off'
      gl = null
    }
    return glState === 'ready'
  }
  function drawGPU(ctx, w, h, s, yaw, pitch, quality) {
    const d = w === 3840 ? 1 : Math.min(2, window.devicePixelRatio || 1) * quality,
      W = Math.round(w * d),
      H = Math.round(h * d)
    if (glCanvas.width !== W || glCanvas.height !== H) {
      glCanvas.width = W
      glCanvas.height = H
    }
    if (gl.seen[0] !== demVersion) {
      gl.activeTexture(gl.TEXTURE0)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, size, size, 0, gl.RED, gl.FLOAT, dem)
      gl.activeTexture(gl.TEXTURE1)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R8,
        size,
        size,
        0,
        gl.RED,
        gl.UNSIGNED_BYTE,
        new Uint8Array(shade.buffer)
      )
      gl.seen[0] = demVersion
    }
    if (gl.seen[1] !== photoVersion) {
      gl.activeTexture(gl.TEXTURE2)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, atlas)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.seen[1] = photoVersion
    }
    const photos = aerial && photo ? 1 : 0,
      sx = mid + s.x / m,
      sy = mid - s.y / m,
      fx = Math.sin(yaw),
      fy = -Math.cos(yaw),
      aspect = W / H
    gl.viewport(0, 0, W, H)
    gl.disable(gl.DEPTH_TEST)
    gl.depthMask(false)
    gl.useProgram(gl.sky.p)
    gl.uniform3f(gl.sky.u.view, H * 0.5 + pitch * kx * W, W, H)
    gl.uniform1i(gl.sky.u.clouds, 3)
    gl.uniform4f(gl.sky.u.layer, s.x + (s.t || 0) * 8, s.y, layer - s.h, period)
    gl.uniform2f(gl.sky.u.axis, fx, -fy)
    gl.uniform1f(gl.sky.u.aerial, aerial ? 1 : 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.useProgram(gl.land.p)
    gl.uniform1i(gl.land.u.dem, 0)
    gl.uniform1i(gl.land.u.shade, 1)
    gl.uniform1i(gl.land.u.photo, 2)
    gl.uniform1f(gl.land.u.aerial, photos)
    gl.uniform2f(gl.land.u.eye, sx, sy)
    gl.uniform2f(gl.land.u.fwd, fx, fy)
    gl.uniform4f(gl.land.u.lens, m, s.h, 2 * kx * aspect, -2 * pitch * kx * aspect)
    // Skip blocks that lie wholly behind the eye or outside the side edges of the picture.
    const edge = 0.5 / kx
    for (let by = 0; by < size; by += blocks)
      for (let bx = 0; bx < size; bx += blocks) {
        let behind = 0,
          left = 0,
          right = 0
        for (let c = 0; c < 4; c++) {
          const rx = (bx + (c & 1) * blocks - sx) * m,
            ry = (by + (c >> 1) * blocks - sy) * m,
            z = rx * fx + ry * fy,
            side = -rx * fy + ry * fx
          if (z < 5) behind++
          if (side < -edge * z) left++
          if (side > edge * z) right++
        }
        if (behind === 4 || ((left === 4 || right === 4) && !behind)) continue
        gl.uniform2f(gl.land.u.origin, bx, by)
        gl.drawElements(gl.TRIANGLES, blocks * blocks * 6, gl.UNSIGNED_SHORT, 0)
      }
    ctx.drawImage(glCanvas, 0, 0, w, h)
  }
  // Front-to-back height-field projection with a separate horizon for each ray.
  // quality below 1 renders fewer columns and rows and scales the result up. The flight loop
  // lowers it while the picture is moving and restores it when the picture is still.
  let regionalCoast
  function landscape(ctx, w, h, s, yaw, pitch, quality = 1) {
    if (outside(s) && Earth.ready()) {
      // Local Flight and instrument views never need the global shoreline.
      regionalCoast ??= Earth.loadCoast().then(() => {
        dirty = true
      })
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
    expandPreview()
    if (glState === 'untried') startGPU(false)
    if (glState === 'ready')
      try {
        const began = performance.now()
        drawGPU(ctx, w, h, s, yaw, pitch, quality)
        if (trial && w !== 3840) {
          // The first frame uploads textures, so it does not count. A read of one pixel
          // makes the timing include the drawing itself.
          if (trial.frames++ > 0) {
            ctx.getImageData(0, 0, 1, 1)
            if (performance.now() - began > 50) trial.slow++
          }
          if (trial.slow >= 3) throw Error('Slow WebGL')
          if (trial.frames > 12) trial = null
        }
        return
      } catch (e) {
        // Any failure on the graphics card path falls back to the software renderer for good.
        glState = 'off'
        console.warn('Using the software terrain renderer')
      }
    const W =
        w === 3840
          ? w
          : Math.max(
              1,
              Math.round(
                Math.min(
                  w * (quality === 1 ? Math.min(2, window.devicePixelRatio || 1) : 1),
                  quality === 1 ? 1920 : 1280
                ) * quality
              )
            ),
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
      if (aerial) skyRow(a, j * W, W, horizon - j, focus, s, sin, cos)
      else {
        const v = Math.floor(120 + 100 * Math.exp(-Math.max(0, horizon - j) / (0.22 * W)))
        a.fill((255 << 24) | (v * 65793), j * W, (j + 1) * W)
      }
    }
    const { range, fade, fog } = distances(coarse, far)
    for (let x = 0; x < W; x++) {
      const r = (x - W / 2) / focus,
        dx = (sin + r * cos) / m,
        dy = (-cos + r * sin) / m
      let top = H,
        prev = 5,
        prevY = 1e10
      for (let n = 0; n < range.length && top > 0; n++) {
        const z = range[n]
        const u = sx + dx * z,
          v = sy + dy * z
        if (u < 0 || v < 0 || u >= 1023 || v >= 1023) break
        const i = (v | 0) * 1024 + (u | 0),
          f = u - (u | 0),
          g = v - (v | 0)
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
        if (aerial && photo) {
          const haze = fade[n],
            gain = (0.63 + light * 0.0046) * (1 - haze)
          // Map coordinates stay positive inside the terrain, so | 0 is a floor.
          const back = (z - prev) / (prevY - y),
            add = haze * 202,
            addG = haze * 217,
            addB = haze * 229
          for (let j = y; j < top; j++) {
            const d = z - back * (j - y)
            const k = 4 * ((((sy + dy * d + 0.5) * 4) | 0) * 4096 + (((sx + dx * d + 0.5) * 4) | 0))
            const R = Math.min(255, photo[k] * gain + add) | 0
            const G = Math.min(255, photo[k + 1] * gain + addG) | 0
            const B = Math.min(255, photo[k + 2] * gain + addB) | 0
            a[j * W + x] = (255 << 24) | (B << 16) | (G << 8) | R
          }
        } else {
          const tone = Math.round(light * (1 - fog[n]) + 210 * fog[n])
          const color = (255 << 24) | (tone * 65793)
          for (let j = y; j < top; j++) a[j * W + x] = color
        }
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
    expandPreview()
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
    gpu: () => glState,
    forceGPU: (on) => (on ? startGPU(true) : ((glState = 'off'), false)),
    load,
    ground,
    outside,
    landscape,
    plan,
    geo,
  }
})()
