import * as T from './vendor/three.webgpu.min.js'
export async function show(d, groups, choose) {
  const $ = (k) => d.querySelector('#' + k)
  const host = $('solidHost'),
    panel = $('solidInfo')
  const renderer = new T.WebGPURenderer({ antialias: true })
  let closed = false,
    frame = 0,
    observer
  const scene = new T.Scene(),
    root = new T.ClippingGroup()
  scene.add(root)
  d.addEventListener(
    'close',
    () => {
      closed = true
      observer?.disconnect()
      cancelAnimationFrame(frame)
      scene.traverse((o) => {
        o.geometry?.dispose()
        if (o.material) {
          for (const a of Object.values(o.material)) if (a?.isTexture) a.dispose()
          o.material.dispose()
        }
      })
      scene.environment?.dispose()
      renderer.dispose()
    },
    { once: true }
  )
  await renderer.init()
  if (closed) return
  const canvas = renderer.domElement
  host.prepend(canvas)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  const palette = {
    alloy: [0xbfc7cf, 0.54, 0.32],
    glass: [0x274051, 0.7, 0.11],
    graphite: [0x32373d, 0.28, 0.34],
    steel: [0x79828c, 0.84, 0.25],
    mask: [0x134d40, 0.18, 0.31],
    gold: [0xe8b866, 0.69, 0.23],
    package: [0x30343a, 0.1, 0.53],
  }
  const count = groups.reduce(
    (n, g) =>
      n + (g.geom ? (g.geom.index?.count ?? g.geom.attributes.position.count) / 3 : g.p.length / 9),
    0
  )
  const labels = new Map()
  for (const g of groups) {
    const geometry = g.geom || new T.BufferGeometry()
    if (!g.geom) {
      geometry.setAttribute('position', new T.BufferAttribute(g.p, 3))
      if (g.n.length) geometry.setAttribute('normal', new T.BufferAttribute(g.n, 3))
      else geometry.computeVertexNormals()
    }
    const [color, metalness, roughness] = palette[g.finish]
    const mesh = new T.Mesh(
      geometry,
      g.mat?.isMeshStandardMaterial
        ? g.mat.clone()
        : new T.MeshStandardMaterial({ color, metalness, roughness, side: T.DoubleSide })
    )
    mesh.userData = {
      id: g.id,
      name: g.name,
      color: mesh.material.color.clone(),
      finish: g.finish,
      emissive: mesh.material.emissive.clone(),
      opacity: mesh.material.opacity,
      transparent: mesh.material.transparent,
    }
    root.add(mesh)
    labels.set(g.id, g.name)
  }
  const box = new T.Box3().setFromObject(root),
    center = box.getCenter(new T.Vector3()),
    size = box.getSize(new T.Vector3()),
    r = size.length() / 2
  if (!Number.isFinite(r) || r <= 0) throw Error('Invalid model extent')
  root.position.copy(center).multiplyScalar(-1 / r)
  root.scale.setScalar(1 / r)
  const dim = (v) =>
    v
      .toArray()
      .map((x) => (x * 1000).toFixed(2))
      .join(' × ') + ' mm'
  scene.background = new T.Color(0x191c21)
  // Linear HDR studio light panels with a darker lower hemisphere.
  const env = new Float32Array(256 * 128 * 4)
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 256; x++) {
      const k = 4 * (x + 256 * y),
        v =
          (y / 128) ** 2 * 0.6 +
          0.07 +
          (y > 72 && y < 98 && (x < 44 || (x > 152 && x < 166)) ? 6 : 0) +
          (y > 55 && y < 59 ? 1 : 0)
      env.set([v * 0.95, v, v * 1.06, 1], k)
    }
  const map = new T.DataTexture(env, 256, 128, T.RGBAFormat, T.FloatType)
  map.mapping = T.EquirectangularReflectionMapping
  map.needsUpdate = true
  scene.environment = map
  const key = new T.DirectionalLight(0xfff2df, 2.15),
    rim = new T.DirectionalLight(0xc8d8eb, 1.6)
  key.position.set(-2, -3, 5)
  rim.position.set(1, 3, 2)
  scene.add(key, rim, new T.AmbientLight(0xffffff, 0.28))
  const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 40),
    lens = new T.PerspectiveCamera(35, 1, 0.01, 40)
  let exporting = false,
    lastTick = 0,
    camera = ortho,
    az = 0.69,
    el = 0.56,
    zoom = 1,
    sel = null
  const fitZoom = () => {
    const a = host.clientWidth / Math.max(1, host.clientHeight)
    const x = (size.x * Math.abs(Math.cos(az)) + size.y * Math.abs(Math.sin(az))) / (2 * r)
    const y =
      ((size.x * Math.abs(Math.sin(az)) + size.y * Math.abs(Math.cos(az))) *
        Math.abs(Math.sin(el)) +
        size.z * Math.abs(Math.cos(el))) /
      (2 * r)
    return (0.89 * Math.max(1, 1 / a)) / Math.max(x / a, y, 0.01)
  }
  zoom = fitZoom()
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'
  $('solidBackend').textContent = backend + ' · ' + count.toLocaleString() + ' triangles'
  // Keep static inspection and export full size. Reduce only the moving viewport.
  let ratio = 1,
    slow = 0,
    fast = 0,
    previous = 0
  function adapt() {
    if (exporting) return
    const now = performance.now()
    const active = touches.size || $('solidMode').value === 'Cinematic'
    if (active && previous) {
      const dt = now - previous
      slow = dt > 40 ? slow + 1 : 0
      fast = dt < 21 ? fast + 1 : 0
      if (slow >= 3) {
        ratio = Math.max(0.5, ratio - 0.25)
        slow = 0
      }
      if (fast >= 45) {
        ratio = Math.min(1, ratio + 0.125)
        fast = 0
      }
    }
    previous = active ? now : 0
    if (!active) {
      ratio = 1
      slow = 0
      fast = 0
    }
    const target = ratio * Math.min(devicePixelRatio, 2)
    if (target !== renderer.getPixelRatio()) renderer.setPixelRatio(target)
  }
  const jitter = [
    [-0.125, -0.375],
    [0.375, -0.125],
    [-0.375, 0.125],
    [0.125, 0.375],
  ]
  const resolved = document.createElement('canvas')
  resolved.style.pointerEvents = 'none'
  resolved.hidden = true
  host.append(resolved)
  const acc = resolved.getContext('2d')
  let sample = 0
  $('solidAA').onchange = request
  function draw() {
    frame = 0
    if (closed) return
    adapt()
    const a = exporting ? 16 / 9 : host.clientWidth / Math.max(1, host.clientHeight),
      h = (1.06 * Math.max(1, 1 / a)) / zoom
    Object.assign(ortho, { left: -h * a, right: h * a, top: h, bottom: -h })
    lens.aspect = a
    lens.zoom = zoom * Math.min(a, 1)
    camera.up.set(0, 0, 1)
    camera.position
      .set(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el))
      .multiplyScalar(3.6)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
    const still =
      $('solidAA').checked && !exporting && !touches.size && $('solidMode').value !== 'Cinematic'
    if (still) {
      const [x, y] = jitter[sample]
      if (!sample) {
        resolved.width = canvas.width
        resolved.height = canvas.height
        resolved.style.width = '100%'
        resolved.style.height = '100%'
      }
      camera.setViewOffset(canvas.width, canvas.height, x, y, canvas.width, canvas.height)
    }
    renderer.render(scene, camera)
    if (still) {
      camera.clearViewOffset()
      acc.globalAlpha = 1 / (sample + 1)
      acc.drawImage(canvas, 0, 0)
      resolved.hidden = false
      if (++sample < 4) frame = requestAnimationFrame(draw)
    }
    if ($('solidMode').value === 'Cinematic' && !touches.size) {
      const now = performance.now()
      az += Math.min(50, now - lastTick) * 0.00023
      lastTick = now
      request()
    }
  }
  function request() {
    sample = 0
    resolved.hidden = true
    if (!frame && !closed) frame = requestAnimationFrame(draw)
  }
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(host.clientWidth, host.clientHeight)
    request()
  }
  observer = new ResizeObserver(resize)
  observer.observe(host)
  const list = $('solidPart')
  for (const [id, name] of labels) list.add(new Option(name, id))
  function style() {
    const mode = $('solidMode').value
    const picked = new T.Box3()
    const axis = $('sectionAxis').selectedIndex - 1
    $('sectionDepth').hidden = axis < 0
    root.enabled = axis >= 0
    root.clippingPlanes =
      axis < 0
        ? []
        : [
            new T.Plane(
              new T.Vector3().setComponent(axis, -1),
              (size.getComponent(axis) / r) * (+$('sectionDepth').value / 100 - 0.5)
            ),
          ]
    for (const m of root.children) {
      const hit = m.userData.id === sel
      if (hit) {
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
        picked.union(m.geometry.boundingBox)
      }
      m.visible = sel === null || !$('solidOnly').checked || hit
      const mat = m.material
      mat.wireframe = mode === 'Engineering'
      mat.color.set(m.userData.color)
      if (mode === 'Analysis') mat.color.setHSL(((m.userData.id + 3) * 0.618) % 1, 0.48, 0.55)
      mat.emissive.set(hit ? 0x135443 : m.userData.emissive)
      const ghost = $('solidGhost').checked && sel !== null && !hit
      mat.transparent = ghost || m.userData.transparent
      mat.opacity = ghost ? 0.16 : m.userData.opacity
      mat.depthWrite = !mat.transparent
      mat.needsUpdate = true
    }
    panel.textContent =
      (sel === null ? 'Assembly' : labels.get(sel)) +
      '   /   ' +
      dim(sel === null ? size : picked.getSize(new T.Vector3())) +
      (mode === 'Analysis' ? '   /   Color by component ID' : '')
    $('solidEdit').disabled = !choose || sel === null || sel < 0
    request()
  }
  list.onchange = () => {
    sel = list.value === '' ? null : +list.value
    style()
  }
  $('solidEdit').onclick = () => {
    d.close()
    choose(sel)
  }
  for (const id of ['solidOnly', 'solidGhost', 'solidMode', 'sectionAxis']) $(id).onchange = style
  $('sectionDepth').oninput = style
  $('solidProjection').onchange = (e) => {
    camera = e.target.selectedIndex ? lens : ortho
    request()
  }
  $('solidFit').onclick = () => {
    az = 0.69
    el = 0.56
    zoom = fitZoom()
    request()
  }
  for (const a of d.querySelectorAll('[data-view]'))
    a.onclick = () => {
      ;[az, el] = a.dataset.view.split(',').map(Number)
      zoom = fitZoom()
      request()
    }
  const touches = new Map()
  let click = null,
    span = 0
  function magnify(f) {
    zoom = Math.min(20, Math.max(0.25, zoom * f))
    request()
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    magnify(Math.exp(-e.deltaY * 0.0015))
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    touches.set(e.pointerId, e)
    click = touches.size === 1 ? e : null
    span = 0
  }
  canvas.onpointermove = (e) => {
    const prev = touches.get(e.pointerId)
    if (!prev) return
    touches.set(e.pointerId, e)
    if (touches.size > 1) {
      const [a, b] = touches.values(),
        len = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
      if (span && len) magnify(len / span)
      span = len
      return
    }
    az -= (e.clientX - prev.clientX) * 0.009
    el = Math.max(-1.5707, Math.min(1.5707, el + (e.clientY - prev.clientY) * 0.009))
    request()
  }
  canvas.onlostpointercapture = (e) => {
    touches.delete(e.pointerId)
    request()
  }
  canvas.onpointerup = (e) => {
    touches.delete(e.pointerId)
    request()
    if (!click || Math.hypot(click.clientX - e.clientX, click.clientY - e.clientY) > 4) return
    const ray = new T.Raycaster(),
      rect = canvas.getBoundingClientRect()
    ray.setFromCamera(
      {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: 1 - ((e.clientY - rect.top) / rect.height) * 2,
      },
      camera
    )
    const hit = ray.intersectObjects(
      root.children.filter((m) => m.visible),
      false
    )[0]
    list.value = hit?.object.userData.id ?? ''
    list.onchange()
  }
  $('solidShot').onclick = () => {
    exporting = true
    cancelAnimationFrame(frame)
    frame = 0
    try {
      renderer.setPixelRatio(1)
      renderer.setSize(3840, 2160, false)
      draw()
      const out = document.createElement('canvas')
      out.width = 3840
      out.height = 2160
      const c = out.getContext('2d')
      c.fillStyle = '#191c21'
      c.fillRect(0, 0, 3840, 2160)
      c.drawImage(canvas, 0, 0)
      out.toBlob((blob) => {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = 'SWORT-inspection.png'
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 3000)
      })
    } finally {
      exporting = false
      resize()
    }
  }
  style()
  resize()
}
// Self-contained GLB reference inspection. Never load external resources or execute animations.
export async function reference(file) {
  if (file.size > 48 * 1024 * 1024) throw Error('Use a GLB under 48 MB.')
  const bytes = await file.arrayBuffer()
  const head = new DataView(bytes)
  if (head.getUint32(0, true) !== 0x46546c67 || head.getUint32(4, true) !== 2)
    throw Error('Expected GLB version 2.')
  const description = JSON.parse(
    new TextDecoder().decode(new Uint8Array(bytes, 20, head.getUint32(12, true)))
  )
  if (description.buffers?.some((b) => b.uri) || description.images?.some((b) => b.uri))
    throw Error('Use embedded mesh and texture buffers only.')
  if (
    description.accessors?.reduce((n, a) => n + a.count, 0) > 15000000 ||
    description.nodes?.length > 12000
  )
    throw Error('Model exceeds inspection budget.')
  const { GLTFLoader } = await import('./vendor/GLTFLoader.js')
  const manager = new T.LoadingManager()
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:')) throw Error('External model dependency')
    return url
  })
  const model = await new GLTFLoader(manager).parseAsync(bytes, '')
  const groups = []
  model.scene.rotateOnWorldAxis(new T.Vector3(1, 0, 0), Math.PI / 2)
  model.scene.updateMatrixWorld(true)
  model.scene.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return
    if (o.isSkinnedMesh || o.isInstancedMesh || o.morphTargetInfluences)
      throw Error('Use a static, uninstanced reference.')
    const geom = o.geometry.clone().applyMatrix4(o.matrixWorld)
    if (!geom.attributes.normal) geom.computeVertexNormals()
    const mat = o.material
    groups.push({
      name: o.name || 'Mesh ' + (groups.length + 1),
      id: groups.length,
      geom,
      mat,
      finish: 'alloy',
    })
  })
  if (!groups.length) throw Error('No visible mesh in this file.')
  return groups
}
