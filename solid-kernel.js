'use strict'
;(() => {
  const $ = (id) => document.getElementById(id)
  const anchor = $('revolve')
  if (!anchor) return
  const css = document.createElement('link')
  css.href = 'solid-kernel.css?v=66'
  css.rel = 'stylesheet'
  document.head.append(css)
  const open = document.createElement('button')
  open.id = 'solidKernelOpen'
  open.textContent = 'Solids'
  open.title = 'Open Cascade · Booleans, through bores and STEP'
  // Revolve stays on the ribbon even when the secondary tools move into More.
  anchor.after(open)
  const dialog = document.createElement('dialog')
  dialog.id = 'solidKernel'
  dialog.setAttribute('aria-labelledby', 'solidTitle')
  dialog.innerHTML = `
    <div class="skBar"><strong id="solidTitle">Solid operations</strong><span>Open Cascade · mm</span><button id="solidClose" aria-label="Close">×</button></div>
    <div class="skLayout">
      <div class="skFields">
        <label>Workpiece<select id="solidBase"></select></label>
        <label>Operation<select id="solidOp">
          <option value="build">Build solid</option>
          <option value="bore">Drill through</option>
          <option value="cut">Subtract tool</option>
          <option value="fuse">Union</option>
          <option value="common">Intersection</option>
        </select></label>
        <label id="solidToolRow">Tool body<select id="solidTool"></select></label>
        <div id="solidBore">
          <label>Diameter (mm)<input id="solidDia" type="number" min="0.01" max="10000" step="any" value="6"></label>
          <div class="skPair">
            <label>Sketch U<input id="solidU" type="number" step="any" value="0"></label>
            <label>Sketch V<input id="solidV" type="number" step="any" value="0"></label>
          </div>
        </div>
        <p>Use a finished extrusion, oblique prism or revolution. Imported meshes are excluded. Rounded sketch outlines use line segments.</p>
        <button id="solidRun">Compute solid</button>
      </div>
      <div class="skView">
        <canvas id="solidPlot" width="960" height="640" aria-label="Solid preview. Drag to rotate."></canvas>
        <span id="solidCaption"></span>
        <output id="solidStats"></output>
      </div>
    </div>
    <div id="solidStatus" role="status"></div>
    <div class="skFooter"><span>Adding a mesh keeps the source parts. Check mass before simulation.</span>
      <button id="solidInsert" disabled>Add mesh to CAD</button>
      <button id="solidExport" disabled>Save STEP ↓</button>
    </div>`
  document.body.append(dialog)
  const base = $('solidBase'),
    tool = $('solidTool'),
    op = $('solidOp'),
    plot = $('solidPlot')
  const run = $('solidRun'),
    add = $('solidInsert'),
    download = $('solidExport')
  const status = (text, error = false) => {
    $('solidStatus').textContent = text
    $('solidStatus').classList.toggle('skError', error)
  }
  const example = (isTool) => ({
    name: isTool ? 'Sample bar · 16 × 40 × 12' : 'Sample plate · 60 × 36 × 6',
    pos: [0, 0, 0],
    rot: [0, 0, 0],
    scale: [1, 1, 1],
    profile: {
      plane: 'XY',
      feature: 'extrude',
      offset: isTool ? -3 : 0,
      depth: isTool ? 12 : 6,
      loops: [
        isTool
          ? [
              [-8, -20],
              [8, -20],
              [8, 20],
              [-8, 20],
            ]
          : [
              [-30, -18],
              [30, -18],
              [30, 18],
              [-30, 18],
            ],
      ],
    },
  })
  let parts,
    result,
    worker,
    timer,
    vertices,
    index,
    pending,
    yaw = -0.52,
    pitch = 0.7
  function source(part) {
    const q = structuredClone(part.profile)
    if (!['extrude', 'oblique', 'revolve'].includes(q.feature || 'extrude'))
      throw Error('Use an extrusion, oblique prism or revolution.')
    if (part.scale.some((x) => x <= 0)) throw Error('Mirrored parts require a positive scale.')
    if (
      (q.feature === 'revolve' || op.value === 'bore') &&
      !part.scale.every((x) => x === part.scale[0])
    )
      throw Error('Use uniform scale for revolutions and drilling.')
    q.loops = Live.rounded(q)
    if (q.feature === 'revolve') {
      q.axis ??= 1
      q.line = Profiles.axisLine(q)
    }
    const local = Profiles.extrude(q)
    const points = part.shape?.points || local.points
    const pivot = bounds(points).center.map((x) => x * 1000)
    return { profile: q, pos: part.pos, rot: part.rot, scale: part.scale, pivot }
  }
  function request() {
    const data = { base: source(parts[base.value]), operation: op.value }
    if (op.value === 'bore') {
      if (data.base.profile.feature === 'revolve')
        throw Error('Drill an extrusion or subtract a tool from a revolution.')
      const [u, v, diameter] = ['solidU', 'solidV', 'solidDia'].map((id) => $(id).valueAsNumber)
      if (
        ![u, v].every((x) => Number.isFinite(x) && Math.abs(x) <= 1e5) ||
        !(diameter >= 0.01 && diameter <= 10000)
      )
        throw Error('Enter two sketch coordinates and a diameter from 0.01 to 10,000 mm.')
      data.bore = { u, v, diameter }
    } else if (op.value !== 'build') {
      if (base.value === tool.value) throw Error('Choose two different bodies.')
      data.tool = source(parts[tool.value])
    }
    return data
  }
  function bounds(points) {
    const lo = [Infinity, Infinity, Infinity],
      hi = lo.map((x) => -x)
    points.forEach((x, i) => {
      lo[i % 3] = Math.min(lo[i % 3], x)
      hi[i % 3] = Math.max(hi[i % 3], x)
    })
    return {
      center: lo.map((x, i) => (x + hi[i]) / 2),
      size: Math.hypot(...lo.map((x, i) => hi[i] - x)),
    }
  }
  function preview(shape, solved) {
    const { center, size } = bounds(shape.points)
    vertices = shape.points.map((x, i) => ((x - center[i % 3]) * 610) / size)
    index = shape.index
    $('solidCaption').textContent = (solved ? 'Result' : 'Workpiece') + ' · Drag to orbit'
    paint()
  }
  function paint() {
    pending = null
    const ctx = plot.getContext('2d')
    const ca = Math.cos(yaw),
      sa = Math.sin(yaw),
      cb = Math.cos(pitch),
      sb = Math.sin(pitch)
    const points = [],
      faces = []
    for (let i = 0; i < vertices.length; i += 3) {
      const x = vertices[i],
        y = vertices[i + 1],
        z = vertices[i + 2],
        f = x * sa + y * ca
      points.push([480 + x * ca - y * sa, 320 - f * sb - z * cb, z * sb - f * cb])
    }
    for (let i = 0; i < index.length; i += 3) {
      const a = points[index[i]],
        b = points[index[i + 1]],
        c = points[index[i + 2]]
      const u = b.map((x, j) => x - a[j]),
        v = c.map((x, j) => x - a[j])
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      if (n[2] >= 0) continue
      const tone = Math.round(
        144 + (96 * (0.35 * n[0] + 0.63 * n[1] - 0.69 * n[2])) / Math.hypot(...n)
      )
      faces.push({ a, b, c, z: a[2] + b[2] + c[2], tone })
    }
    ctx.lineWidth = 1.7
    ctx.clearRect(0, 0, 960, 640)
    for (const { a, b, c, tone } of faces.sort((a, b) => a.z - b.z)) {
      ctx.fillStyle = ctx.strokeStyle = 'rgb(' + tone + ',' + (tone + 3) + ',' + (tone + 6) + ')'
      ctx.beginPath()
      ctx.moveTo(a[0], a[1])
      ctx.lineTo(b[0], b[1])
      ctx.lineTo(c[0], c[1])
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
  }
  plot.onpointerdown = (e) => plot.setPointerCapture(e.pointerId)
  plot.onpointermove = (e) => {
    if (!plot.hasPointerCapture(e.pointerId)) return
    yaw += e.movementX * 0.012
    pitch += e.movementY * 0.012
    if (!pending) pending = requestAnimationFrame(paint)
  }
  function stop() {
    worker?.terminate()
    clearTimeout(timer)
    worker = null
    run.textContent = 'Compute solid'
  }
  function reset() {
    stop()
    result = null
    add.disabled = download.disabled = true
    $('solidStats').textContent = ''
    $('solidBore').hidden = op.value !== 'bore'
    $('solidToolRow').hidden = ['build', 'bore'].includes(op.value)
    status('First use downloads a verified 22 MB kernel. Geometry stays on this device.')
  }
  function showSource() {
    reset()
    const p = parts[base.value]
    const s = p.shape || Profiles.extrude(p.profile)
    preview(s, false)
  }
  open.onclick = () => {
    const state = Designer.save()
    parts = [example(false), example(true), ...(state?.parts || []).filter((p) => p.profile)]
    const selected = state?.parts[state.selected]
    for (const select of [base, tool]) {
      select.replaceChildren(...parts.map((p, i) => new Option(p.name, i)))
    }
    base.selectedIndex = Math.max(0, parts.indexOf(selected))
    tool.selectedIndex = 1
    op.value = base.selectedIndex === 0 ? 'bore' : 'build'
    dialog.showModal()
    showSource()
  }
  $('solidClose').onclick = () => dialog.close()
  dialog.onclose = () => {
    stop()
    result = null
    parts = null
    vertices = index = null
    cancelAnimationFrame(pending)
    pending = null
  }
  dialog.addEventListener('input', showSource)
  run.onclick = () => {
    if (worker) {
      stop()
      status('Calculation cancelled.')
      return
    }
    reset()
    try {
      const data = request()
      worker = new Worker('solid-worker.js?v=66')
      const fail = (msg) => {
        stop()
        status(msg, true)
      }
      timer = setTimeout(
        () => fail('Calculation timed out. Check connectivity or simplify the sketch.'),
        120000
      )
      worker.onerror = () => fail('Solid worker unavailable. Open FlightTrace on HTTPS.')
      worker.onmessage = ({ data }) => {
        if (data.stage) return status(data.stage)
        if (data.error) return fail(data.error)
        stop()
        result = data
        preview(result.shape, true)
        const fmt = (x) =>
          Number(x.toPrecision(8)).toLocaleString('en-US', { maximumSignificantDigits: 8 })
        $('solidStats').textContent = fmt(result.mm3) + ' mm³ · ' + result.faces + ' faces'
        status(
          'Topology valid. ' +
            (result.bodies > 1 ? result.bodies + ' separate solids. ' : '') +
            (op.value === 'build'
              ? 'STEP ready.'
              : 'Volume change ' + fmt(result.mm3 - result.initial) + ' mm³.')
        )
        download.disabled = false
        add.disabled = !!Designer.save()?.drawing
        if (add.disabled) status('STEP ready. Close the active sketch before inserting a mesh.')
      }
      worker.postMessage(data)
      run.textContent = 'Cancel calculation'
      status('Verifying the Open Cascade kernel…')
    } catch (e) {
      stop()
      status(e.message, true)
    }
  }
  download.onclick = () => {
    const url = URL.createObjectURL(new Blob([result.step], { type: 'application/step' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'SWORT-' + op.value + '.step'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  add.onclick = () => {
    try {
      Designer.insertSolid(
        result.shape,
        op.selectedOptions[0].textContent + ' · ' + parts[base.value].name.slice(0, 42),
        result.mm3
      )
      dialog.close()
    } catch (e) {
      status(e.message, true)
    }
  }
})()
