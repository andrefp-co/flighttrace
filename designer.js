'use strict'
globalThis.Designer = (() => {
  const A = Assembly,
    scene = $('scene'),
    pick = $('properties'),
    history = [],
    future = []
  const axes = ['X', 'Y', 'Z'],
    snap = (v) => (+$('snap').value ? Math.round(v / +$('snap').value) * +$('snap').value : v)
  let parts,
    params,
    selected = -1,
    built,
    geometry,
    frame,
    hit,
    dragging = null,
    rotate = false,
    spread = false
  let handles = [],
    station = 7
  let yaw = 2.53,
    tilt = 0.56,
    zoom = 1,
    center = [0, 0, 0],
    radius = 6,
    pan = [0, 0],
    scale = 1,
    sketch = null,
    token = 0
  const hint = () =>
    matchMedia('(max-width: 920px)').matches
      ? 'Drag a part to move it. Drag empty space to orbit.'
      : 'Drag a part to move it. Drag the background to orbit. Shift + drag pans. Scroll to zoom.'
  function message(text) {
    $('cadMessage').textContent = text
  }
  function snapshot() {
    return {
      parts: parts.map((a) => ({ ...a, pos: [...a.pos], scale: [...a.scale], rot: [...a.rot] })),
      params: { ...params },
      selected,
    }
  }
  function validate(state) {
    A.check(state.parts)
    for (const part of state.parts) {
      if (part.shape?.kernelMass) Components.properties(part)
      if (part.profile) {
        checkDrawing(part.profile)
        Profiles.extrude(part.profile)
      }
    }
    if (state.drawing) {
      checkDrawing(state.drawing)
      const i = state.drawing.editId
      if (!Number.isInteger(i) || i < -1 || (i >= 0 && !state.parts[i]?.profile))
        throw Error('Invalid edit target')
    }
    resolveAssembly(state.parts, state.params)
    Aero.check(state.params)
    if (
      !Number.isInteger(state.selected) ||
      state.selected < -1 ||
      state.selected >= state.parts.length
    )
      throw Error('Invalid selection')
  }
  function buttons() {
    $('undoCAD').disabled = !history.length
    $('redoCAD').disabled = !future.length
  }
  function remember(state = snapshot()) {
    history.push(state)
    if (history.length > 40) history.shift()
    future.length = 0
    buttons()
  }
  function set(state) {
    parts = state.parts
    selected = state.selected
    params = state.params
    sketch = null
    $('drawTools').hidden = true
  }
  function restore(state) {
    isolated = false
    token++
    history.length = future.length = 0
    if (!state) {
      set(initialDesign(p || Aero.defaults))
    } else {
      set(state)
      if (state.drawing) startSketch(state.drawing, state.drawing.editId)
    }
    resolveAssembly(parts)
    built = null
    buttons()
  }
  function save() {
    if (!parts) return null
    const state = snapshot()
    // A stale draft is recoverable as a new part, never as an edit of its neighbour.
    if (sketch) state.drawing = { ...profileData(), editId: sameEditTarget() ? editId : -1 }
    return state
  }
  function back(stack, other) {
    if (!stack.length) return
    other.push(snapshot())
    set(stack.pop())
    refresh(true)
    buttons()
  }
  $('undoCAD').onclick = () => back(history, future)
  $('redoCAD').onclick = () => back(future, history)
  function resolveAssembly(items, settings = params) {
    let boxes
    Components.resolve(items, (item) => {
      if (!boxes) boxes = new Map(A.build(items, settings).components.map((c) => [c.part, c]))
      return boxes.get(item)
    })
  }
  function rebuild() {
    let rejected = ''
    try {
      resolveAssembly(parts)
    } catch (e) {
      if (!history.length) throw e
      set(history.pop())
      buttons()
      rejected = e.message
      resolveAssembly(parts)
    }
    built = A.build(parts, params)
    geometry = A.measure(built)
    Lab.syncMass(geometry.mass)
    window.MoveCoach?.cad(parts, geometry.mass)
    let flight,
      t,
      d,
      reason = ''
    try {
      const g = A.solve(geometry, params)
      const a = { ...params, mass: g.mass, geometry: g }
      t = Aero.trim(a)
      d = Aero.design(a)
      Aero.start(a)
      flight = a
    } catch (e) {
      reason = e.message
    }
    if (parts.some((q) => Number.isInteger(q.reference)) && !geometry.mass)
      reason =
        'This sizing model has no assigned masses. Flight requires a light aircraft with measured mass and a lifting wing. World can preview prescribed motion.'
    $('send').title = rejected || reason || 'Start recording a flight with this assembly'
    const m = geometry,
      show = (v) => (Number.isFinite(v) ? (Math.abs(v) < 0.005 ? 0 : v).toFixed(2) : '·')
    metrics('geometry', [
      ['Wing area · m²', show(m.wing.area)],
      ['Span · m', show(m.wing.span)],
      ['Mass · kg', show(m.mass)],
      ['CG y · m', show(m.cg)],
      ['Tail lift · %', show(100 * m.share)],
      ['Aspect ratio', show(d?.ar)],
      ['Stall · m/s', show(t?.stall)],
      ['Trim power · %', show(t?.throttle * 100)],
    ])
    message(
      rejected
        ? rejected
        : parts.length && !m.wing.area
          ? 'General assembly · Set masses in the inspector. Transfer the load to Bench.'
          : reason || hint()
    )
    return { flight, issue: rejected || reason }
  }
  function refresh(fit = false) {
    rebuild()
    if (fit || (isolated && selected < 0)) fitView()
    tree()
    properties()
    request()
  }
  function open() {
    if (!parts) restore(null)
    refresh(!built && !sketch)
    if (isolated)
      message(
        'Isolated part · Show all restores the full assembly. Enter measured mass in Properties.'
      )
  }
  let isolated = false
  function focusPart() {
    if (sketch || !built?.components[selected]) return
    const box = built.components[selected]
    center = box.center.slice()
    radius = parts[selected]?.profile
      ? Math.max(0.002, Math.hypot(...box.size) * 0.61)
      : Math.max(0.002, ...box.size.map((v) => v / 2))
    zoom = 1
    pan = [0, 0]
    isolated = true
    $('focusPart').textContent = 'Show all (' + parts.length + ')'
    message('Isolated · Fit restores the assembly. Set measured mass in properties.')
    request()
  }
  $('focusPart').onclick = () => {
    if (isolated) camera(4)
    else focusPart()
  }
  $('editBoard').onclick = () =>
    parts[selected]?.layoutLink ? LayoutDesk.open() : ProjectBoards.open(parts[selected]?.boardId)
  function mount(id, name, models, boardStamp, sync = false) {
    const existing = parts?.find((q) => q.boardId === id)
    if (existing?.linkedPCB) {
      if (!sync) {
        selected = parts.indexOf(existing)
        refresh()
        focusPart()
      }
      return false
    }
    if (
      sync &&
      (!existing ||
        (existing.boardStamp === boardStamp && existing.name === 'B' + id + ' · ' + name))
    )
      return false
    if (sketch) throw Error('Finish or cancel the open CAD sketch before mounting a board.')
    if (!parts) restore(null)
    const faces = A.build(models, params).faces
    const points = [],
      index = [],
      positions = new Map()
    for (const face of faces)
      for (const v of face.v.slice(0, 3)) {
        const key = v.join(',')
        if (!positions.has(key)) {
          positions.set(key, points.length / 3)
          points.push(...v)
        }
        index.push(positions.get(key))
      }
    const i = parts.findIndex((q) => q.boardId === id)
    const part = {
      ...A.make(7),
      ...(i >= 0 ? parts[i] : {}),
      role: 3,
      boardId: id,
      boardStamp,
      name: 'B' + id + ' · ' + name,
      shape: { points, index, tone: 112 },
      hidden: sync ? existing.hidden : false,
    }
    const next = parts.slice()
    const at = i < 0 ? parts.length : i
    next[at] = part
    A.check(next)
    if (sync) {
      parts = next
      for (const state of [...history, ...future]) {
        const old = state.parts.find((q) => q.boardId === id)
        if (old) Object.assign(old, { name: part.name, boardStamp, shape: part.shape })
      }
      refresh()
      return true
    }
    remember()
    parts = next
    selected = at
    $('partFilter').value = ''
    refresh()
    focusPart()
  }
  function fitView() {
    isolated = false
    $('focusPart').textContent = 'Focus'
    center = [0, 0, 0]
    radius = 6
    pan = [0, 0]
    zoom = 1
    if (built.faces.length) {
      const box = A.bounds(built.faces)
      center = box.center
      radius = parts.some((p) => p.profile)
        ? Math.max(0.002, Math.hypot(...box.size) * 0.61)
        : Math.max(0.01, ...box.size.map((v) => v / 2))
    }
  }
  function request() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        if (!$('designer').hidden) paint()
      })
  }
  function paint(target) {
    const [c, w, h] = target
      ? [target.getContext('2d'), target.width, target.height]
      : canvas('scene')
    const oldScale = scale
    if (!w || !h) return
    const ratio = target ? Math.min(w / $('scene').clientWidth, h / $('scene').clientHeight) : 1
    const cx = w / 2 + pan[0] * ratio,
      cy = h / 2 + pan[1] * ratio,
      ca = Math.cos(yaw),
      sa = Math.sin(yaw),
      ce = Math.cos(tilt),
      se = Math.sin(tilt)
    scale = (Math.min(w * 0.415, h * 0.54) / radius) * zoom * (spread ? 0.75 : 1)
    const bg = c.createRadialGradient(
      w * 0.45,
      h * 0.35,
      0,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.82
    )
    bg.addColorStop(0, '#4a4a4a')
    bg.addColorStop(0.6, '#272727')
    bg.addColorStop(1, '#151515')
    c.fillStyle = '#fbfbfb'
    c.fillRect(0, 0, w, h)
    const project = ([x, y, z]) => {
      x -= center[0]
      y -= center[1]
      z -= center[2]
      return [cx + scale * (ca * x - sa * y), cy - scale * (se * (sa * x + ca * y) + ce * z)]
    }
    function segment(a, b) {
      c.beginPath()
      c.moveTo(...a)
      c.lineTo(...b)
      c.stroke()
    }
    let spacing = 10 ** Math.floor(Math.log10(90 / scale))
    if (spacing * scale < 18) spacing *= 5
    else if (spacing * scale < 40) spacing *= 2
    const range = Math.max(radius * 2, Math.max(w, h) / scale) * 2
    const floor = sketch ? 0 : center[2] - (tilt === Math.PI / 2 ? 0 : radius * 0.24)
    const R = Math.min(110, Math.ceil(range / spacing))
    for (let j = -R; j <= R; j++) {
      c.strokeStyle = j === 0 ? '#a9a9a988' : sketch ? '#e5e5e5' : '#ededed55'
      const x = j * spacing
      segment(project([x, -range, floor]), project([x, range, floor]))
      segment(project([-range, x, floor]), project([range, x, floor]))
    }
    $('scaleMark').textContent = 'GRID  ' + Number((spacing * 1000).toPrecision(4)) + ' mm'
    if (!sketch && planes.getAttribute('aria-pressed') === 'true') {
      for (const [a, b, title] of [
        [0, 1, 'Top'],
        [0, 2, 'Front'],
        [1, 2, 'Right'],
      ]) {
        c.beginPath()
        for (const [i, j] of [
          [-1, 1],
          [-1, -1],
          [1, -1],
          [1, 1],
        ]) {
          const v = [0, 0, 0]
          v[a] = i * radius * 0.54
          v[b] = j * radius * 0.54
          const pt = project(v)
          c.lineTo(...pt)
          if (i === -1 && j === 1) {
            c.fillStyle = '#5c5c5c'
            c.fillText(title, ...pt)
          }
        }
        c.closePath()
        c.strokeStyle = '#7c7c7cb0'
        c.fillStyle = '#8e8e8e0d'
        c.fill()
        c.stroke()
      }
    }
    const hidden = new Set(parts.flatMap((a, i) => (a.hidden ? [i] : [])))
    if (isolated && !target && selected >= 0) {
      hidden.clear()
      parts.forEach((_, i) => {
        if (i !== selected) hidden.add(i)
      })
    }
    if (!sketch)
      Airframe.draw(c, built.faces, cx, cy, scale, yaw, tilt, 0, 0, {
        cad: true,
        ortho: true,
        shadow: false,
        drafting: true,
        hidden,
        boardPart: !target && parts[selected]?.layoutLink ? selected : -1,
        boardChip: globalThis.LayoutDesk?.chip(),
        boardTrace: parts[selected]?.layoutLink ? globalThis.LayoutDesk?.traced() : null,
        selected: target ? -1 : selected,
        center,
        explode: spread,
        pick: target
          ? null
          : (ids, W, H) => {
              hit = (x, y) => ids[Math.floor((y * H) / h) * W + Math.floor((x * W) / w)] - 1
            },
      })
    c.lineWidth = 1
    c.strokeStyle = '#3f3f3f'
    c.fillStyle = '#fff'
    c.font = '11px monospace'
    if (target) {
      scale = oldScale
      request()
      return
    }
    handles = []
    if (selected >= 0 && !hidden.has(selected) && !sketch && !spread) {
      const box = built.components[selected],
        o = project(box.center)
      c.beginPath()
      c.arc(...o, 4, 0, Math.PI * 2)
      c.fill()
      for (let j = 0; j < 3; j++) {
        const v = box.center.slice()
        v[j] += 56 / scale
        const u = project(v)
        if (Math.hypot(u[0] - o[0], u[1] - o[1]) < 9) continue
        handles.push({ u, j })
        c.strokeStyle = '#111'
        c.lineWidth = 3
        segment(o, u)
        c.strokeStyle = 'white'
        c.lineWidth = 1
        segment(o, u)
        c.fillStyle = '#111'
        c.fillRect(u[0] - 8, u[1] - 8, 16, 16)
        c.fillStyle = 'white'
        c.fillText(axes[j], u[0] - 3, u[1] + 4)
      }
      c.strokeStyle = c.fillStyle = '#595959'
      if (tilt === Math.PI / 2 && yaw === 0) {
        const y = box.hi[1] + 26 / scale
        const l = project([box.lo[0], y, 0]),
          r = project([box.hi[0], y, 0])
        segment(l, r)
        for (const v of [l, r]) segment([v[0], v[1] - 5], [v[0], v[1] + 5])
        c.fillText((box.size[0] * 1000).toFixed(1) + ' mm', (l[0] + r[0]) / 2 - 26, l[1] - 7)
      }
    }
    if (sketch) paintSketch(c, project)
    const anchor = [51, h - 51]
    c.fillStyle = '#2f2f2f'
    for (const [i, [x, y]] of [
      [ca, sa * se],
      [-sa, ca * se],
      [0, ce],
    ].entries()) {
      if (Math.hypot(x, y) < 0.15) continue
      c.strokeStyle = c.fillStyle = ['#c63c29', '#24834c', '#656565'][i]
      segment(anchor, [51 + 24 * x, h - 51 - 24 * y])
      c.fillText(axes[i], 48 + 34 * x, h - 48 - 34 * y)
    }
    $('empty').hidden = !!parts.length || !!sketch
  }
  $('partFilter').oninput = tree
  const planes = $('planeToggle')
  planes.onclick = () => {
    planes.setAttribute('aria-pressed', planes.getAttribute('aria-pressed') !== 'true')
    request()
  }
  ;[...$('viewCube').children].forEach(
    (b, i) =>
      (b.onclick = () => {
        if (!sketch) camera(i + 1)
      })
  )
  function tree() {
    $('focusPart').disabled = selected < 0
    $('focusPart').textContent = isolated ? 'Show all (' + parts.length + ')' : 'Focus'
    $('editBoard').hidden = !parts[selected]?.boardId && !parts[selected]?.layoutLink
    $('linkedInspect').hidden = !parts[selected]?.linkedPCB
    $('count').textContent = parts.length + (parts.length === 1 ? ' part' : ' parts')
    $('nodes').replaceChildren()
    for (const [i, a] of parts.entries()) {
      if (!a.name.toLowerCase().includes($('partFilter').value.trim().toLowerCase())) continue
      const row = add($('nodes'), 'div')
      const b = add(row, 'button')
      add(b, 'small', String(i + 1).padStart(2, '0'))
      add(b, 'span', a.name)
      b.setAttribute('aria-pressed', i === selected)
      b.onclick = () => select(i)
      b.title = 'Double-click to isolate'
      b.ondblclick = focusPart
      row.oncontextmenu = (e) => {
        e.preventDefault()
        partMenu(i, e.clientX, e.clientY)
      }
      const eye = add(row, 'button', a.hidden ? '○' : '◉')
      eye.title = a.hidden ? 'Show' : 'Hide'
      eye.onclick = () => {
        remember()
        a.hidden = !a.hidden
        tree()
        request()
      }
    }
  }
  function select(i) {
    selected = i
    if (isolated) focusPart()
    tree()
    properties()
    request()
  }
  function visibility(change) {
    remember()
    parts.forEach((a, i) => (a.hidden = change(a, i)))
    tree()
    request()
  }
  // Same actions as the toolbar and inspector, offered where the pointer is.
  function partMenu(i, x, y) {
    if (sketch) return
    const on = i >= 0
    if (on && i !== selected) select(i)
    const views = Array.from($('camera').children)
    ContextMenu.show(x, y, [
      on && {
        label: parts[i].hidden ? 'Show' : 'Hide',
        key: 'H',
        run: () => visibility((a, j) => (j === i ? !a.hidden : a.hidden)),
      },
      on && { label: 'Isolate', run: () => visibility((a, j) => j !== i) },
      {
        label: 'Show all',
        disabled: !parts.some((a) => a.hidden),
        run: () => visibility(() => false),
      },
      null,
      on && { label: 'Duplicate', key: 'Ctrl D', run: () => $('duplicate').click() },
      on && { label: 'Mirror X', run: () => $('mirror').click() },
      on && { label: 'Delete', key: 'Del', run: () => $('deleteCAD').click() },
      on && null,
      { label: 'Fit view', key: 'F', run: () => views[4].click() },
      ...views.slice(0, 4).map((b) => ({ label: b.textContent + ' view', run: () => b.click() })),
      null,
      {
        label: 'Undo',
        key: 'Ctrl Z',
        disabled: $('undoCAD').disabled,
        run: () => $('undoCAD').click(),
      },
      {
        label: 'Redo',
        key: 'Ctrl Y',
        disabled: $('redoCAD').disabled,
        run: () => $('redoCAD').click(),
      },
    ])
  }
  function numeric(root, label, value, lo, hi, step, update) {
    const el = add(add(root, 'label', label), 'input')
    Object.assign(el, { type: 'number', min: lo, max: hi, step, value: +value.toFixed(5) })
    el.onchange = () => {
      const v = el.valueAsNumber
      if (!Number.isFinite(v) || v < lo || v > hi) {
        el.value = value
        message('Range ' + lo + ' to ' + hi)
        return
      }
      remember()
      update(v)
      refresh()
    }
    return el
  }
  function properties() {
    pick.replaceChildren()
    const a = parts[selected]
    $('editActions').hidden = !a
    if (a?.profile)
      add(pick, 'button', 'Edit sketch / depth').onclick = () => startSketch(a.profile, selected)
    $('kind').textContent = a?.boardId ? 'PCB B' + a.boardId : a ? A.types[a.type] : ''
    if (a?.profile) {
      const op = a.profile.feature || 'extrude'
      $('kind').textContent = op.charAt(0).toUpperCase() + op.slice(1)
      const note = add(
        pick,
        'p',
        (a.kernel || 'Browser') +
          ' · ' +
          (a.profile.edge || 'sharp') +
          ' · ' +
          (a.profile.feature === 'revolve'
            ? 'Revolve ' + a.profile.angle + '°'
            : (a.profile.feature || 'Extrude') + ' ' + a.profile.depth + ' mm')
      )
      note.style.color = 'inherit'
    }
    if (a?.shape?.previewNote) add(pick, 'p', a.shape.previewNote)
    if (a?.layoutLink) {
      $('kind').textContent = 'Linked PCB'
      globalThis.LayoutDesk?.inspector(pick, () => {
        properties()
        request()
      })
    }
    if (a?.boardId) {
      const note = add(
        pick,
        'p',
        'Board envelope · enter measured mass. Use the PCB editor to update the layout.'
      )
      note.style.color = 'inherit'
    }
    $('conditions').replaceChildren()
    for (const [key, title] of [
      ['speed', 'Speed · m/s'],
      ['height', 'Altitude · m'],
      ['power', 'Power · kW'],
      ['heading', 'Heading · °'],
      ['cd0', 'Base CD₀'],
      ['e', 'Efficiency'],
      ['clmax', 'Peak CL'],
    ]) {
      numeric(
        $('conditions'),
        title,
        params[key],
        ...Aero.limits[key],
        key === 'cd0' ? 0.001 : key === 'e' || key === 'clmax' ? 0.01 : 1,
        (v) => (params[key] = v)
      )
    }
    if (!a) {
      add(
        pick,
        'p',
        'Select a component in the assembly or click its surface. Add components from the left panel.'
      )
      add(pick, 'h3', 'Project dimensions')
      if (built.faces.length)
        for (const [i, v] of A.bounds(built.faces).size.entries())
          add(pick, 'p', axes[i] + '   ' + (v * 1000).toFixed(1) + ' mm')
      return
    }
    if (a.recipe && ['Plate', 'Block', 'Hex', 'Cylinder', 'Taper'].includes(a.recipe.op)) {
      const edit = add(pick, 'button', 'Edit ' + a.recipe.op + ' dimensions')
      edit.id = 'rebuildPart'
      edit.onclick = () => {
        editing = a
        $('ftOp').value = a.recipe.op
        $('ftOp').disabled = true
        featureFields()
        for (const k of ['X', 'Y', 'H', 'Bore', 'Radius'])
          if ($('ft' + k)) $('ft' + k).value = a.recipe[k]
        $('ftMake').textContent = 'Rebuild part'
        $('features').showModal()
      }
    }
    const mate = add(add(pick, 'label', 'Follow translation'), 'select')
    mate.add(new Option('Free', ''))
    for (const other of parts)
      if (other !== a) mate.add(new Option(other.name + ' · ' + other.uid.slice(0, 5), other.uid))
    mate.value = a.datum || ''
    mate.onchange = () => {
      remember()
      const q = parts.find((p) => p.uid === mate.value)
      delete a.mateBounds
      a.datum = mate.value
      a.delta = q ? a.pos.map((v, j) => v - q.pos[j]) : null
      refresh()
    }
    if (a.datum && a.mateBounds) {
      const m = a.mateBounds
      add(pick, 'p', 'Bounds mate · ' + axes[m.axis] + ' · ' + m.own + ' to ' + m.reference)
      numeric(pick, 'Gap · mm', 1000 * m.gap, -100000, 100000, 0.1, (v) => {
        a.mateBounds = { ...m, gap: v / 1000 }
      }).id = 'boundGap'
    } else if (a.datum) add(pick, 'p', 'Fixed offset. Choose Free to move independently.')
    if (a.type >= 6) {
      const mat = add(add(pick, 'label', 'Mass model'), 'select')
      mat.add(new Option('Manual mass', ''))
      for (const [key, rho] of Object.entries(Components.densities))
        mat.add(
          new Option(
            key + (Components.plyMm[key] ? ' skin' : ' solid') + ' · ' + rho + ' kg/m³',
            key
          )
        )
      mat.value = a.material || ''
      const filter = add(pick, 'input')
      filter.type = 'search'
      filter.placeholder = 'Filter materials or kg/m³'
      filter.setAttribute('aria-label', 'Filter material options')
      mat.parentElement.before(filter)
      const materials = Array.from(mat.options)
      filter.oninput = () => {
        const chosen = mat.value
        const terms = filter.value.toLowerCase().trim().split(/\s+/)
        const show = materials.filter((o) => {
          if (!o.value || o.value === chosen) return true
          return terms.every((term) => o.text.toLowerCase().includes(term))
        })
        mat.replaceChildren(...show)
        mat.value = chosen
      }
      filter.onkeydown = (e) => e.stopPropagation()
      if (a.material?.includes(' · ')) {
        add(pick, 'p', 'Density estimate only. Verify the actual stock or printed mass.')
      }
      if (Object.hasOwn(Components.plyMm, a.material)) {
        numeric(pick, 'Uniform plies', a.plies ?? 1, 1, 128, 1, (v) => (a.plies = v))
        add(
          pick,
          'p',
          Components.surface(a).toFixed(3) +
            ' m² · ' +
            ((a.plies ?? 1) * Components.plyMm[a.material]).toFixed(3) +
            ' mm · ' +
            a.mass.toFixed(3) +
            ' kg. Skin estimate from all triangles. CG uses surface area.'
        )
      } else if (a.material || a.profile || a.shape.kernelMass) {
        const solid = Components.properties(a)
        if (solid) {
          const cm3 = solid.volume * 1e6 * Math.abs(a.scale[0] * a.scale[1] * a.scale[2])
          const difference = (solid.meshVolume / solid.volume - 1) * 100
          add(
            pick,
            'p',
            solid.method +
              ' · ' +
              Number(cm3.toPrecision(7)) +
              ' cm³' +
              (Math.abs(difference) >= 0.01
                ? ' · Display mesh ' + (difference > 0 ? '+' : '') + difference.toFixed(2) + '%'
                : '')
          )
          if (a.material) add(pick, 'p', 'CG uses the uniform solid centroid plus the Y offset.')
        }
      }
      if (!a.material) add(pick, 'p', 'Manual CG uses the bounds center plus the Y offset.')
      mat.onchange = () => {
        remember()
        a.material = mat.value
        refresh()
      }
    }
    const name = add(pick, 'input')
    name.value = a.name
    name.maxLength = 70
    name.setAttribute('aria-label', 'Component name')
    name.onchange = () => {
      remember()
      a.name = name.value.trim() || A.types[a.type]
      tree()
    }
    const role = add(add(pick, 'label', 'Flight role'), 'select')
    A.roles.forEach((r) => role.add(new Option(r, r)))
    role.selectedIndex = a.role
    role.onchange = () => {
      remember()
      a.role = role.selectedIndex
      refresh()
    }
    numeric(
      pick,
      'Mass · kg',
      a.mass,
      0,
      10000,
      a.boardId ? 0.001 : 1,
      (v) => (a.mass = v)
    ).disabled = !!a.material
    numeric(pick, 'CG offset Y · m', a.offset, -100, 100, 0.05, (v) => (a.offset = v))
    if (a.type >= 6) {
      add(pick, 'h3', 'Local dimensions · mm')
      const dims = add(pick, 'div')
      dims.className = 'xyz'
      axes.forEach((label, i) => {
        let lo = Infinity,
          hi = -Infinity
        for (let j = i; j < a.shape.points.length; j += 3) {
          lo = Math.min(lo, a.shape.points[j])
          hi = Math.max(hi, a.shape.points[j])
        }
        const mm = (hi - lo) * 1000
        if (mm > 1e-6)
          numeric(
            dims,
            label,
            mm * Math.abs(a.scale[i]),
            mm * 0.001,
            mm * 100,
            0.1,
            (v) => (a.scale[i] = (Math.sign(a.scale[i]) * v) / mm)
          ).id = 'dim' + i
      })
    }
    if (a.type === 0) {
      const rings = a.stations || Airframe.stations
      station = Math.min(station, rings.length - 1)
      add(pick, 'h3', 'Fuselage loft')
      const which = add(add(pick, 'label', 'Section'), 'select')
      rings.forEach((r, i) => which.add(new Option(i + 1 + ' / ' + rings.length, i)))
      which.selectedIndex = station
      which.onchange = () => {
        station = which.selectedIndex
        properties()
      }
      const r = rings[station]
      for (const [j, label] of [
        'Y position · m',
        'Half width · m',
        'Half height · m',
        'Z center · m',
      ].entries()) {
        const limits = [
          [
            station ? rings[station - 1][0] + 0.001 : -30,
            station + 1 < rings.length ? rings[station + 1][0] - 0.001 : 30,
          ],
          [0.001, 5],
          [0.001, 5],
          [-10, 10],
        ]
        numeric(pick, label, r[j], ...limits[j], 0.01, (v) => {
          a.stations = structuredClone(rings)
          a.stations[station][j] = v
        })
      }
      const bar = add(pick, 'div')
      bar.className = 'buttons'
      const insert = add(bar, 'button', 'Insert after'),
        remove = add(bar, 'button', 'Remove')
      insert.disabled =
        station === rings.length - 1 || rings.length >= 32 || rings[station + 1][0] - r[0] < 0.002
      remove.disabled = rings.length <= 3
      insert.onclick = () => {
        remember()
        a.stations = structuredClone(rings)
        a.stations.splice(
          station + 1,
          0,
          r.map((x, i) => (x + rings[station + 1][i]) / 2)
        )
        station++
        refresh()
      }
      remove.onclick = () => {
        remember()
        a.stations = structuredClone(rings)
        a.stations.splice(station, 1)
        refresh()
      }
    }
    if (a.type === 2 || a.type === 3) {
      add(pick, 'h3', 'Shape')
      const keys =
        a.type === 2 ? ['span', 'root', 'taper', 'sweep', 'dihedral', 'thickness'] : ['tailSpan']
      const captions = [
        'Span · m',
        'Root chord · m',
        'Taper',
        'Sweep · °',
        'Dihedral · °',
        'Thickness · %',
      ]
      keys.forEach((k, i) =>
        numeric(
          pick,
          captions[i],
          a.params?.[k] ?? params[k],
          ...Aero.limits[k],
          i < 3 ? 0.05 : 1,
          (v) => (a.params = { ...a.params, [k]: v })
        )
      )
    }
    for (const [key, title, lo, hi, step] of [
      ['pos', 'Translation · m', -100, 100, 0.05],
      ['rot', 'Rotation · °', -360, 360, 5],
      ['scale', 'Scale', -100, 100, 0.05],
    ]) {
      add(pick, 'h3', title)
      const group = add(pick, 'div')
      group.className = 'xyz'
      axes.forEach(
        (label, i) =>
          (numeric(group, label, a[key][i], lo, hi, step, (v) => {
            if (key !== 'scale' || Math.abs(v) >= 0.001) a[key][i] = v
          }).id = 'pos' + key + i)
      )
    }
    if (a.datum) for (let j = 0; j < 3; j++) $('pospos' + j).disabled = true
    const { size } = built.components[selected]
    add(pick, 'p', 'Bounds in mm\n' + size.map((x) => (1000 * x).toFixed(1)).join(' × '))
  }
  function insert(list) {
    A.check([...parts, ...list])
    remember()
    selected = parts.length
    parts.push(...list)
    refresh(true)
  }
  for (let i = 0; i < 6; i++) {
    const b = add($('library'), 'button', A.types[i])
    b.onclick = () => {
      try {
        insert([A.make(i)])
      } catch (e) {
        message(e.message)
      }
    }
  }
  $('duplicate').onclick = () => {
    try {
      const a = structuredClone(parts[selected])
      delete a.uid
      delete a.layoutLink
      delete a.browserSolid
      delete a.linkedPCB
      delete a.boardId
      delete a.boardStamp
      delete a.mateBounds
      delete a.datum
      delete a.delta
      a.name = (a.name + ' copy').slice(0, 70)
      a.pos[0] += 1
      insert([a])
    } catch (e) {
      message(e.message)
    }
  }
  $('deleteCAD').onclick = () => {
    remember()
    for (const q of parts)
      if (q.datum === parts[selected].uid) {
        delete q.mateBounds
        delete q.datum
        delete q.delta
      }
    parts.splice(selected, 1)
    selected = Math.min(selected, parts.length - 1)
    refresh()
  }
  $('mirror').onclick = () => {
    remember()
    const a = parts[selected],
      delta = built.components[selected].center[0] * 2
    if (Math.abs(a.pos[0] - delta) > 100) {
      message('Mirror outside translation range')
      return
    }
    a.pos[0] -= delta
    // A linked part takes its position from the datum, so move the offset with it.
    if (a.datum) delete a.mateBounds
    if (a.datum) a.delta = [a.delta[0] - delta, a.delta[1], a.delta[2]]
    a.scale[0] *= -1
    a.rot[1] *= -1
    a.rot[2] *= -1
    refresh()
  }
  let editing = null
  $('featuresOpen').onclick = () => {
    editing = null
    $('ftOp').disabled = false
    $('ftMake').textContent = 'Create feature'
    featureFields()
    $('features').showModal()
  }
  $('ftClose').onclick = () => $('features').close()
  function featureFields() {
    const op = $('ftOp').value,
      root = $('ftFields')
    root.replaceChildren()
    function field(title, id, defaultVal, choices) {
      const node = add(add(root, 'label', title), choices ? 'select' : 'input')
      node.id = 'ft' + id
      if (choices) for (const [k, v] of choices.entries()) node.add(new Option(v, k))
      else {
        node.type = 'number'
        node.step = 'any'
      }
      node.value = defaultVal
    }
    const axes = ['X', 'Y', 'Z']
    if (op.includes('pattern')) {
      field('Total instances', 'N', 4)
      field('Axis', 'Axis', op === 'Linear pattern' ? 0 : 2, axes)
      field(op === 'Linear pattern' ? 'Spacing · mm' : 'Radius · mm', 'Gap', 100)
      $('ftNote').textContent =
        'Select a part first. Copies follow its translation. Circular patterns keep orientation and use the selected part as the first point on the ring.'
    } else if (op === 'Mate bounds') {
      field(
        'Reference part',
        'Ref',
        selected === 0 ? 1 : 0,
        parts.map((a, i) => i + 1 + ' · ' + a.name)
      )
      field('Axis', 'Axis', 2, axes)
      field('Alignment', 'Side', 0, [
        'Minimum to maximum',
        'Maximum to minimum',
        'Center to center',
        'Minimum to minimum',
        'Maximum to maximum',
      ])
      field('Signed offset · mm', 'Gap', 0)
      $('ftNote').textContent =
        'Follow world bounding planes. The gap updates after resizing or rotating. Edit it in Properties.'
    } else {
      field(
        ['Block', 'Plate'].includes(op)
          ? 'Width · mm'
          : op === 'Hex'
            ? 'Across corners · mm'
            : 'Base diameter · mm',
        'X',
        50
      )
      if (['Block', 'Plate', 'Taper'].includes(op))
        field(['Block', 'Plate'].includes(op) ? 'Depth · mm' : 'Top diameter · mm', 'Y', 30)
      field('Height · mm', 'H', 12)
      if (op === 'Plate') field('Corner radius · mm', 'Radius', 3)
      if (op !== 'Block') field('Through bore Ø · mm', 'Bore', 0)
      $('ftNote').textContent =
        'Creates a closed solid on XY at the origin. Choose a material in Properties.'
    }
  }
  $('ftOp').onchange = featureFields
  $('ftMake').onclick = () => {
    try {
      const op = $('ftOp').value,
        a = parts[selected]
      function num(k) {
        const v = $('ft' + k).valueAsNumber
        if (!Number.isFinite(v)) throw Error('Enter a finite dimension')
        return v
      }
      if (op.includes('pattern') || op === 'Mate bounds') {
        if (!a) throw Error('Select a component first')
        const j = +$('ftAxis').value,
          g = num('Gap') / 1000
        if (op === 'Mate bounds') {
          const i = +$('ftRef').value,
            q = parts[i]
          if (!q || q === a) throw Error('Choose another component')
          const [s, r] = [
            ['lo', 'hi'],
            ['hi', 'lo'],
            ['center', 'center'],
            ['lo', 'lo'],
            ['hi', 'hi'],
          ][+$('ftSide').value]
          const delta = a.pos.map((v, k) => v - q.pos[k])
          delta[j] += built.components[i][r][j] - built.components[selected][s][j] + g
          const next = structuredClone(parts)
          Object.assign(next[selected], {
            datum: q.uid,
            delta,
            mateBounds: { axis: j, own: s, reference: r, gap: g },
          })
          resolveAssembly(next)
          remember()
          parts = next
          refresh(true)
        } else {
          const n = num('N')
          if (!Number.isInteger(n) || n < 2 || n + parts.length > 49 || Math.abs(g) < 1e-6)
            throw Error('Use 2 or more instances, up to 48 total parts, with nonzero spacing.')
          const list = []
          for (let i = 1; i < n; i++) {
            const copy = structuredClone(a),
              t = (i * 2 * Math.PI) / n
            delete copy.uid
            delete copy.mateBounds
            copy.datum = a.uid
            copy.delta = [0, 0, 0]
            copy.name = (a.name + ' · ' + (i + 1)).slice(0, 70)
            if (op === 'Linear pattern') copy.delta[j] = g * i
            else {
              copy.delta[(j + 1) % 3] = g * (Math.cos(t) - 1)
              copy.delta[(j + 2) % 3] = g * Math.sin(t)
            }
            list.push(copy)
          }
          Components.resolve([...parts, ...list])
          insert(list)
        }
      } else {
        const x = num('X'),
          y = $('ftY') ? num('Y') : x,
          h = num('H'),
          bore = $('ftBore') ? num('Bore') : 0
        if (op === 'Hex' && bore >= x * Math.cos(Math.PI / 6)) throw Error('Bore reaches the flats')
        const r = $('ftRadius') ? num('Radius') : 0
        const recipe = { op, X: x, Y: y, H: h, Bore: bore, Radius: r },
          shape = Hardware.solid(op, x, y, h, bore, r)
        if (editing) {
          const list = parts.map((a) => (a === editing ? { ...a, shape, recipe } : a))
          A.check(list)
          Components.resolve(list)
          remember()
          parts = list
          refresh(true)
        } else
          insert([{ ...A.make(7), name: op + ' ' + (parts.length + 1), recipe, shape, role: 3 }])
      }
      $('features').close()
    } catch (e) {
      $('ftNote').textContent = e.message
    }
  }
  function reset(list) {
    if (!parts) restore(null)
    token++
    remember()
    set({ parts: list, params: { ...Aero.defaults }, selected: -1 })
    spread = false
    $('spread').textContent = 'Explode'
    refresh(true)
  }
  $('blank').onclick = () => reset([])
  $('factory').onclick = () => reset(A.initial())
  $('wingDxf').onclick = () => {
    const lines = [
      0,
      'SECTION',
      2,
      'HEADER',
      9,
      '$INSUNITS',
      70,
      4,
      0,
      'ENDSEC',
      0,
      'SECTION',
      2,
      'ENTITIES',
    ]
    const line = (a, b) =>
      lines.push(
        0,
        'LINE',
        8,
        'WING',
        10,
        a[0] * 1000,
        20,
        a[1] * 1000,
        11,
        b[0] * 1000,
        21,
        b[1] * 1000
      )
    for (const c of built.components.filter((c) => c.part.role === 1)) {
      const points = []
      A.planform(c.mesh, points)
      const ring = points.map(([x, y]) => [x, y]).concat(points.reverse().map(([x, , y]) => [x, y]))
      for (let i = 0; i < ring.length; i++) line(ring[i], ring[(i + 1) % ring.length])
    }
    if (!geometry.wing.area) {
      message('Assign a wing before drawing its projected outline.')
      return
    }
    downloadText('wing-outline-mm.dxf', [...lines, 0, 'ENDSEC', 0, 'EOF'].join('\r\n') + '\r\n')
  }
  function loadSettings(base) {
    if (parts) remember()
    const list = structuredClone(base.assembly || A.initial())
    if (!base.assembly) for (const a of list) a.mass *= base.mass / 930
    set({
      parts: list,
      params: Object.fromEntries(Object.keys(Aero.defaults).map((k) => [k, base[k]])),
      selected: -1,
    })
    $('modelTab').click()
    refresh(true)
  }
  $('editActive').onclick = $('fromFlight').onclick = () => loadSettings(p)
  $('stlOut').onclick = () => {
    try {
      const exporting = selected < 0 ? built.components : [built.components[selected]]
      if (exporting.some((c) => c.part.shape?.previewNote))
        throw Error(
          'Reduced board preview. Select a complete CAD part or export the board from PCB layout.'
        )
      const result = A.stl(exporting)
      downloadText(selected < 0 ? 'assembly-m.stl' : 'part-m.stl', result.text)
      message(
        result.count +
          ' triangles in metres · ' +
          result.badEdges +
          ' suspect edges · Check shell intersections and normals in external mesher.'
      )
    } catch (e) {
      message(e.message)
    }
  }
  $('sheet').onclick = () => {
    const items = built.components.filter((item, i) =>
      selected >= 0 ? i === selected : !parts[i].hidden
    )
    const faces = items.flatMap((item) => item.mesh)
    if (!faces.length) return message('Select a part or show the assembly first')
    const canvas = document.createElement('canvas')
    canvas.width = 2400
    canvas.height = 1700
    const ctx = canvas.getContext('2d'),
      box = A.bounds(faces)
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 2400, 1700)
    ctx.strokeStyle = '#363636'
    ctx.strokeRect(36, 36, 2328, 1628)
    ctx.fillStyle = '#2a2a2a'
    const paper = document.getElementById('swPaper'),
      word = document.getElementById('swPrint')
    if (paper.naturalWidth) ctx.drawImage(paper, 65, 53, 63, 72)
    if (word.naturalWidth) {
      ctx.save()
      ctx.filter = 'brightness(0)'
      ctx.drawImage(word, 148, 73, 160, 32)
      ctx.restore()
    }
    ctx.font = 'bold 32px system-ui'
    ctx.fillText('/   ' + (selected >= 0 ? parts[selected].name : 'Visible assembly'), 331, 100)
    ctx.font = '23px monospace'
    ctx.fillText('REFERENCE ONLY    /    WORLD BOUNDS IN MM    /    NOT TO SCALE', 78, 1620)
    const sizes = box.size.map((v) => (v * 1000).toFixed(3))
    for (const [i, [title, yaw, tilt, u, v]] of [
      ['TOP', 0, Math.PI / 2, 0, 1],
      ['ISOMETRIC', 2.53, 0.56, 0, 1],
      ['FRONT', Math.PI, 0, 0, 2],
      ['SIDE', Math.PI / 2, 0, 1, 2],
    ].entries()) {
      const x = 620 + 1160 * (i % 2),
        y = 460 + 700 * Math.floor(i / 2)
      const scale =
        i === 1
          ? 560 / Math.hypot(...box.size)
          : Math.min(940 / box.size[u], 530 / box.size[v], 1e8)
      Airframe.draw(ctx, faces, x, y, scale, yaw, tilt, 0, 0, {
        cad: true,
        drafting: true,
        ortho: true,
        center: box.center,
        selected: -1,
      })
      ctx.fillText(
        title + (i === 1 ? '' : '    ' + sizes[u] + ' × ' + sizes[v] + ' mm'),
        x - 495,
        y + 326
      )
    }
    canvas.toBlob((blob) => {
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'reference-views.png'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    })
  }
  $('surface').onclick = () => downloadText('draft.obj', Airframe.obj(built.faces))
  function flightStatus() {
    $('flightDesign').hidden = !parts
    if (!parts) return
    const same =
      JSON.stringify(p?.assembly) === JSON.stringify(parts) &&
      Object.entries(params).every(([k, v]) => k === 'mass' || p?.[k] === v)
    $('flightRevision').textContent = same
      ? 'Flight uses current CAD'
      : 'CAD draft · ' + parts.length + ' parts. Flight retains the prior run.'
    $('useDraft').hidden = same
  }
  function flightIssue(text, preview = false) {
    if ($('designer').hidden) $('modelTab').click()
    message(text)
    const dialog = add(document.body, 'dialog')
    dialog.id = 'cadFlightIssue'
    dialog.setAttribute('aria-labelledby', 'cadFlightTitle')
    dialog.setAttribute('aria-describedby', 'cadFlightReason')
    add(dialog, 'strong', 'Cannot start this flight').id = 'cadFlightTitle'
    add(dialog, 'p', text).id = 'cadFlightReason'
    const actions = add(dialog, 'div')
    actions.className = 'buttons'
    add(actions, 'button', 'Back to CAD').onclick = () => dialog.close()
    if (preview)
      add(actions, 'button', 'Preview in World').onclick = () => {
        dialog.close()
        $('worldCAD').click()
      }
    dialog.onclose = () => dialog.remove()
    dialog.showModal()
  }
  async function applyAssembly(fly) {
    if (!ready || $('send').disabled) return
    try {
      if (!parts) restore(null)
      if (sketch)
        return flightIssue('Finish or cancel the open sketch before testing the assembly.')
      // Recompute from the current draft, including mounted hardware and any last input edit.
      const { flight, issue } = rebuild()
      if (issue)
        return flightIssue(
          issue,
          parts.some((q) => Number.isInteger(q.reference))
        )
      const saveReference = fly && rows.length > 1 && !pin
      if (
        rows.length > 1 &&
        !saveReference &&
        !confirm('Start a new run with this assembly? Export the current run first to keep it.')
      )
        return
      if (fly && !Scenery.detailed()) {
        const draft = built
        $('send').disabled = true
        message('Loading terrain for the test flight…')
        await Scenery.detail()
        // A slow terrain download must never launch a changed model or steal focus.
        if (
          $('designer').hidden ||
          draft !== built ||
          sketch ||
          document.querySelector('dialog[open]')
        ) {
          if (!$('designer').hidden && !sketch)
            message('Flight cancelled. Check the current draft and select Test in flight to retry.')
          return
        }
      }
      const previous = saveReference && { p: { ...p }, rows }
      const model = { ...flight, assembly: structuredClone(parts) }
      launch(model)
      if (previous) pin = previous
      $('preset').selectedIndex = 3
      populate(model)
      $('flyTab').click()
      if (fly) start()
    } catch (err) {
      if (!fly || !$('designer').hidden) flightIssue(err.message)
    } finally {
      $('send').disabled = false
    }
  }
  $('useDraft').onclick = () => applyAssembly(false)
  $('inspectCad').onclick = () => $('modelTab').click()
  $('send').onclick = () => applyAssembly(true)
  function tool(r) {
    rotate = r
    $('moveCAD').setAttribute('aria-pressed', !rotate)
    $('orbitCAD').setAttribute('aria-pressed', rotate)
  }
  $('moveCAD').onclick = () => tool(false)
  $('orbitCAD').onclick = () => tool(true)
  function camera(i) {
    if (i < 4)
      [yaw, tilt] = [
        [2.53, 0.56],
        [0, Math.PI / 2],
        [Math.PI, 0],
        [Math.PI / 2, 0],
      ][i]
    if (i === 4) fitView()
    request()
  }
  Array.from($('camera').children)
    .slice(0, 5)
    .forEach(
      (b, i) =>
        (b.onclick = () => {
          if (!sketch) camera(i)
        })
    )
  $('spread').onclick = () => {
    spread = !spread
    $('spread').textContent = spread ? 'Assemble' : 'Explode'
    request()
  }
  scene.oncontextmenu = (e) => e.preventDefault()
  scene.onpointerdown = (e) => {
    if (!built) return
    const x = e.offsetX,
      y = e.offsetY
    if (sketch && !e.shiftKey && e.button !== 1) {
      const q = pointAt(x, y)
      if (mode !== 'Line') {
        if (!anchor) {
          anchor = q
          hoverPoint = q
          request()
          return
        }
        try {
          const result = primitive(mode, anchor, q)
          replaceLoop(result, false)
        } catch (err) {
          skUpdate(err.message)
        }
        return
      }
      vertexDrag = sketch.findIndex(([u, v]) => (Math.hypot(u - q[0], v - q[1]) * scale) / 1000 < 9)
      if (vertexDrag < 0) newPoint(q)
      else {
        dragChanged = false
        selectVertex(vertexDrag)
        scene.setPointerCapture(e.pointerId)
      }
      return
    }
    const handle = handles.find(({ u }) => Math.hypot(u[0] - x, u[1] - y) < 12)
    const pixel = handle ? selected : hit?.(x, y)
    const id = pixel >= 1024 ? selected : pixel
    if (pixel >= 1024 && e.button === 0 && !e.shiftKey && parts[selected]?.layoutLink) {
      LayoutDesk.pickChip(pixel - 1024)
      properties()
      request()
      return
    }
    const type =
      e.shiftKey || e.button === 1
        ? 'pan'
        : rotate || e.button === 2 || !(id >= 0) || spread
          ? 'rotate'
          : 'move'
    if (type === 'move' && selected !== id) select(id)
    dragging = {
      x,
      y,
      id,
      menu: e.button === 2 && [e.clientX, e.clientY],
      moved: 0,
      type,
      axis: handle?.j,
      yaw,
      tilt,
      pan: [...pan],
      before: snapshot(),
      base: parts[id]?.pos.slice(),
      changed: false,
    }
    scene.setPointerCapture(e.pointerId)
  }
  scene.onpointermove = (e) => {
    if (sketch && !dragging) {
      hoverPoint = pointAt(e.offsetX, e.offsetY)
      if (vertexDrag >= 0 && hoverPoint.every((x) => Math.abs(x) <= 1e5)) {
        if (!dragChanged) checkpoint()
        dragChanged = true
        sketch[vertexDrag] = hoverPoint
        selectVertex(vertexDrag)
        updateKernel()
      }
      request()
      return
    }
    if (!dragging) return
    const d = dragging,
      dx = e.offsetX - d.x,
      dy = e.offsetY - d.y
    d.moved = Math.max(d.moved, Math.hypot(dx, dy))
    if (d.type === 'pan') pan = [d.pan[0] + dx, d.pan[1] + dy]
    else if (d.type === 'rotate') {
      yaw = d.yaw + dx * 0.009
      tilt = clamp(d.tilt + dy * 0.008, -Math.PI / 2, Math.PI / 2)
    } else {
      if (!d.changed && Math.hypot(dx, dy) < 2) return
      d.changed = true
      const ca = Math.cos(yaw),
        sa = Math.sin(yaw),
        ce = Math.cos(tilt),
        se = Math.sin(tilt)
      const vec = [
          [ca, -sa * se],
          [-sa, -ca * se],
          [0, -ce],
        ],
        lock = d.axis ?? $('axis').selectedIndex - 1
      const part = parts[selected]
      part.pos = d.base.map((v, j) => {
        if (lock >= 0 && j !== lock) return v
        const [a, b] = vec[j],
          len = a * a + b * b
        if (lock === j && len < 0.005) return v
        return clamp(snap(v + (dx * a + dy * b) / scale / (lock < 0 ? 1 : len)), -100, 100)
      })
      try {
        resolveAssembly(parts)
      } catch (e) {
        part.pos = d.base.slice()
        resolveAssembly(parts)
        message(e.message)
      }
      for (let j = 0; j < 3; j++) $('pospos' + j).value = +part.pos[j].toFixed(4)
      built = A.build(parts, params)
    }
    request()
  }
  scene.onlostpointercapture = () => {
    if (sketch && vertexDrag >= 0) skUpdate()
    vertexDrag = -1
    if (dragging?.changed) {
      remember(dragging.before)
      refresh()
    }
    // A right click that did not turn into an orbit drag opens the menu.
    if (dragging?.menu && dragging.moved < 4) partMenu(dragging.id ?? -1, ...dragging.menu)
    dragging = null
  }
  scene.onwheel = (e) => {
    e.preventDefault()
    const old = zoom
    zoom = clamp(zoom * Math.exp(-e.deltaY * 0.001), 0.08, 250)
    const dx = e.offsetX - scene.clientWidth / 2,
      dy = e.offsetY - scene.clientHeight / 2
    pan = [dx - ((dx - pan[0]) * zoom) / old, dy - ((dy - pan[1]) * zoom) / old]
    request()
  }
  window.addEventListener('keydown', (e) => {
    if (
      $('designer').hidden ||
      e.target.matches('input,select,textarea') ||
      document.querySelector('dialog[open]')
    )
      return
    const command = e.metaKey || e.ctrlKey,
      letter = e.key.toLowerCase()
    if (sketch) {
      if (
        ['Backspace', 'Delete', 'Escape', 'Enter'].includes(e.key) ||
        (command && ['z', 'y'].includes(letter))
      ) {
        e.preventDefault()
        if (e.key === 'Delete' && vertex >= 0) return $('skDelete').click()
        if (command && ['z', 'y'].includes(letter))
          return $(e.shiftKey || letter === 'y' ? 'skForward' : 'skBack').click()
        if (e.key === 'Escape' && mode !== 'Line') return sketchTool('Line')
        if (e.key === 'Enter' && anchor) return skUpdate('Place the second point first.')
        $(
          e.key === 'Escape' ? 'cancelDraw' : e.key === 'Enter' ? 'extrude' : 'removeVertex'
        ).click()
      }
      return
    }
    if (command && letter === 'z') {
      e.preventDefault()
      $(e.shiftKey ? 'redoCAD' : 'undoCAD').click()
    }
    if (command && letter === 'y') {
      e.preventDefault()
      $('redoCAD').click()
    }
    if (command && letter === 'd' && selected >= 0) {
      e.preventDefault()
      $('duplicate').click()
    }
    if (command || e.altKey) return
    if (!command && letter === 'f') e.shiftKey ? focusPart() : camera(4)
    if (letter === 'h' && selected >= 0 && !sketch)
      visibility((a, j) => (j === selected ? !a.hidden : a.hidden))
    if ((e.key === 'Delete' || e.key === 'Backspace') && selected >= 0) $('deleteCAD').click()
    if (e.key === 'Escape') {
      sketch = null
      $('drawTools').hidden = true
      select(-1)
      message(hint())
    }
    if (['x', 'y', 'z'].includes(e.key))
      $('axis').selectedIndex = axes.indexOf(e.key.toUpperCase()) + 1
  })
  let loops = [],
    loopId = 0,
    editId = -1,
    editTarget,
    editKey = '',
    vertexDrag = -1,
    hoverPoint
  const mm = (x) => Math.round(10000 * x) / 10000
  let vertex = -1,
    dragChanged = false
  function selectVertex(i) {
    vertex = i
    $('skEdit').hidden = i < 0
    if (i >= 0) {
      $('skVertex').textContent = 'Vertex ' + (i + 1) + ' · ' + $('skPlane').value + ' · mm'
      $('skU').value = sketch[i][0]
      $('skV').value = sketch[i][1]
      $('skSplit').disabled = sketch.length < 2 || sketch.length >= 512
    }
    request()
  }
  $('skMove').onclick = sketchAction(() => {
    const p = [$('skU').valueAsNumber, $('skV').valueAsNumber]
    if (!p.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e5))
      throw Error('Enter two valid coordinates')
    checkpoint()
    sketch[vertex] = p
    skUpdate()
  })
  $('skDelete').onclick = () => {
    checkpoint()
    sketch.splice(vertex, 1)
    selectVertex(-1)
    skUpdate()
  }
  $('skSplit').onclick = () => {
    const a = sketch[vertex],
      b = sketch[(vertex + 1) % sketch.length]
    checkpoint()
    sketch.splice(
      vertex + 1,
      0,
      a.map((x, i) => (x + b[i]) / 2)
    )
    selectVertex(vertex + 1)
    skUpdate()
  }
  let mode = 'Line',
    anchor = null
  const undoLoops = [],
    redoLoops = []
  function historyState() {
    return { loops: structuredClone(loops), loopId }
  }
  function syncHistory() {
    $('skBack').disabled = !undoLoops.length
    $('skForward').disabled = !redoLoops.length
  }
  function checkpoint() {
    undoLoops.push(historyState())
    if (undoLoops.length > 60) undoLoops.shift()
    redoLoops.length = 0
    syncHistory()
  }
  function restoreLoop(src, dst) {
    if (!src.length) return
    dst.push(historyState())
    const state = src.pop()
    loops = state.loops
    activeLoop(state.loopId)
    fitSketch()
    syncHistory()
  }
  $('skBack').onclick = () => restoreLoop(undoLoops, redoLoops)
  $('skForward').onclick = () => restoreLoop(redoLoops, undoLoops)
  function sketchTool(name) {
    selectVertex(-1)
    mode = name
    anchor = null
    $('sideRow').hidden = name !== 'Polygon'
    for (const button of $('skModes').children)
      button.setAttribute('aria-pressed', button.dataset.mode === name)
    $('skGuide').textContent =
      name === 'Line'
        ? 'Click points. The outline closes automatically. Drag handles to edit.'
        : (['Disc', 'Polygon'].includes(name)
            ? 'Pick center, then rim.'
            : 'Pick two opposite corners.') + ' Replaces active loop. Esc resets tool.'
    request()
  }
  for (const button of $('skModes').children) button.onclick = () => sketchTool(button.dataset.mode)
  function primitive(name, a, b) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      rad = Math.hypot(dx, dy)
    if (name === 'Polygon' || name === 'Disc') {
      const count = name === 'Polygon' ? $('skSides').valueAsNumber : 64
      if (!Number.isInteger(count) || count < 3 || count > 96) throw Error('Choose 3 to 96 sides')
      if (!rad) throw Error('Pick a different rim point')
      return Array.from({ length: count }, (_, i) => {
        const t = Math.atan2(dy, dx) + (2 * Math.PI * i) / count
        return [a[0] + rad * Math.cos(t), a[1] + rad * Math.sin(t)]
      })
    }
    if (!dx || !dy) throw Error('Pick opposite corners with nonzero width and height')
    if (name === 'Box') return [a, [b[0], a[1]], b, [a[0], b[1]]]
    const x = a[0] + dx / 2,
      y = a[1] + dy / 2,
      w = Math.abs(dx / 2),
      h = Math.abs(dy / 2)
    if (name === 'Ellipse' || w === h)
      return Array.from({ length: 64 }, (_, i) => [
        x + w * Math.cos((i * Math.PI) / 32),
        y + h * Math.sin((i * Math.PI) / 32),
      ])
    const r = Math.min(w, h)
    return [1, -1].flatMap((sign) =>
      Array.from({ length: 33 }, (_, i) => {
        const t = (i / 32 - 0.5) * Math.PI + (h > w ? Math.PI / 2 : 0)
        return [x + sign * (w - r + r * Math.cos(t)), y + sign * (h - r + r * Math.sin(t))]
      })
    )
  }
  function operation() {
    const op = $('skOp').value,
      spin = op === 'revolve',
      axis = +$('skAxis').value
    for (const [id, show] of Object.entries({
      axis: spin,
      line: spin,
      angle: spin || op === 'twist',
      depth: !spin,
      size: op === 'taper',
      du: op === 'oblique',
      dv: op === 'oblique',
    }))
      $(id + 'Row').hidden = !show
    $('axisName').textContent = $('skPlane').value[1 - axis] + ' · mm'
    $('skFree').disabled = op !== 'extrude'
    $('extrude').textContent = editId < 0 ? $('skOp').selectedOptions[0].textContent : 'Rebuild'
  }
  $('skOp').onchange = () => {
    $('skAngle').value = $('skOp').value === 'twist' ? 45 : 360
    skUpdate()
  }
  $('skAxis').onchange = () => {
    $('skLine').value = ''
    skUpdate()
  }
  $('revolve').onclick = () => {
    if (!sketch) startSketch()
    if ($('skOp').value !== 'revolve') {
      $('skOp').value = 'revolve'
      $('skOp').onchange()
    }
  }
  function previewMesh({ points, index }) {
    const el = $('skPreview'),
      c = el.getContext('2d'),
      vertices = []
    let lo = Infinity,
      hi = -Infinity,
      top = Infinity,
      bottom = -Infinity
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i],
        y = points[i + 1],
        z = points[i + 2]
      const u = 0.8 * x - 0.6 * y,
        v = 0.3 * x + 0.4 * y - 0.866 * z
      vertices.push([u, v, 0.52 * x + 0.693 * y + 0.5 * z])
      lo = Math.min(lo, u)
      hi = Math.max(hi, u)
      top = Math.min(top, v)
      bottom = Math.max(bottom, v)
    }
    const scale = Math.min(385 / (hi - lo), 211 / (bottom - top))
    const faces = []
    for (let i = 0; i < index.length; i += 3) {
      const a = vertices[index[i]],
        b = vertices[index[i + 1]],
        d = vertices[index[i + 2]]
      const p = b.map((v, j) => v - a[j]),
        q = d.map((v, j) => v - a[j])
      const nz = p[0] * q[1] - p[1] * q[0]
      if (nz >= 0) continue
      const nx = p[1] * q[2] - p[2] * q[1],
        ny = p[2] * q[0] - p[0] * q[2]
      const light = 112 + (115 * (0.38 * nx + 0.68 * ny - 0.59 * nz)) / Math.hypot(nx, ny, nz)
      faces.push([a[2] + b[2] + d[2], light, a, b, d])
    }
    c.clearRect(0, 0, 440, 250)
    c.lineWidth = 0.85
    for (const [, l, ...v] of faces.sort((a, b) => a[0] - b[0])) {
      c.fillStyle = c.strokeStyle = 'rgb(' + l + ',' + (l + 6) + ',' + (l + 11) + ')'
      c.beginPath()
      for (const [x, y] of v)
        c.lineTo(220 + scale * (x - (lo + hi) / 2), 125 + scale * (y - (top + bottom) / 2))
      c.closePath()
      c.fill()
      c.stroke()
    }
    el.hidden = false
  }

  function profileData() {
    const feature = $('skOp').value
    const fields =
      feature === 'revolve'
        ? {
            axis: +$('skAxis').value,
            line: $('skLine').value === '' ? null : $('skLine').valueAsNumber,
            angle: $('skAngle').valueAsNumber,
          }
        : feature === 'taper'
          ? { endScale: $('skSize').valueAsNumber }
          : feature === 'twist'
            ? { angle: $('skAngle').valueAsNumber }
            : feature === 'oblique'
              ? { du: $('skDu').valueAsNumber, dv: $('skDv').valueAsNumber }
              : {}

    return {
      ...fields,
      feature,
      loops,
      plane: $('skPlane').value,
      depth: feature === 'revolve' ? 20 : $('ftDepth').valueAsNumber,
      edge: $('skEdgeMode').value,
      radius: $('skEdgeMode').value === 'sharp' ? 2 : $('skRadius').valueAsNumber,
      offset: $('skOffset').valueAsNumber,
    }
  }
  function checkDrawing(q) {
    if (
      !q ||
      !['XY', 'XZ', 'YZ'].includes(q.plane) ||
      !Array.isArray(q.loops) ||
      !q.loops.length ||
      q.loops.length > 17 ||
      q.loops.some(
        (r) =>
          !Array.isArray(r) ||
          r.length > 512 ||
          r.some(
            (pt) =>
              !Array.isArray(pt) ||
              pt.length !== 2 ||
              pt.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e5)
          )
      )
    )
      throw Error('Invalid sketch data')
  }
  function activeLoop(i) {
    sketchTool('Line')
    loopId = i
    sketch = loops[i]
    $('skLoop').replaceChildren(
      ...loops.map((r, k) => new Option(k ? 'Cut ' + k : 'Outside profile', k))
    )
    $('skLoop').selectedIndex = i
    $('delCut').disabled = i === 0
    hoverPoint = null
    skUpdate()
  }
  let pending,
    solidJob,
    solidKey,
    previewId = 0
  function kernel(q) {
    const k = JSON.stringify(q)
    if (!solidJob || solidKey !== k) {
      solidKey = k
      solidJob = Live.job('solid', q).catch((e) => {
        if (solidKey === k) solidJob = null
        throw e
      })
    }
    return solidJob
  }
  function updateKernel() {
    const id = ++previewId
    clearTimeout(pending)
    if (!sketch) return
    request()
    const q = profileData(),
      note = $('skKernel')
    $('skRadiusRow').hidden = q.edge === 'sharp'
    $('skPreview').hidden = true
    note.removeAttribute('data-error')
    note.textContent =
      q.feature === 'extrude' && Live.connected()
        ? 'FreeCAD · waiting for closed profile'
        : 'Waiting for closed profile'
    if (loops.some((r) => r.length < 3)) return
    pending = setTimeout(async () => {
      try {
        Profiles.extrude(q)
        if (q.feature !== 'extrude' || !Live.connected()) {
          const mesh = Live.preview(q)
          const solid = Components.properties({ shape: mesh, profile: q })
          if (!solid) throw Error('Open mesh. Adjust the profile or axis.')
          const { volume } = solid
          previewMesh(mesh)
          window.MoveCoach?.queue('Sketch', {
            operation: q.feature,
            vertices: q.loops.flat().length,
            volume: volume * 1e6,
          })
          note.textContent = solid.method + ' · ' + (volume * 1e6).toFixed(3) + ' cm³'
          return
        }
        note.textContent = 'FreeCAD · rebuilding…'
        const result = await kernel(q)
        if (id === previewId)
          note.textContent =
            'FreeCAD ' +
            result.version +
            ' · valid solid\n' +
            (result.volume / 1000).toFixed(3) +
            ' cm³   /   ' +
            (result.area / 100).toFixed(2) +
            ' cm²'
      } catch (e) {
        if (id === previewId) {
          note.textContent = e.message
          note.dataset.error = ''
          if (q.feature !== 'extrude' || !Live.connected())
            window.MoveCoach?.queue('Sketch', {
              operation: q.feature,
              vertices: q.loops.flat().length,
              problem: e.message,
            })
        }
      }
    }, 160)
  }
  for (const k of [
    'ftDepth',
    'skOffset',
    'skRadius',
    'skEdgeMode',
    'skLine',
    'skAngle',
    'skSize',
    'skDu',
    'skDv',
  ])
    $(k).addEventListener('input', updateKernel)
  window.addEventListener('engineschanged', () => {
    solidJob = null
    updateKernel()
  })
  function skUpdate(note = '') {
    if (!sketch) return
    operation()
    updateKernel()
    $('skHelp').removeAttribute('data-error')
    $('skState').textContent = sketch.length + ' points'
    $('skHelp').textContent =
      note ||
      (sketch.length < 3
        ? 'Draw at least three points or insert a shape.'
        : {
            extrude: 'Negative depth reverses direction.',
            revolve:
              'Dashed line is the axis. Clear its position for Auto. Negative angles reverse the turn.',
            twist: 'Rotates about the center of the profile bounds.',
            taper: 'End size scales the profile and holes about the bounds center.',
            oblique: 'U and V follow the two plane axes.',
          }[$('skOp').value])
    const plane = $('skPlane').value
    $('skX').setAttribute('aria-label', plane[0] + ' coordinate in mm')
    $('skY').setAttribute('aria-label', plane[1] + ' coordinate in mm')
    $('skPoint').textContent = 'Add point (' + $('skPlane').value.split('').join(', ') + ')'
    request()
  }
  function fitSketch() {
    if (!sketch) return
    const all = loops.flat()
    const q = profileData()
    if (q.feature === 'revolve' && all.length && Number.isFinite(q.line)) {
      const point = all[0].slice()
      point[1 - q.axis] = q.line
      all.push(point)
    }
    const ext = [0, 1].map((i) => all.map((p) => p[i] / 1000))
    center = all.length
      ? [...ext.map((vals) => (Math.min(...vals) + Math.max(...vals)) / 2), 0]
      : [0, 0, 0]
    radius = all.length
      ? Math.max(0.005, ...ext.map((vals) => (Math.max(...vals) - Math.min(...vals)) * 0.64))
      : 0.12
    pan = [0, 0]
    zoom = 1
    yaw = 0
    tilt = Math.PI / 2
    request()
  }
  function sameEditTarget() {
    // Copies can have identical profiles. Old projects may not have UIDs yet.
    const target = parts[editId]
    return (
      target?.profile &&
      (target === editTarget || target.uid === editTarget) &&
      JSON.stringify(target.profile) === editKey
    )
  }
  function startSketch(q = { plane: 'XY', depth: 20, offset: 0, loops: [[]] }, edit = -1) {
    checkDrawing(q)
    loops = structuredClone(q.loops)
    editId = edit
    editTarget = parts[edit]?.uid || parts[edit]
    editKey = edit < 0 ? '' : JSON.stringify(parts[edit]?.profile)
    $('skPlane').value = q.plane
    undoLoops.length = redoLoops.length = 0
    syncHistory()
    $('skOp').value = q.feature || 'extrude'
    $('skAxis').value = q.axis ?? 1
    $('skLine').value = q.line ?? ''
    $('skAngle').value = q.angle ?? 360
    $('skSize').value = q.endScale ?? 60
    $('skDu').value = q.du ?? 15
    $('skDv').value = q.dv ?? 0
    $('ftDepth').value = q.depth ?? 20
    $('skEdgeMode').value = q.edge || 'sharp'
    $('skRadius').value = q.radius ?? 2
    $('skOffset').value = q.offset
    $('drawTools').hidden = false
    $('drawTools').parentElement.scrollTop = 0
    $('shapePalette').parentElement.scrollTop = 0
    $('extrude').textContent = editId < 0 ? 'Extrude' : 'Rebuild'
    $('skSlice').disabled = selected < 0
    isolated = false
    activeLoop(0)
    fitSketch()
    message('Sketch · click or enter points in millimetres. Enter builds the solid. Esc cancels.')
  }
  function stopSketch() {
    sketch = null
    updateKernel()
    loops = []
    vertexDrag = -1
    hoverPoint = null
    editId = -1
    editTarget = undefined
    $('drawTools').hidden = true
    camera(0)
    fitView()
    tree()
    message(hint())
    window.dispatchEvent(new Event('sketchclosed'))
    request()
  }
  function sketchAction(fn) {
    return () => {
      try {
        fn()
      } catch (err) {
        skUpdate(err.message)
      }
    }
  }
  function xy() {
    return ['skX', 'skY'].map((id) => $(id).valueAsNumber)
  }
  function pointAt(x, y) {
    const step = +$('skGrid').value
    return [
      center[0] + (x - scene.clientWidth / 2 - pan[0]) / scale,
      center[1] - (y - scene.clientHeight / 2 - pan[1]) / scale,
    ].map((v) => mm(step ? Math.round((v * 1000) / step) * step : v * 1000))
  }
  function newPoint(q) {
    if (sketch.length >= 512 || q.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e5))
      return skUpdate('Use at most 512 points within ±100000 mm')
    checkpoint()
    selectVertex(-1)
    sketch.push(q)
    skUpdate()
  }
  function replaceLoop(r, fit = true) {
    const candidate = loops.slice()
    candidate[loopId] = r
    checkDrawing({ ...profileData(), loops: candidate })
    checkpoint()
    loops = candidate
    activeLoop(loopId)
    if (fit) fitSketch()
  }
  function paintSketch(c, project) {
    const toScreen = ([x, y]) => project([x / 1000, y / 1000, 0])
    c.save()
    c.lineWidth = 1.7
    c.strokeStyle = '#252525'
    c.beginPath()
    let drawn = loops
    try {
      drawn = Live.rounded(profileData())
    } catch {
      /* show raw sketch until valid */
    }
    for (const r of drawn) {
      r.forEach((q, i) => {
        const p = toScreen(q)
        if (i) c.lineTo(...p)
        else c.moveTo(...p)
      })
      c.closePath()
    }
    c.fillStyle = '#38342a20'
    c.fill('evenodd')
    c.stroke()
    const x = sketch.map((q) => q[0]),
      y = sketch.map((q) => q[1])
    if (x.length > 1) {
      c.font = '12px monospace'
      c.fillStyle = '#161616'
      const [a, b] = toScreen([Math.min(...x), Math.max(...y)])
      c.fillText(
        mm(Math.max(...x) - Math.min(...x)) + ' × ' + mm(Math.max(...y) - Math.min(...y)) + ' mm',
        a,
        b - 12
      )
    }
    for (const q of sketch) {
      const [x, y] = toScreen(q)
      c.fillStyle = q === sketch[vertex] ? '#ef982d' : '#fff'
      c.fillRect(x - 3, y - 3, 6, 6)
      c.strokeRect(x - 3, y - 3, 6, 6)
    }
    const data = profileData()
    c.save()
    c.setLineDash([9, 5])
    c.strokeStyle = '#a7500a'
    c.lineWidth = 1.6
    if (data.feature === 'revolve') {
      const line = Profiles.axisLine({ ...data, loops: drawn }),
        v = data.axis === 1
      const [sx, sy] = toScreen([line, line])
      c.beginPath()
      if (v) {
        c.moveTo(sx, 0)
        c.lineTo(sx, scene.clientHeight)
      } else {
        c.moveTo(0, sy)
        c.lineTo(scene.clientWidth, sy)
      }
      c.stroke()
      c.fillStyle = '#91490c'
      c.font = '12px monospace'
      c.fillText(
        data.plane[1 - data.axis] + ' = ' + mm(line) + ' mm',
        v ? sx + 8 : 16,
        v ? scene.clientHeight - 18 : sy - 8
      )
    }
    if (anchor && hoverPoint) {
      try {
        c.beginPath()
        for (const pt of primitive(mode, anchor, hoverPoint)) c.lineTo(...toScreen(pt))
        c.closePath()
        c.stroke()
      } catch {}
    }
    c.restore()
    if (hoverPoint) {
      const [x, y] = toScreen(hoverPoint)
      c.fillStyle = '#222'
      c.fillText(hoverPoint.join(' , ') + ' mm', x + 12, y + 18)
      c.setLineDash([4, 4])
      c.beginPath()
      if (mode === 'Line' && sketch.length && vertexDrag < 0) {
        c.moveTo(...toScreen(sketch.at(-1)))
        c.lineTo(x, y)
      }
      c.moveTo(x - 9, y)
      c.lineTo(x + 9, y)
      c.moveTo(x, y - 9)
      c.lineTo(x, y + 9)
      c.stroke()
    }
    c.restore()
  }
  $('sketch').onclick = () => {
    if (!sketch) startSketch()
  }
  $('skLoop').onchange = () => activeLoop($('skLoop').selectedIndex)
  $('skPlane').onchange = () => skUpdate()
  $('removeVertex').onclick = () => {
    checkpoint()
    selectVertex(-1)
    sketch.pop()
    skUpdate()
  }
  $('cancelDraw').onclick = stopSketch
  $('clearLoop').onclick = () => replaceLoop([])
  $('skPoint').onclick = () => {
    newPoint(xy())
    if (sketch.length > 1) fitSketch()
  }
  $('skFit').onclick = fitSketch
  $('addCut').onclick = () => {
    if (loops.length >= 17 || sketch.length < 3)
      return skUpdate('Finish this outline first. Maximum 16 cuts.')
    checkpoint()
    loops.push([])
    activeLoop(loops.length - 1)
  }
  $('delCut').onclick = () => {
    checkpoint()
    if (loopId) loops.splice(loopId, 1)
    activeLoop(0)
  }
  for (const k of Object.keys(AirfoilSections)) $('skFoil').add(new Option(k.toUpperCase(), k))
  for (const id of ['skRect', 'skCircle', 'skAir', 'skEllipse', 'skSlot'])
    $(id).onclick = sketchAction(() => {
      const [x, y] = xy(),
        w = $('skWidth').valueAsNumber / 2,
        h = $('skHeight').valueAsNumber / 2
      if (id === 'skSlot' || id === 'skEllipse') {
        if (!(w > 0 && h > 0)) throw Error('Enter positive dimensions')
        return replaceLoop(primitive(id.slice(2), [x - w, y - h], [x + w, y + h]))
      }
      if (!(w > 0) || (id === 'skRect' && !(h > 0))) throw Error('Enter positive dimensions')
      replaceLoop(
        id === 'skRect'
          ? [
              [x - w, y - h],
              [x + w, y - h],
              [x + w, y + h],
              [x - w, y + h],
            ]
          : id === 'skCircle'
            ? Array.from({ length: 64 }, (_, i) => [
                x + w * Math.cos((i * Math.PI) / 32),
                y + w * Math.sin((i * Math.PI) / 32),
              ])
            : AirfoilSections[$('skFoil').value].map(([u, v]) => [x + 2 * w * u, y + 2 * w * v])
      )
    })
  $('importDat').onclick = () => $('datInput').click()
  $('datInput').onchange = async () => {
    const target = sketch,
      file = $('datInput').files[0]
    $('datInput').value = ''
    if (!file) return
    try {
      if (file.size > 100000) throw Error('Use a coordinate file under 100 KB')
      const text = await file.text()
      if (target !== sketch) return
      const [x, y] = xy()
      replaceLoop(Profiles.dat(text, $('skWidth').valueAsNumber).map(([u, v]) => [u + x, v + y]))
      skUpdate(file.name + ' · imported at current chord')
    } catch (e) {
      skUpdate(e.message)
    }
  }
  $('skSlice').onclick = sketchAction(() => {
    const data = profileData()
    const r = Profiles.section(built.components[selected].mesh, data.plane, data.offset)
    checkDrawing({ ...data, loops: r })
    checkpoint()
    loops = r
    activeLoop(0)
    fitSketch()
    skUpdate('Extracted ' + r.length + ' loops. Inspect before extrusion.')
  })
  $('skFree').onclick = sketchAction(() => {
    if (profileData().edge !== 'sharp')
      throw Error(
        'The macro exports sharp profiles. Use STEP via FreeCAD or STL for the finished mesh.'
      )
    downloadText('FlightTrace.FCMacro', NativeDesign.macro(profileData()))
    skUpdate('FreeCAD → Macro → Macros → select FlightTrace.FCMacro → Execute. Save as FCStd.')
  })
  $('skEdge').onclick = sketchAction(() => {
    if (profileData().edge !== 'sharp')
      throw Error('Outline export requires sharp corners. Select Sharp first.')
    downloadText('outline.kicad_pcb', NativeDesign.outline(profileData()))
    skUpdate('Open outline.kicad_pcb in KiCad. Check Edge.Cuts before placing components.')
  })
  $('skDxf').onclick = sketchAction(() => {
    if (loops.some((r) => r.length < 3)) throw Error('Complete all outlines')
    downloadText('profile-mm.dxf', Profiles.dxf(loops))
  })
  $('extrude').onclick = async () => {
    if (!sketch || $('extrude').disabled) return
    if (anchor) return skUpdate('Place the second point first.')
    $('extrude').disabled = true
    try {
      const q = structuredClone(profileData()),
        target = loops
      Profiles.extrude(q)
      const result = q.feature === 'extrude' && Live.connected() ? await kernel(q) : null
      if (
        !sketch ||
        target !== loops ||
        JSON.stringify(profileData()) !== JSON.stringify(q) ||
        (q.feature === 'extrude' && !!result !== Live.connected())
      )
        return
      const shape = result?.shape ?? Live.preview(q)
      if (!result && !Components.volume(shape))
        throw Error('Open mesh. Adjust the profile or axis.')
      // The list can change under an open sketch by delete, duplicate or undo.
      if (editId >= 0 && !sameEditTarget())
        throw Error('The edited part changed. Press Esc and open the sketch again')
      const next = parts.slice(),
        i = editId < 0 ? parts.length : editId
      next[i] = {
        ...(next[i] || {
          ...A.make(7),
          name:
            (q.feature === 'extrude' ? 'Extrusion' : $('skOp').selectedOptions[0].textContent) +
            ' ' +
            (i + 1),
          role: 3,
        }),
        shape,
        profile: q,
        kernel: result ? 'FreeCAD ' + result.version : 'Browser',
        solidVolume: result?.volume,
      }
      A.check(next)
      remember()
      parts = next
      selected = i
      refresh(true)
      stopSketch()
      if (parts.length > 1) focusPart()
    } catch (e) {
      if (sketch) {
        $('skHelp').textContent = e.message
        $('skHelp').dataset.error = ''
      }
    } finally {
      $('extrude').disabled = false
    }
  }
  async function readPackage(file) {
    if (file.size > 24000000) throw Error('STEP exceeds 24 MB')
    let worker, timer
    try {
      const buffer = await file.arrayBuffer()
      worker = new Worker('step-worker.js?v=67')
      return await new Promise((resolve, reject) => {
        worker.onerror = () => reject(Error('STEP worker unavailable'))
        worker.onmessage = (e) =>
          e.data.error ? reject(Error(e.data.error)) : resolve(e.data.meshes)
        timer = setTimeout(
          () =>
            reject(
              Error('Import exceeded 90 seconds. Check connectivity or simplify the STEP model.')
            ),
          90000
        )
        worker.postMessage(buffer, [buffer])
      })
    } finally {
      clearTimeout(timer)
      worker?.terminate()
    }
  }
  $('stepIn').onclick = () => $('stepFile').click()
  $('stepFile').onchange = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 24000000) {
      message('STEP file exceeds 24 MB')
      return
    }
    if (location.protocol === 'file:') {
      message('Run the local HTTP server or open the hosted site for STEP import.')
      return
    }
    const id = ++token
    $('stepIn').disabled = true
    message('Loading Open Cascade from cache, local installation or CDN. STEP data stays local.')
    try {
      const meshes = await readPackage(file)
      if (token !== id) return
      const list = meshes.map(({ points, index, name }, i) => ({
        ...A.make(6),
        name: String(name || file.name + ' ' + (i + 1)).slice(0, 70),
        shape: { points, index },
      }))
      insert(list)
      camera(0)
      message(
        'Imported ' +
          list.length +
          (list.length === 1 ? ' body' : ' bodies') +
          ' in metres. Check orientation, assign roles and enter masses. Original coordinates retained.'
      )
    } catch (err) {
      message('STEP import failed. ' + err.message)
    } finally {
      $('stepIn').disabled = false
    }
  }
  window.addEventListener('resize', () => {
    if (!$('designer').hidden) request()
  })
  for (const [name, n] of [
    ['Block', 4],
    ['Cylinder', 64],
    ['Hex bar', 6],
    ['Tube', 64],
  ]) {
    add($('library'), 'button', name).onclick = () => {
      const points = [],
        index = [],
        tube = name === 'Tube'
      for (const z of [-0.05, 0.05])
        for (const r of [name === 'Block' ? Math.SQRT2 * 0.1 : 0.1, tube ? 0.074 : 0]) {
          for (let j = 0; j < n; j++) {
            const a = (Math.PI * (2 * j + 1)) / n
            points.push(r * Math.cos(a), r * Math.sin(a), z)
          }
        }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n,
          k = i + 2 * n,
          l = j + 2 * n
        index.push(i, j, l, i, l, k, i + n, j, i, k, l, k + n)
        if (tube)
          index.push(i + n, j + n, j, k + n, l, l + n, i + n, k + n, l + n, i + n, l + n, j + n)
      }
      try {
        insert([{ ...A.make(7), shape: { points, index }, name, mass: 1 }])
      } catch (e) {
        message(e.message)
      }
    }
  }
  $('linkLab').onclick = () => {
    if (!(geometry.mass > 0)) return message('Enter a positive assembly mass first.')
    desk('lab')
    Lab.payload(geometry.mass, true)
  }
  $('toLab').onclick = () => {
    if (geometry.mass > 0) {
      desk('lab')
      Lab.payload(geometry.mass)
    } else message('Enter a positive part mass first.')
  }
  return {
    readPackage,
    insertSolid(shape, name, volume) {
      if (sketch || !parts) throw Error('Close the sketch before adding a solid.')
      insert([{ ...A.make(6), shape, name, role: 3, solidVolume: volume, kernel: 'Open Cascade' }])
      focusPart()
    },
    setStudyMaterial(uid, material) {
      const part = parts?.[selected]
      if (
        sketch ||
        !part?.shape ||
        part.uid !== uid ||
        part.layoutLink ||
        part.linkedPCB ||
        part.boardId ||
        !Object.hasOwn(Components.densities, material)
      )
        throw Error('Select the original editable CAD solid.')
      const mass = Components.mass(part, material)
      if (!(mass > 0 && mass <= 10000)) throw Error('Invalid solid mass.')
      remember()
      part.material = material
      refresh()
    },
    flightStatus,
    reviewAssembly() {
      if (!parts) restore(null)
      return { built: A.build(parts, params), draft: !!sketch }
    },
    reviewSelection(index) {
      if (!sketch && index >= 0 && parts?.[index]) {
        $('partFilter').value = ''
        isolated = false
        select(index)
      }
    },
    linkedPCB() {
      return parts?.find((a) => a.linkedPCB)?.linkedPCB
    },
    focusPCB() {
      const i = parts?.findIndex((a) => a.linkedPCB)
      if (i >= 0) {
        selected = i
        $('partFilter').value = ''
        refresh()
        focusPart()
      }
    },
    linkPCB(linkedPCB, manual) {
      if (sketch) throw Error('Finish your open sketch first.')
      if (!parts) restore(null)
      let at = parts.findIndex((a) => a.linkedPCB)
      const target = linkedPCB.projectId
        ? parts.findIndex((a) => a.boardId === linkedPCB.projectId)
        : -1
      if (target >= 0 && at >= 0 && target !== at)
        throw Error('Remove the other linked board first.')
      if (target >= 0) at = target
      const source = { boardId: linkedPCB.projectId, boardStamp: linkedPCB.stamp }
      const other = parts.reduce(
        (sum, p, i) => sum + (i !== at && p.type >= 6 ? p.shape.index.length / 3 : 0),
        0
      )
      const shape = BoardLink.mesh(linkedPCB, 40000 - other)
      if (at < 0) {
        if (!manual) throw Error('Board no longer mounted.')
        insert([
          { ...A.make(7), ...source, role: 3, name: 'KiCad · board assembly', shape, linkedPCB },
        ])
      } else {
        const next = parts.slice()
        next[at] = { ...parts[at], ...source, shape, linkedPCB }
        A.check(next)
        remember()
        parts = next
        refresh()
      }
    },
    layoutPreview() {
      return parts?.find((p) => p.layoutLink)?.shape?.previewNote || ''
    },
    syncLayout(board, focus = false) {
      if (sketch) throw Error('Finish the active CAD sketch before updating the board.')
      if (!parts) restore(null)
      const shape = Layout.mesh(board, Layout.capacity(parts))
      let i = parts.findIndex((a) => a.layoutLink)
      const next = parts.slice()
      if (i < 0) {
        i = next.length
        next.push({ ...A.make(7), role: 3, name: 'Multilayer PCB', layoutLink: true, shape })
      } else next[i] = { ...next[i], shape }
      A.check(next)
      parts = next
      for (const snapshot of [...history, ...future]) {
        const old = snapshot.parts.find((p) => p.layoutLink)
        if (old) old.shape = shape
      }
      if (focus || selected < 0) selected = i
      refresh()
      if (focus) focusPart()
    },
    syncFree(id, shape) {
      if (sketch) throw Error('Finish the open sketch before updating the assembly.')
      if (!parts) restore(null)
      const at = parts.findIndex((a) => a.browserSolid === id)
      if (at < 0) {
        insert([{ ...A.make(6), name: 'FreeCAD · linked solid', role: 3, shape, browserSolid: id }])
      } else {
        const next = parts.slice()
        next[at] = { ...parts[at], shape }
        A.check(next)
        remember()
        parts = next
        refresh()
      }
    },
    mount,
    open,
    restore,
    save,
    validate,
    loadSettings,
    paint,
    inspectGeometry() {
      if (sketch || !built) throw Error('Finish the sketch or open an assembly first.')
      return {
        faces: built.faces.filter((f) => !parts[f.id].hidden && (!isolated || f.id === selected)),
      }
    },
    selectPart: select,
    reference: reset,
  }
})()
