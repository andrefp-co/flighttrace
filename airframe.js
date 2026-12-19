'use strict'
// Body axes in metres. Each surface patch carries analytic or averaged normals.
const Airframe = (() => {
  const { sin, cos, PI } = Math
  const parts = ['Fuselage', 'Canopy', 'Wings', 'Tailplane', 'Fin', 'Propeller']
  const sub = (a, b) => a.map((x, i) => x - b[i])
  const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x]
  const unit = (a) => {
    const l = Math.hypot(...a) || 1
    return a.map((x) => x / l)
  }
  const stations = [
    [-4.38, 0.008, 0.02, 0.36],
    [-4.24, 0.09, 0.115, 0.35],
    [-3.65, 0.16, 0.19, 0.29],
    [-2.65, 0.245, 0.26, 0.2],
    [-1.72, 0.36, 0.37, 0.12],
    [-1, 0.49, 0.46, 0.085],
    [-0.45, 0.556, 0.513, 0.04],
    [0.25, 0.58, 0.55, 0.01],
    [1, 0.558, 0.54, 0],
    [1.55, 0.51, 0.5, 0],
    [1.59, 0.507, 0.494, 0],
    [2.04, 0.48, 0.45, 0],
    [2.29, 0.446, 0.41, 0.01],
    [2.4, 0.385, 0.36, 0.015],
    [2.44, 0.18, 0.18, 0.01],
  ]
  const touring = new WeakMap()
  function mesh(p) {
    const faces = []
    let part = 0
    function patch(grid, paint, wrap = false) {
      const N = grid.length,
        M = grid[0].length
      const normals = grid.map((row, i) =>
        row.map((pt, j) => {
          const along = sub(grid[Math.min(i + 1, N - 1)][j], grid[Math.max(0, i - 1)][j])
          const around = sub(
            row[wrap ? (j + 1) % M : Math.min(j + 1, M - 1)],
            row[wrap ? (j + M - 1) % M : Math.max(j - 1, 0)]
          )
          return unit(cross(along, around))
        })
      )
      for (let i = 0; i < N - 1; i++)
        for (let j = 0; j < (wrap ? M : M - 1); j++) {
          const k = (j + 1) % M
          faces.push({
            part,
            color: paint(i, j),
            v: [grid[i][j], grid[i + 1][j], grid[i + 1][k], grid[i][k]],
            n: [normals[i][j], normals[i + 1][j], normals[i + 1][k], normals[i][k]],
          })
        }
    }
    function tube(rings, paint, segments = 40) {
      patch(
        rings.map(([y, r, h, z]) =>
          Array.from({ length: segments }, (_, j) => {
            const t = (j * 2 * PI) / segments
            return [r * cos(t), y, z + h * sin(t)]
          })
        ),
        paint,
        true
      )
    }
    tube(p.stations || stations, (i, j) =>
      i === 9
        ? 85
        : i === 12 && (j === 1 || j === 18 || j === 19 || j === 0)
          ? 20
          : [0, 19, 39, 20].includes(j) && i < 12
            ? 32
            : [37, 22].includes(j) && i < 12
              ? 75
              : j > 20
                ? 163
                : 231
    )
    // Twin recessed cowl openings, with a dark lip and inset face.
    if (!p.stations)
      for (const sign of [-1, 1]) {
        const rim = [
          [2.335, 1.12],
          [2.41, 1.04],
          [2.422, 0.86],
          [2.42, 0.01],
        ]
        patch(
          rim.map(([y, r]) =>
            Array.from({ length: 18 }, (_, i) => {
              const t = (2 * Math.PI * i) / 18
              return [
                sign * (0.286 + 0.084 * r * cos(t)),
                y - 0.02 * cos(t),
                0.105 + 0.068 * r * sin(t),
              ]
            })
          ),
          (i) => [183, 73, 13][i],
          true
        )
        for (const y of [1.68, 1.79, 1.9, 2.01]) {
          patch(
            [0, 0.024].map((z) =>
              [0, 0.045, 0.18, 0.21].map((v) => [
                sign * (0.53 - 0.07 * (y - 1.6) - 0.24 * v * v * 4),
                y + z + 0.25 * v,
                0.09 + v,
              ])
            ),
            () => 46
          )
        }
      }
    part = 1
    tube(
      [
        [-1.48, 0.04, 0.03, 0.51],
        [-1.24, 0.225, 0.115, 0.508],
        [-0.85, 0.35, 0.235, 0.49],
        [-0.36, 0.42, 0.346, 0.485],
        [-0.31, 0.427, 0.355, 0.485],
        [0.12, 0.46, 0.42, 0.47],
        [0.45, 0.46, 0.435, 0.465],
        [0.49, 0.46, 0.433, 0.465],
        [0.82, 0.436, 0.384, 0.45],
        [1.16, 0.369, 0.278, 0.44],
        [1.49, 0.28, 0.102, 0.43],
        [1.62, 0.08, 0.03, 0.43],
      ],
      (i, j) => ([3, 6, 10].includes(i) || j === 0 || j === 19 ? 165 : -1)
    )
    for (const sign of [-1, 1]) {
      function panel(id, span, root, taper, sweep, front, base, rise, vertical = false) {
        part = id
        const cuts = [
          0, 0.07, 0.12, 0.19, 0.43, 0.435, 0.58, 0.585, 0.77, 0.79, 0.81, 0.88, 0.94, 0.946, 0.98,
          1,
        ]
        const profile = [
          0, 0.009, 0.03, 0.08, 0.15, 0.26, 0.39, 0.52, 0.65, 0.72, 0.725, 0.84, 0.97, 1,
        ]
        const surfaces = []
        for (const side of [-1, 1]) {
          const surface = cuts.map((f) =>
            profile.map((u) => {
              const chord = root * (1 - f * (1 - taper))
              const thick =
                5 *
                (id === 2 ? (p.thickness ?? 12) / 100 : 0.095) *
                (0.2969 * Math.sqrt(u) -
                  0.126 * u -
                  0.3516 * u * u +
                  0.2843 * u ** 3 -
                  0.1036 * u ** 4)
              const y = front - span * f * Math.tan((sweep * PI) / 180) - chord * u
              const z = chord * (side * thick + (id === 2 ? 0.045 * u * (1 - u) : 0))
              return vertical ? [z, y, base + span * f] : [sign * span * f, y, base + f * rise + z]
            })
          )
          surfaces.push(surface)
          patch(surface, (i, j) => {
            if (j === 9 || ((i === 4 || i === 6 || i === 12) && j > 9)) return 86
            if (id === 4) return i > 9 || i === 8 ? 32 : j > 9 ? 170 : 221
            if (id === 2 && (i === 8 || i === 10 || i >= 13)) return 35
            return j > 9 ? 196 : 228
          })
        }
        patch(
          surfaces.map((grid) => grid.at(-1).map((v) => v.slice())),
          () => 94
        )
      }
      panel(
        2,
        p.span / 2,
        p.root,
        p.taper,
        p.sweep,
        1.05,
        -0.21,
        (p.span / 2) * Math.tan(((p.dihedral ?? 4) * PI) / 180)
      )
      panel(3, (p.tailSpan ?? 3.7) / 2, 1.04, 0.45, 16, -2.94, 0.35, 0.09)
      if (sign === 1) panel(4, 1.55, 1.61, 0.28, 36, -2.62, 0.28, 0, true)
    }
    part = 5
    tube(
      [
        [2.41, 0.24, 0.24, 0],
        [2.49, 0.245, 0.245, 0],
        [2.55, 0.185, 0.185, 0],
        [2.68, 0.14, 0.14, 0],
        [2.79, 0.06, 0.06, 0],
        [2.81, 0.001, 0.001, 0],
      ],
      (i) => (i === 0 ? 20 : 205),
      24
    )
    for (let blade = 0; blade < 3; blade++) {
      const t = (blade * 2 * PI) / 3 + 0.3
      patch(
        [0.15, 0.36, 0.61, 0.87, 0.93, 0.97].map((r) =>
          [-1, 0, 1].map((side) => {
            const u = side * (r > 0.93 ? 0.033 : 0.067) + r * r * 0.065
            return [r * cos(t) - u * sin(t), 2.51 + side * 0.025, r * sin(t) + u * cos(t)]
          })
        ),
        (i) => (i === 3 ? 235 : 38)
      )
    }
    // Keep cosmetic material coordinates out of exported geometry and CAD.
    if (!p.stations)
      touring.set(faces, {
        span: p.span / 2,
        root: p.root,
        taper: p.taper,
        sweep: Math.tan((p.sweep * PI) / 180),
      })
    return faces
  }

  let markings
  function livery() {
    if (markings) return markings
    const word = document.getElementById('swPrint'),
      badge = document.getElementById('swEmblem')
    if (!word?.naturalWidth || !badge?.naturalWidth) return null
    const sheet = document.createElement('canvas')
    sheet.width = 256
    sheet.height = 192
    const pen = sheet.getContext('2d')
    pen.drawImage(word, 0, 0, 256, 51)
    pen.drawImage(badge, 0, 56, 116, 133)
    // A blocked or cross-origin image must never prevent a local replay.
    try {
      markings = pen.getImageData(0, 0, 256, 192).data
    } catch {
      markings = new Uint8ClampedArray(256 * 192 * 4)
    }
    return markings
  }

  // Compile a stable list of shared vertices only for our own touring mesh.
  // The row data and flight pose change per frame, while topology, material
  // coordinates and root occlusion stay fixed until a new mesh is built.
  function prepareFlight(faces, model) {
    const seen = new Map(),
      vertices = [],
      panels = []
    for (const f of faces) {
      const corners = []
      for (let i = 0; i < 4; i++) {
        const p = f.v[i]
        let point = seen.get(p)
        if (!point) {
          let u = p[1],
            v = p[2],
            ao = 1
          if (f.part === 2) {
            const x = Math.abs(p[0])
            u = x / model.span
            v = (1.05 - model.sweep * x - p[1]) / (model.root * (1 - (1 - model.taper) * u))
            ao = 1 - 0.53 * Math.exp(-Math.abs(x - 0.45) * 4.6)
          } else if (f.part === 3) ao = 1 - 0.36 * Math.exp(-Math.abs(p[0]) * 4.7)
          else if (f.part === 0) {
            const under = Math.max(0, Math.abs(p[1] - 0.12) - 0.72)
            ao = 1 - 0.36 * Math.exp(-under * 5 - Math.abs(p[2] + 0.12) * 6)
          }
          point = {
            p,
            n: f.n[i],
            ao,
            spin: f.part === 5,
            screen: [0, 0, 0, 0, u, v, p[0]],
            light: 0,
            highlight: 0,
            glass: 0,
          }
          seen.set(p, point)
          vertices.push(point)
        }
        corners.push(point)
      }
      panels.push({ corners, part: f.part, tone: f.color })
    }
    return (model.compiled = { vertices, panels })
  }

  // Subpixel sampling and per-pixel depth keep intersecting surfaces correctly occluded.
  let buffer, pixels, depth, raw, ids, used
  function draw(ctx, faces, cx, cy, scale, az, el, bank = 0, pitch = 0, options = {}) {
    const view = options.viewport,
      w = view ? ctx.canvas.width : ctx.canvas.clientWidth || ctx.canvas.width,
      h = view ? ctx.canvas.height : ctx.canvas.clientHeight || ctx.canvas.height
    if (!w || !h || !faces) return
    const factor =
      w === 3840
        ? 1
        : Math.min(
            options.cad ? 2.7 : 2,
            (options.cad ? 2560 : 1920) / w,
            (options.cad ? 1800 : 1440) / h
          )
    // A drawing may contain four views on a large sheet. Reuse a buffer the size
    // of one view, retaining the sheet's pixel grid and two spare pixels per edge.
    const fullW = Math.ceil(w * factor),
      fullH = Math.ceil(h * factor),
      kx = w / fullW,
      ky = h / fullH,
      offsetX = view ? Math.floor(view.x / kx) - 2 : 0,
      offsetY = view ? Math.floor(view.y / ky) - 2 : 0,
      W = view ? Math.ceil(view.w / kx) + 5 : fullW,
      H = view ? Math.ceil(view.h / ky) + 5 : fullH
    if (!buffer) buffer = document.createElement('canvas')
    const b = buffer.getContext('2d')
    if (buffer.width !== W || buffer.height !== H || !pixels) {
      buffer.width = W
      buffer.height = H
      pixels = b.createImageData(W, H)
      depth = new Float32Array(W * H)
      ids = new Uint16Array(W * H)
      raw = new Uint32Array(pixels.data.buffer)
      depth.fill(Infinity)
      used = null
    }
    // Only the rectangle the last frame drew into needs clearing, and only the rectangle this
    // frame draws into needs copying to the screen. The model rarely fills the whole view.
    if (used) {
      const [x0, y0, x1, y1] = used
      for (let y = y0; y <= y1; y++) {
        const from = y * W + x0,
          to = y * W + x1 + 1
        raw.fill(0, from, to)
        ids.fill(0, from, to)
        depth.fill(Infinity, from, to)
      }
    }
    let left = W,
      up = H,
      right = -1,
      down = -1
    const cb = cos(bank),
      sb = sin(bank),
      cp = cos(pitch),
      sp = sin(pitch),
      ca = cos(az),
      sa = sin(az),
      ce = cos(el),
      se = sin(el)
    const spn = sin(options.phase || 0),
      cpn = cos(options.phase || 0)
    function rotate([x, y, z], prop) {
      if (prop) [x, z] = [x * cpn - z * spn, z * cpn + x * spn]
      const a = cb * x + sb * z,
        b = -sb * x + cb * z
      const u = y * cp - b * sp,
        v = y * sp + b * cp,
        d = u * ca + a * sa
      return [a * ca - u * sa, d * se + v * ce, d * ce - v * se]
    }
    const dusk = options.lighting === 'Dusk',
      night = options.lighting === 'Night'
    const touringModel =
      options.aerial && options.phase != null && !options.cad ? touring.get(faces) : null
    const stamp = touringModel ? livery() : null
    function triangle(A, B, C, id, glass) {
      const [ax, ay, az, al] = A,
        [bx, by, bz, bl] = B,
        [cx, cy, cz, cl] = C
      const minX = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        maxX = Math.min(W - 1, Math.floor(Math.max(ax, bx, cx)))
      const minY = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
        maxY = Math.min(H - 1, Math.floor(Math.max(ay, by, cy)))
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
      if (Math.abs(det) < 1e-7) return
      if (minX <= maxX && minY <= maxY) {
        if (minX < left) left = minX
        if (maxX > right) right = maxX
        if (minY < up) up = minY
        if (maxY > down) down = maxY
      }
      const ux = (cy - ay) / det,
        vx = (ay - by) / det
      const wx = ux + vx,
        span = maxX - minX
      for (let y = minY; y <= maxY; y++) {
        const u0 = (minX - ax) * ux - ((y - ay) * (cx - ax)) / det,
          v0 = (minX - ax) * vx + ((y - ay) * (bx - ax)) / det
        // Solve the three edge conditions for this row, so only the covered run is visited
        // instead of the whole bounding box. Long thin faces are mostly empty box.
        let lo = 0,
          hi = span
        if (ux > 0) lo = Math.max(lo, (-0.00001 - u0) / ux)
        else if (ux < 0) hi = Math.min(hi, (-0.00001 - u0) / ux)
        else if (u0 < -0.00001) continue
        if (vx > 0) lo = Math.max(lo, (-0.00001 - v0) / vx)
        else if (vx < 0) hi = Math.min(hi, (-0.00001 - v0) / vx)
        else if (v0 < -0.00001) continue
        if (wx > 0) hi = Math.min(hi, (1.00001 - u0 - v0) / wx)
        else if (wx < 0) lo = Math.max(lo, (1.00001 - u0 - v0) / wx)
        else if (u0 + v0 > 1.00001) continue
        // One spare pixel each side; the exact test below still decides.
        const first = Math.max(0, Math.ceil(lo) - 1),
          end = minX + Math.min(span, Math.floor(hi) + 1)
        let u = u0 + first * ux,
          v = v0 + first * vx
        for (let x = minX + first; x <= end; x++, u += ux, v += vx) {
          if (u < -0.00001 || v < -0.00001 || u + v > 1.00001) continue
          const i = y * W + x,
            z = az + u * (bz - az) + v * (cz - az)
          if (z >= depth[i]) continue
          depth[i] = z
          ids[i] = id + 1
          const value = Math.min(255, Math.max(0, al + u * (bl - al) + v * (cl - al))) | 0
          if (options.board) {
            const rgb =
              id === 0
                ? [0.12, 0.51, 0.38]
                : id > options.board
                  ? [1.28, 1, 0.51]
                  : id === 1
                    ? [0.25, 0.27, 0.31]
                    : [0.56, 0.65, 0.73]
            raw[i] =
              0xff000000 |
              (Math.min(255, value * rgb[2]) << 16) |
              (Math.min(255, value * rgb[1]) << 8) |
              Math.min(255, value * rgb[0])
          } else if (touringModel) {
            // Sample livery and panel markings in local model coordinates so
            // they turn with each surface and respect the depth buffer.
            let tint = value,
              amber = false
            const U = A[4] + u * (B[4] - A[4]) + v * (C[4] - A[4])
            const V = A[5] + u * (B[5] - A[5]) + v * (C[5] - A[5])
            if (id === 2) {
              if (U > 0.77 && U < 0.79) amber = true
              if (V < 0.042) tint *= 0.78
              if (Math.abs(V - 0.14) < 0.004 || Math.abs(V - 0.72) < 0.005) tint *= 0.52
              if (V > 0.14 && (U * 8) % 1 < 0.016) tint *= 0.77
              if (U > 0.985 && V < 0.19) {
                raw[i] = A[6] < 0 ? 0xff5151e7 : 0xff83ce43
                continue
              }
            } else if (id === 4) {
              tint = 24 + 0.12 * value
              if (V > 1.52 && V < 1.59) amber = true
              if (stamp) {
                const du = 0.5 + ((U + 3.735) * (A[6] > 0 ? 1 : -1)) / 0.59,
                  dv = (1.37 - V) / 0.68
                if (du >= 0 && du < 1 && dv >= 0 && dv < 1)
                  tint += stamp[4 * ((56 + ((dv * 133) | 0)) * 256 + ((du * 116) | 0)) + 3] * 0.78
              }
            } else if (id === 0) {
              if (V > 0.07 && V < 0.096 && U < 1.5 && U > -1.24) amber = true
              if (stamp) {
                const du = 0.5 + ((U + 1.595) * (A[6] > 0 ? 1 : -1)) / 1.03,
                  dv = (0.42 - V) / 0.206
                if (du >= 0 && du < 1 && dv >= 0 && dv < 1)
                  tint *= 1 - 0.0033 * stamp[4 * (((dv * 51) | 0) * 256 + ((du * 256) | 0)) + 3]
              }
            }
            const cool = glass ? Math.min(1, (255 - value) / 110) : Math.max(0, 1 - tint / 158)
            const warm = Math.max(0, (tint - 148) / 107)
            const R = amber ? 228 : Math.max(0, tint - (glass ? 11 : 2) * cool + 4 * warm)
            const G = amber ? 157 : tint + (glass ? 10 : 3) * cool + warm
            const blue = amber ? 68 : tint + (glass ? 20 : 10) * cool - 5 * warm
            raw[i] =
              0xff000000 | (Math.min(255, blue) << 16) | (Math.min(255, G) << 8) | Math.min(255, R)
          } else if (options.aerial) {
            const blue = Math.min(255, value + (glass ? 27 : Math.max(0, 9 - value * 0.06))) | 0
            const green = Math.min(255, value + (glass ? 13 : 1))
            const warmth = dusk ? Math.max(0, value - 95) * 0.23 : 0
            raw[i] =
              0xff000000 |
              ((night ? blue * 0.55 : blue - warmth) << 16) |
              ((night ? green * 0.39 : green - warmth * 0.4) << 8) |
              Math.min(255, night ? value * 0.32 : value + warmth * 0.55)
          } else raw[i] = 0xff000000 | (value * 65793)
        }
      }
    }
    if (touringModel) {
      const compiled = touringModel.compiled || prepareFlight(faces, touringModel)
      const center = options.center || [0, 0, 0]
      for (const vertex of compiled.vertices) {
        const { p, n, screen, spin, ao } = vertex
        const [px, py, pz] = rotate([p[0] - center[0], p[1] - center[1], p[2] - center[2]], spin)
        const k = (scale * factor) / Math.max(0.35, 1 + pz * 0.027)
        screen[0] = cx * factor + px * k
        screen[1] = cy * factor - py * k
        screen[2] = pz
        let [x, y, z] = rotate(n, spin)
        if (z > 0) {
          x = -x
          y = -y
          z = -z
        }
        const sun = Math.max(0, -0.42 * x + 0.77 * y - 0.48 * z)
        const glint = Math.pow(Math.max(0, -0.245 * x + 0.448 * y - 0.86 * z), 68)
        const reflection = -2 * y * z
        const rim = (1 + z) ** 4
        const horizon = Math.exp(-Math.abs(reflection - 0.15) * 11)
        const reflectionBand = Math.exp(-((reflection - 0.62) ** 2) * 100) * Math.max(0, 0.52 - x)
        vertex.light = (0.32 + 0.56 * sun + 0.145 * y) * ao
        vertex.highlight = (61 * glint + 19 * rim + 15 * reflectionBand + 9 * horizon) * ao
        vertex.glass =
          32 +
          22 * Math.tanh(11 * (reflection - 0.15)) +
          45 * horizon +
          74 * rim +
          165 * glint +
          70 * reflectionBand
      }
      for (const { corners, part, tone } of compiled.panels) {
        for (const q of corners) q.screen[3] = tone < 0 ? q.glass : tone * q.light + q.highlight
        const a = corners[0].screen,
          b = corners[1].screen,
          c = corners[2].screen,
          d = corners[3].screen
        triangle(a, b, c, part, tone < 0)
        triangle(a, c, d, part, tone < 0)
      }
    } else {
      const projected = new Map(),
        normal = new Map()
      for (const f of faces) {
        const id = f.id ?? f.part
        if (options.hidden?.has(id)) continue
        const q = []
        for (let i = 0; i < 4; i++) {
          const v = f.v[i],
            n = f.n[i]
          let point = projected.get(v),
            light = normal.get(n)
          if (!point) {
            const shift = options.explode
              ? [
                  [0, 0, 0],
                  [0, 0, 1.15],
                  [Math.sign(v[0] || f.v[1][0]) * 1.13, 0, -0.55],
                  [0, -1, -0.6],
                  [0, -1, 1.1],
                  [0, 1.1, 0],
                ][f.part] || [0, 0, 0.5]
              : null
            let rel = options.center ? v.map((a, j) => a - options.center[j]) : v
            if (f.spin && options.phase) {
              const [px, , pz] = f.spin
              const x = v[0] - px,
                z = v[2] - pz
              rel = [rel[0] - x + x * cpn - z * spn, rel[1], rel[2] - z + z * cpn + x * spn]
            }
            const [x, y, z] = rotate(
              shift ? rel.map((a, j) => a + shift[j]) : rel,
              f.part === 5 && f.id == null
            )
            const k =
              (scale * factor) /
              (options.ortho ? 1 : Math.max(0.35, 1 + z * (options.perspective ?? 0.027)))
            point = [cx * factor + x * k - offsetX, cy * factor - y * k - offsetY, z]
            projected.set(v, point)
          }
          if (!light) {
            let [x, y, z] = rotate(n, f.part === 5 && (f.id == null || f.spin))
            if (z > 0) {
              x = -x
              y = -y
              z = -z
            }
            const sun = Math.max(0, -0.42 * x + 0.77 * y - 0.48 * z)
            const glint = Math.pow(Math.max(0, -0.25 * x + 0.45 * y - 0.857 * z), 42)
            const reflection = -2 * y * z,
              env = Math.tanh(14 * (reflection - 0.17))
            const strip =
              80 * Math.exp(-Math.pow((reflection - 0.64) * 16, 2)) * Math.max(0, 0.6 - x)
            const rim = 24 * (1 + z) ** 3
            light = [
              0.38 + 0.6 * sun + 0.12 * y,
              glint * 84 + rim + strip * 0.22,
              46 + env * 29 + rim * 2 + glint * 180 + strip,
            ]
            normal.set(n, light)
          }
          q.push([...point, f.color < 0 ? light[2] : f.color * light[0] + light[1]])
        }
        const pickId = options.boardPart === id && f.chip != null ? 1024 + f.chip : id
        triangle(q[0], q[1], q[2], pickId, f.color < 0)
        triangle(q[0], q[2], q[3], pickId, f.color < 0)
      }
    }
    if (options.pick || options.drafting) {
      const selected = options.selected + 1
      for (let i = W; i < raw.length - W; i++) {
        const id = ids[i]
        if (!id) continue
        const edge =
          ids[i - 1] !== id || ids[i + 1] !== id || ids[i - W] !== id || ids[i + W] !== id
        const val = raw[i] & 255
        if (options.drafting && id !== selected && !(options.boardPart >= 0 && id >= 1025)) {
          const crease =
            Math.abs(depth[i + 1] - depth[i]) + Math.abs(depth[i + W] - depth[i]) > 5 / scale
          const m = Math.round(94 + val * 0.56)
          raw[i] = edge || crease ? 0xff393429 : 0xff000000 | ((m - 12) << 16) | ((m - 3) << 8) | m
          continue
        }
        // Charcoal outline and warm selection tint, in ABGR order.
        if (options.boardPart >= 0 && id >= 1025)
          raw[i] = edge
            ? 0xff242424
            : id === 1025 + options.boardChip
              ? 0xff7fc8f0
              : options.boardTrace?.has(id - 1025)
                ? 0xffacc689
                : 0xff504c47
        else if (id === selected && edge) raw[i] = 0xff242424
        else if (id === selected)
          raw[i] =
            0xff000000 |
            (Math.min(255, val * 0.8 + 15) << 16) |
            (Math.min(255, val * 0.8 + 31) << 8) |
            ((val * 0.8 + 44) | 0)
        else if (edge) raw[i] = 0xff000000 | (((val * 0.56) | 0) * 65793)
        else if (
          depth[i] - Math.min(depth[i - 1], depth[i + 1], depth[i - W], depth[i + W]) >
          3 / scale
        )
          raw[i] = 0xff000000 | (((val * 0.68) | 0) * 65793)
      }
      options.pick?.(ids.slice(), W, H)
    }
    used = right < left ? null : [left, up, right, down]
    if (!used) return
    // Two spare pixels on each side keep the smoothed edge identical to a full copy.
    const x0 = Math.max(0, left - 2),
      y0 = Math.max(0, up - 2),
      bw = Math.min(W, right + 3) - x0,
      bh = Math.min(H, down + 3) - y0
    b.putImageData(pixels, 0, 0, x0, y0, bw, bh)
    ctx.save()
    ctx.imageSmoothingQuality = 'high'
    if (options.shadow) {
      ctx.shadowColor = '#0009'
      ctx.shadowBlur = 24
      ctx.shadowOffsetY = 26
    }
    ctx.drawImage(
      buffer,
      x0,
      y0,
      bw,
      bh,
      (x0 + offsetX) * kx,
      (y0 + offsetY) * ky,
      bw * kx,
      bh * ky
    )
    ctx.restore()
  }
  function obj(faces) {
    let n = 1,
      lines = ['# SWORT concept surface, metres. X right, Y forward, Z up.']
    let active = -1
    for (const { part, v, id, label } of faces) {
      if (active !== (id ?? part)) {
        active = id ?? part
        lines.push('g ' + (label || parts[part]).replace(/[^a-z0-9_-]/gi, '_'))
      }
      const poly = v[2] === v[3] ? v.slice(0, 3) : v
      for (const p of poly) lines.push('v ' + p.join(' '))
      lines.push('f ' + poly.map(() => n++).join(' '))
    }
    return lines.join('\n')
  }
  return { mesh, draw, obj, parts, stations }
})()
if (typeof module !== 'undefined') module.exports = Airframe
