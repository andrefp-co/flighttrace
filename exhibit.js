'use strict'
// Orthographic reference viewer. Use the same mesh as the Fleet editor, with
// depth-tested shading so windows, wings and nacelles stay on their own surfaces.
;(() => {
  const canvas = document.getElementById('aircraft')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let model,
    parts,
    saved,
    waitingProject,
    animation,
    visible = false
  let mesh, image, depth, pixels
  // Reuse the original transparent SWORT marks from the header as paint masks.
  function mask(selector, w, h) {
    const logo = document.querySelector(selector)
    if (!logo) return null
    const stamp = document.createElement('canvas')
    stamp.width = w
    stamp.height = h
    const brush = stamp.getContext('2d', { willReadFrequently: true })
    let alpha
    function read() {
      try {
        brush.drawImage(logo, 0, 0, w, h)
        alpha = brush.getImageData(0, 0, w, h).data
      } catch {
        // Local file previews can restrict access to image pixels.
      }
    }
    if (logo.naturalWidth) read()
    else
      logo.addEventListener(
        'load',
        () => {
          read()
          queue()
        },
        { once: true }
      )
    return (x, y) =>
      alpha && x >= 0 && x < 1 && y >= 0 && y < 1
        ? alpha[4 * (Math.floor(x * w) + Math.floor(y * h) * w) + 3] / 255
        : 0
  }
  let emblem, wordmark

  const shell = 1,
    wing = 2,
    fin = 3,
    cowl = 4,
    inlet = 5,
    glass = 6
  function surface(name) {
    if (model.kind !== 'transport') return 0
    if (name.startsWith('Pressure shell')) return shell
    if (/swept wing|horizontal tail/.test(name)) return wing
    if (name === 'Vertical stabilizer') return fin
    if (name.endsWith('fan cowl')) return cowl
    if (name.endsWith('inlet and exhaust')) return inlet
    if (name.endsWith('glazing')) return glass
    return 0
  }

  function prepare({ name, shape }) {
    const { points: p, index, tone } = shape
    const type = surface(name)
    const n = new Float32Array(p.length)
    const count = p.length / 3
    const chord = new Float32Array(count)
    // Fleet generates its airfoils as rings of 24 samples in cosine spacing.
    if (type === wing || type === fin)
      for (let i = 0; i < count; i++) chord[i] = (1 - Math.cos((i * Math.PI) / 12)) * 0.5
    let volume = 0
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i] * 3,
        b = index[i + 1] * 3,
        c = index[i + 2] * 3
      const x = p[b] - p[a],
        y = p[b + 1] - p[a + 1],
        z = p[b + 2] - p[a + 2]
      const u = p[c] - p[a],
        v = p[c + 1] - p[a + 1],
        w = p[c + 2] - p[a + 2]
      const nx = y * w - z * v,
        ny = z * u - x * w,
        nz = x * v - y * u
      volume += nx * p[a] + ny * p[a + 1] + nz * p[a + 2]
      const inv = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)
      for (let j = i; j < i + 3; j++) {
        const k = index[j] * 3
        n[k] += nx * inv
        n[k + 1] += ny * inv
        n[k + 2] += nz * inv
      }
    }
    for (let i = 0; i < n.length; i += 3) {
      const inv = 1 / (Math.hypot(n[i], n[i + 1], n[i + 2]) || 1)
      n[i] *= inv
      n[i + 1] *= inv
      n[i + 2] *= inv
    }
    return {
      p,
      index,
      n,
      type,
      tone,
      colors: shape.colors,
      // Mirrored surfaces have opposite windings. Only the closed reference
      // solids are safe to cull, never arbitrary user geometry or open glass.
      winding: model.kind === 'transport' && tone >= 0 ? Math.sign(volume) : 0,
      chord,
      x: new Float32Array(count),
      y: new Float32Array(count),
      z: new Float32Array(count),
      front: new Float32Array(count),
      back: new Float32Array(count),
    }
  }
  let yaw = 1.03,
    tilt = 0.64,
    mode = 0,
    grip,
    selected = 'iso',
    frame = 0,
    dirty = true
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const partsLabel = document.getElementById('exhibitCaption')
  const n = document.getElementById('exhibitNote')
  const picker = document.getElementById('previewModel')
  const scope = document.getElementById('previewScope')
  const pose = document.getElementById('poseValue')
  for (const [i, ref] of Fleet.models.entries()) picker.append(new Option(ref.name, String(i)))
  function load(key) {
    const local = key === 'saved'
    model = local ? saved : Fleet.models[+key]
    parts = local ? model.parts : Fleet.make(+key, false)
    mesh = null
    picker.value = key
    document.getElementById('modelName').textContent = model.name
    scope.textContent = local ? 'Saved assembly' : 'Reference model'
    partsLabel.href = local ? 'index.html#cad' : 'index.html?vehicle=' + key + '#fleet'
    partsLabel.textContent = local ? 'Open CAD' : 'Open in Fleet'
    partsLabel.setAttribute(
      'aria-label',
      (local ? 'Edit assembly in CAD' : 'Preview in Fleet') + ' · ' + model.name
    )
    const dimension = (v) => v.toFixed(v >= 2 ? 2 : 3) + ' m'
    n.textContent =
      (local
        ? model.size.map(dimension).join(' × ')
        : dimension(model.span) + ' span / ' + dimension(model.length) + ' length') +
      ' / ' +
      parts.length +
      ' parts'
    canvas.setAttribute(
      'aria-label',
      model.name + '. ' + n.textContent + '. Drag or use arrow keys to orbit.'
    )
    activate('iso', false)
  }
  picker.onchange = () => load(picker.value)
  // Keep the saved assembly separate from the sizing studies. Reuse the CAD
  // transforms, including the assembly orientation and scales. Oversize
  // assemblies stay in CAD, where the editor has a dedicated mesh renderer.
  globalThis.FlightExhibit = {
    showSaved(project) {
      const design = project?.workspace?.design
      if (!Array.isArray(design?.parts) || !design.params || saved) return
      if (!visible) {
        waitingProject = project
        return
      }
      try {
        const visible = design.parts.filter((p) => !p.hidden)
        if (
          !visible.length ||
          visible.length > 125 ||
          visible.reduce((n, p) => n + (p.shape?.index?.length || 0), 0) > 48000
        )
          return
        const built = Assembly.build(visible, design.params)
        if (!built.faces.length || built.faces.length > 16000) return
        const size = Assembly.bounds(built.faces).size
        if (!size.every(Number.isFinite)) return
        const meshes = built.components.map(({ part, mesh }) => {
          const shape = { points: [], index: [], colors: [], tone: part.shape?.tone ?? 204 }
          const ids = new Map()
          for (const { v, color = shape.tone } of mesh) {
            const [a, b, c, d] = v.map((q) => {
              if (!ids.has(q)) {
                ids.set(q, shape.points.length / 3)
                shape.points.push(...q)
              }
              return ids.get(q)
            })
            shape.index.push(a, b, c)
            shape.colors.push(color)
            if (d !== undefined && c !== d) {
              shape.index.push(a, c, d)
              shape.colors.push(color)
            }
          }
          return { name: part.name, shape }
        })
        saved = {
          parts: meshes,
          size,
          name: String(project.workspace.name || 'My assembly').slice(0, 80),
        }
        picker.prepend(new Option(saved.name, 'saved'))
        load('saved')
      } catch {
        // Preview is optional. Project review and the CAD editor flag invalid input.
        saved = null
        picker.querySelector('option[value="saved"]')?.remove()
        load('1')
      }
    },
  }
  // Directional key light, broad overhead reflection, cool bounced light.
  function light(up, dot, facing, half) {
    return (
      0.48 +
      0.18 * up +
      0.39 * Math.max(0, dot) +
      0.085 * (1 - facing) ** 3 +
      0.285 * Math.max(0, half) ** 27
    )
  }
  function project(w, h) {
    const ca = Math.cos(yaw),
      sa = Math.sin(yaw),
      ce = Math.cos(tilt),
      se = Math.sin(tilt)
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity
    const hx = sa * ce - 0.35,
      hy = ca * ce + 0.25,
      hz = se + 0.9
    const inv = 1 / (Math.hypot(hx, hy, hz) || 1)
    for (const { p, n, x, y, z, front, back } of mesh) {
      for (let j = 0, i = 0; i < p.length; j++, i += 3) {
        const v = p[i] * sa + p[i + 1] * ca
        x[j] = p[i] * ca - p[i + 1] * sa
        y[j] = v * se - p[i + 2] * ce
        z[j] = v * ce + p[i + 2] * se
        left = Math.min(left, x[j])
        right = Math.max(right, x[j])
        top = Math.min(top, y[j])
        bottom = Math.max(bottom, y[j])
        const dot = -0.35 * n[i] + 0.25 * n[i + 1] + 0.9 * n[i + 2]
        const facing = Math.abs((n[i] * sa + n[i + 1] * ca) * ce + n[i + 2] * se)
        const half = (n[i] * hx + n[i + 1] * hy + n[i + 2] * hz) * inv
        front[j] = light(n[i + 2], dot, facing, half)
        back[j] = light(-n[i + 2], -dot, facing, -half)
      }
    }
    const scale = Math.min(
      (0.94 * w) / Math.max(right - left, 1e-8),
      (0.91 * h) / Math.max(bottom - top, 1e-8)
    )
    for (const { x, y } of mesh) {
      for (let i = 0; i < x.length; i++) {
        x[i] = (x[i] - (right + left) * 0.5) * scale + w * 0.5
        y[i] = (y[i] - (bottom + top) * 0.5) * scale + h * 0.5
      }
    }
    return scale
  }

  // Livery and panel lines are illustrative finishes on the reference models.
  // All dimensions are in metres from the same datums used by Fleet.
  function finish(type, base, x, s, z, u, line) {
    const a = Math.abs(x),
      f = model.intake
    let color = base
    if (type === glass) {
      color = 7 + base * 32 + (s < 5 ? 26 * Math.max(0, z - 5.2) : 0)
    } else if (type === shell) {
      const aft = model.length - s
      const belt = z - 4.82 + 0.032 * Math.max(0, 6 - s) ** 2 - 0.024 * Math.max(0, 16 - aft) ** 2
      if (belt < 0) color *= 0.4
      else if (belt < 0.105) return 0xff569ed9
      else if (z > 6 && s < 20 && wordmark)
        color *= 1 - 0.86 * wordmark(x > 0 ? (s - 10.9) / 7.4 : (18.3 - s) / 7.4, (7.55 - z) / 1.36)
      if (z > 4.9 && z < 6.97) {
        const door = Math.min(Math.abs(s - 9.8), Math.abs(s - f - 0.6), Math.abs(aft - 19))
        if (Math.abs(door - 0.48) < line || (door < 0.48 && Math.abs(z - 5.93) > 1.03 - line))
          color *= 0.54
      }
      if (Math.abs(s - 1.02) < line || Math.abs(aft - 13) < line || Math.abs(s - 7.4) < line)
        color *= 0.82
      if (s > f + 1 && s < f + 14 && z < 6.1)
        color *= 0.68 + 0.32 * Math.min(1, Math.abs(z - 4.2) * 0.55)
    } else if (type === fin) {
      const aft = model.length - s
      color = 22 + base * 0.52
      if (z > model.height - 0.36) return 0xff569ed9
      if (emblem)
        color += 175 * emblem(x > 0 ? (5.85 - aft) / 3.22 : (aft - 2.63) / 3.22, (13.8 - z) / 3.68)
      if (Math.abs(u - 0.79) < 0.008) color *= 0.5
    } else if (type === wing) {
      const seam = line / Math.max(1.9, 9 - a * 0.28)
      if (u < 0.125) color *= 1.06
      if (u > 0.68) color *= 1.08
      if (
        Math.abs(u - 0.68) < seam ||
        Math.abs(u - 0.125) < seam ||
        Math.abs(u - 0.84) < seam ||
        ((u > 0.68 || u < 0.125) && Math.abs((a % 2.68) - 1.34) < line)
      )
        color *= 0.72
      color *= 0.6 + 0.4 * Math.min(1, Math.abs(a - 2.65) * 0.28)
      if (a > 28.6) color *= 0.32
      if (a > 29.72) return 0xff569ed9
    } else if (type === cowl) {
      const r = s - f
      if (r < 0.43 || r > 4.96) color *= 0.67
      if (z > 3 && r > 1.6) color *= 1 - 0.35 * Math.min(1, (z - 3) * (r - 1.6) * 0.32)
      if (Math.abs(r - 2.15) < line || Math.abs(r - 0.43) < line) color *= 0.6
    } else if (type === inlet && s < f + 0.1) {
      const dx = a - model.engineOffset,
        dz = z - 2.87
      const radius = Math.sqrt(dx * dx + dz * dz)
      color = 34 + 21 * Math.cos(18 * Math.atan2(dz, dx) + radius * 5)
    }
    const t = Math.min(250, Math.max(9, color)) | 0
    const tint = Math.min(4, Math.max(-5, (152 - t) * 0.06)) | 0
    return 0xff000000 | ((t + tint) << 16) | (t << 8) | (t - (tint >> 1))
  }

  // Edge functions supply both barycentric interpolation and true hidden-line
  // wireframe. No depth sort or canvas path allocation on pointer movement.
  function raster(part, w, scale, ratio) {
    const { p, x, y, z, index, chord, front, back, winding } = part
    const line = (0.58 * Math.max(1.25, ratio)) / scale
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i],
        b = index[i + 1],
        c = index[i + 2]
      const bx = x[b] - x[a],
        by = y[b] - y[a],
        cx = x[c] - x[a],
        cy = y[c] - y[a]
      const det = bx * cy - by * cx
      if (winding * det < 0 || Math.abs(det) < 1e-7) continue
      const shade = det > 0 ? front : back
      const tone = part.colors?.[i / 3] ?? part.tone
      const type = tone < 0 ? glass : part.type

      const minY = Math.ceil(Math.min(y[a], y[b], y[c])),
        maxY = Math.floor(Math.max(y[a], y[b], y[c]))
      const dx = cy / det,
        dy = -cx / det,
        ex = -by / det,
        ey = bx / det
      const width = 0.32 * ratio
      const wa = mode ? width * Math.hypot(dx + ex, dy + ey) : 0,
        wb = mode ? width * Math.hypot(dx, dy) : 0,
        wc = mode ? width * Math.hypot(ex, ey) : 0
      // Clip each row to its span. Long, narrow triangles on the fuselage
      // otherwise visit hundreds of times more pixels than they cover.
      let l = a,
        m = b,
        r = c
      if (y[l] > y[m]) [l, m] = [m, l]
      if (y[m] > y[r]) [m, r] = [r, m]
      if (y[l] > y[m]) [l, m] = [m, l]
      const lo = (x[r] - x[l]) / (y[r] - y[l]),
        hi = (x[m] - x[l]) / (y[m] - y[l] || 1),
        end = (x[r] - x[m]) / (y[r] - y[m] || 1)
      for (let j = minY; j <= maxY; j++) {
        const aa = x[l] + (j - y[l]) * lo,
          bb = j < y[m] ? x[l] + (j - y[l]) * hi : x[r] + (j - y[r]) * end
        const minX = Math.ceil(Math.min(aa, bb) - 1e-5),
          maxX = Math.floor(Math.max(aa, bb) + 1e-5)
        let beta = (minX - x[a]) * dx + (j - y[a]) * dy,
          gamma = (minX - x[a]) * ex + (j - y[a]) * ey
        for (let k = minX; k <= maxX; k++, beta += dx, gamma += ex) {
          const alpha = 1 - beta - gamma
          if (alpha < -1e-7 || beta < -1e-7 || gamma < -1e-7) continue
          const id = j * w + k
          const d = z[a] * alpha + z[b] * beta + z[c] * gamma
          if (d < depth[id]) continue
          depth[id] = d
          if (mode) {
            pixels[id] = alpha < wa || beta < wb || gamma < wc ? 0xffc5c4bf : 0xff24211e
            continue
          }
          const light = shade[a] * alpha + shade[b] * beta + shade[c] * gamma
          pixels[id] = finish(
            type,
            light * (type === glass ? 1 : tone),
            p[a * 3] * alpha + p[b * 3] * beta + p[c * 3] * gamma,
            (model.length ?? 0) * 0.5 -
              (p[a * 3 + 1] * alpha + p[b * 3 + 1] * beta + p[c * 3 + 1] * gamma),
            p[a * 3 + 2] * alpha + p[b * 3 + 2] * beta + p[c * 3 + 2] * gamma,
            chord[a] * alpha + chord[b] * beta + chord[c] * gamma,
            line
          )
        }
      }
    }
  }

  let resting, pending
  function paint() {
    if (!visible || !model || document.hidden) {
      dirty = true
      return
    }
    const width = canvas.clientWidth,
      height = canvas.clientHeight
    if (!width || !height) return
    const deadline = performance.now() + 13
    if (!mesh) {
      mesh = parts.map(prepare)
      if (emblem === undefined) {
        emblem = mask('img[src*="brand/emblem"]', 144, 162)
        wordmark = mask('img[src*="brand/wordmark-light"]', 300, 56)
      }
    }
    const caption =
      (((Math.round((yaw * 180) / Math.PI) % 360) + 360) % 360) +
      '° / ' +
      Math.round((tilt * 180) / Math.PI) +
      '°'
    if (pose.textContent !== caption) pose.textContent = caption
    const moving = grip || animation || resting
    // Supersample at rest, including on high-density screens. The explicit
    // pixel budgets cap memory on large monitors and work during a drag.
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
    const budget = moving ? 450000 : Math.min(2700000, 1575000 * dpr)
    const ratio = Math.min(
      moving ? Math.min(1.65, dpr) : Math.max(2, dpr + 0.5),
      Math.sqrt(budget / (width * height))
    )
    const w = Math.max(1, Math.round(width * ratio)),
      h = Math.max(1, Math.round(height * ratio))
    if (!image || image.width !== w || image.height !== h) {
      image = ctx.createImageData(w, h)
      pixels = new Uint32Array(image.data.buffer)
      depth = new Float32Array(w * h)
      pending = null
    }
    // Work on an off-screen image, yielding between parts on a slow first
    // render. Input discards stale work. The canvas always shows a whole frame.
    if (!pending || moving) {
      pixels.fill(0)
      depth.fill(-Infinity)
      pending = { scale: project(w, h), next: 0 }
    }
    while (pending.next < mesh.length) {
      if (!moving && performance.now() > deadline) return schedule()
      raster(mesh[pending.next++], w, pending.scale, ratio)
    }
    pending = null
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.putImageData(image, 0, 0)
    dirty = false
  }
  function queue() {
    pending = null
    dirty = true
    schedule()
  }
  function schedule() {
    if (visible && !frame && !animation)
      frame = requestAnimationFrame(() => {
        frame = 0
        if (dirty && !animation) paint()
      })
  }
  const panel = canvas.closest('.viewPanel')
  const expand = document.getElementById('expandView')
  // Keep the active canvas and camera when moving into or out of inspection.
  const dock = document.createComment('viewer dock')
  const viewer = document.createElement('dialog')
  viewer.id = 'modelViewer'
  viewer.setAttribute('aria-label', 'Inspect model')
  document.body.append(viewer)
  function expanded(active) {
    expand.setAttribute('aria-pressed', String(active))
    expand.title = active ? 'Close model viewer' : 'Expand model viewer'
    expand.setAttribute('aria-label', expand.title)
  }
  expand.onclick = () => {
    if (viewer.open) return viewer.close()
    panel.before(dock)
    viewer.append(panel)
    expanded(true)
    viewer.showModal()
    expand.focus()
  }
  viewer.onclose = () => {
    dock.replaceWith(panel)
    expanded(false)
    expand.focus({ preventScroll: true })
  }
  window.addEventListener('hashchange', () => {
    if (viewer.open) viewer.close()
  })
  const bar = document.getElementById('viewTools')
  function activate(choice, motion = true) {
    if (animation) cancelAnimationFrame(animation)
    animation = null
    if (selected === 'free' && choice === 'free') return queue()
    selected = choice
    for (const b of bar.querySelectorAll('[data-pose]'))
      b.setAttribute('aria-pressed', String(b.dataset.pose === choice))
    if (choice === 'free') return queue()
    const end = choice === 'iso' ? [1.03, 0.64] : [Math.PI / 2, choice === 'top' ? Math.PI / 2 : 0]
    if (!motion || reduced.matches || !visible) {
      ;[yaw, tilt] = end
      return queue()
    }
    const da = Math.atan2(Math.sin(yaw - end[0]), Math.cos(yaw - end[0])),
      dt = tilt - end[1]
    pending = null
    const start = performance.now()
    const step = () => {
      const k = visible ? Math.pow(Math.max(0, 1 - (performance.now() - start) / 230), 3) : 0
      yaw = end[0] + da * k
      tilt = end[1] + dt * k
      animation = k ? requestAnimationFrame(step) : null
      paint()
    }
    animation = requestAnimationFrame(step)
  }
  bar.onclick = (event) => {
    const target = event.target.closest('button')
    if (!target) return
    if (target.dataset.pose) activate(target.dataset.pose)
    if (target.id === 'wire') {
      mode = 1 - mode
      target.setAttribute('aria-pressed', String(!!mode))
      queue()
    }
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return
    if (animation) activate('free')
    canvas.setPointerCapture(e.pointerId)
    grip = [e.clientX, e.clientY, yaw, tilt]
  }
  canvas.onpointermove = (e) => {
    if (!grip || !canvas.hasPointerCapture(e.pointerId)) return
    yaw = grip[2] + (e.clientX - grip[0]) * 0.009
    tilt = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, grip[3] + (e.clientY - grip[1]) * 0.009))
    activate('free')
  }
  canvas.onlostpointercapture = () => {
    grip = null
    queue()
  }
  canvas.onkeydown = (e) => {
    if (!e.key.startsWith('Arrow')) return
    e.preventDefault()
    clearTimeout(resting)
    resting = setTimeout(() => {
      resting = 0
      queue()
    }, 120)
    yaw += e.key === 'ArrowLeft' ? -0.1 : e.key === 'ArrowRight' ? 0.1 : 0
    tilt = Math.min(
      Math.PI / 2,
      Math.max(-Math.PI / 2, tilt + (e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowDown' ? -0.1 : 0))
    )
    activate('free')
  }

  new ResizeObserver(queue).observe(canvas)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    if (visible) {
      if (waitingProject) {
        globalThis.FlightExhibit.showSaved(waitingProject)
        waitingProject = null
      }
      if (!model) load('1')
      else if (dirty) queue()
    }
  }).observe(canvas)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && dirty) queue()
  })
  picker.value = '1'
})()
