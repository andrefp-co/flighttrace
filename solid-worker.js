'use strict'
// Every build gets its own worker. Terminating it releases all Open Cascade handles.
async function loadOCCT() {
  const folder = 'replicad-opencascadejs@1.2.1/dist/'
  const cache = await self.caches?.open('swort-solids-1.2.1').catch(() => null)
  async function asset(ext, digest) {
    const path = 'replicad_single.' + ext
    const key = 'vendor/solid/' + path
    const matches = async (buf) => {
      const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buf))
      return Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('') === digest
    }
    try {
      const saved = await cache?.match(key)
      if (saved) {
        const buffer = await saved.arrayBuffer()
        if (await matches(buffer)) return buffer
      }
    } catch {}
    for (const src of [
      'node_modules/replicad-opencascadejs/dist/',
      'https://cdn.jsdelivr.net/npm/' + folder,
      'https://unpkg.com/' + folder,
    ]) {
      try {
        const response = await fetch(src + path, {
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(src.startsWith('https:') ? 40000 : 4000),
        })
        if (!response.ok) continue
        const buffer = await response.arrayBuffer()
        if (!(await matches(buffer))) continue
        await cache?.put(key, new Response(buffer)).catch(() => {})
        return buffer
      } catch {}
    }
    throw Error('Could not verify the solid kernel. Check connectivity and try again over HTTPS.')
  }
  const [js, wasmBinary] = await Promise.all([
    asset('js', '465b68c209b416396857fad30a6e33e7f5407907373cfe240c194af6d80c4a1d'),
    asset('wasm', 'a9335919fa64bfeaee3e241d3139ad134022682429c6688e20d8ca12093d33d9'),
  ])
  const url = URL.createObjectURL(new Blob([js], { type: 'text/javascript' }))
  try {
    const { default: init } = await import(url)
    const compiled = await WebAssembly.compile(wasmBinary)
    return await init({
      instantiateWasm(imports, ready) {
        const instance = new WebAssembly.Instance(compiled, imports)
        ready(instance, compiled)
        return instance.exports
      },
      print() {},
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Match Assembly.transform, including rotation about the rendered bounds center.
// Data crossing the kernel boundary is in millimetres.
function frame({ profile, pivot, pos, rot, scale }) {
  const [a, b, c] = rot.map((x) => (x * Math.PI) / 180)
  const { sin, cos } = Math
  const [u, v, w] = { XY: [0, 1, 2], YZ: [1, 2, 0], XZ: [0, 2, 1] }[profile.plane]
  function xyz(i, j, k) {
    const p = []
    p[u] = i
    p[v] = j
    p[w] = k
    return p
  }
  function rotate(vec) {
    const [x, y, z] = vec.map((value, i) => value * scale[i])
    const l = y * cos(a) - z * sin(a)
    const m = y * sin(a) + z * cos(a)
    const n = x * cos(b) + m * sin(b)
    return [n * cos(c) - l * sin(c), n * sin(c) + l * cos(c), m * cos(b) - x * sin(b)]
  }
  return {
    point(i, j, k = profile.offset) {
      const local = xyz(i, j, k).map((x, axis) => x - pivot[axis])
      return rotate(local).map((x, axis) => x + pivot[axis] + 1000 * pos[axis])
    },
    vector: (...values) => rotate(xyz(...values)),
  }
}

function makeBody(oc, part) {
  const { profile: q } = part
  const { point, vector } = frame(part)
  function wire(loop, inner) {
    const pts = loop.slice()
    const end = pts.at(-1)
    if (Math.hypot(end[0] - pts[0][0], end[1] - pts[0][1]) < 1e-6) pts.pop()
    let area = 0
    for (const [i, [x, y]] of pts.entries()) {
      const [u, v] = pts[(i + 1) % pts.length]
      area += x * v - y * u
    }
    if (area > 0 === inner) pts.reverse()
    const nodes = pts.map(([u, v]) => new oc.gp_Pnt(...point(u, v)))
    const builder = new oc.BRepBuilderAPI_MakeWire()
    nodes.forEach((p, i) => {
      const edge = new oc.BRepBuilderAPI_MakeEdge(p, nodes[(i + 1) % nodes.length])
      builder.Add(edge.Edge())
    })
    return builder.Wire()
  }
  const face = new oc.BRepBuilderAPI_MakeFace(wire(q.loops[0], false), true)
  for (const hole of q.loops.slice(1)) face.Add(wire(hole, true))
  if (!face.IsDone()) throw Error('Cannot close the sketch face.')
  if (q.feature === 'revolve') {
    const origin = q.axis ? point(q.line, 0) : point(0, q.line)
    const direction = q.axis ? vector(0, 1, 0) : vector(1, 0, 0)
    const axis = new oc.gp_Ax1(new oc.gp_Pnt(...origin), new oc.gp_Dir(...direction))
    return new oc.BRepPrimAPI_MakeRevol(face.Face(), axis, (q.angle * Math.PI) / 180, true).Shape()
  }
  const skew = q.feature === 'oblique'
  const delta = vector(skew ? q.du : 0, skew ? q.dv : 0, q.depth)
  return new oc.BRepPrimAPI_MakePrism(face.Face(), new oc.gp_Vec(...delta), true, true).Shape()
}

function mesh(oc, body) {
  const shape = { points: [], index: [] }
  const mesher = new oc.BRepMesh_IncrementalMesh(body, 0.05, false, 0.16, false)
  if (!mesher.IsDone()) throw Error('Tessellation failed.')
  const kinds = oc.TopAbs_ShapeEnum
  const faces = new oc.TopExp_Explorer(body, kinds.TopAbs_FACE, kinds.TopAbs_SHAPE)
  let count = 0
  for (; faces.More(); faces.Next()) {
    const face = oc.TopoDS.Face(faces.Current())
    const loc = new oc.TopLoc_Location()
    const triangles = oc.BRep_Tool.Triangulation(face, loc, 0)
    const transform = loc.Transformation()
    const reversed = face.Orientation() === oc.TopAbs_Orientation.TopAbs_REVERSED
    const start = shape.points.length / 3 - 1
    if (shape.index.length / 3 + triangles.NbTriangles() > 40000)
      throw Error('The result exceeds the viewport limit of 40,000 triangles.')
    for (let i = 1; i <= triangles.NbNodes(); i++) {
      const p = triangles.Node(i).Transformed(transform)
      shape.points.push(p.X() / 1000, p.Y() / 1000, p.Z() / 1000)
    }
    for (let i = 1; i <= triangles.NbTriangles(); i++) {
      const t = triangles.Triangle(i)
      shape.index.push(
        start + t.Value(1),
        start + t.Value(reversed ? 3 : 2),
        start + t.Value(reversed ? 2 : 3)
      )
    }
    count++
  }
  const solids = new oc.TopExp_Explorer(body, kinds.TopAbs_SOLID, kinds.TopAbs_SHAPE)
  let bodies = 0
  for (; solids.More(); solids.Next()) bodies++
  if (!bodies || !shape.index.length) throw Error('No solid bodies could be tessellated.')
  return { shape, faces: count, bodies }
}

function massProperties(oc, body) {
  if (body.IsNull() || !new oc.BRepCheck_Analyzer(body).IsValid())
    throw Error('Open Cascade rejected this topology. Check the profile or contact surfaces.')
  const props = new oc.GProp_GProps()
  oc.BRepGProp.VolumeProperties(body, props, true, false, false)
  if (!(props.Mass() > 1e-8))
    throw Error('No solid remains. Check the overlap and tool dimensions.')
  const c = props.CentreOfMass()
  return { volume: props.Mass() / 1e9, centroid: [c.X(), c.Y(), c.Z()].map((x) => x / 1000) }
}

function buildSolid(oc, { base, tool, operation, bore }) {
  const body = makeBody(oc, base)
  const original = massProperties(oc, body)
  const initial = original.volume * 1e9
  let result = body
  if (operation !== 'build') {
    let cutter
    if (operation === 'bore') {
      const { point, vector } = frame(base)
      const { offset, depth } = base.profile
      const origin = point(bore.u, bore.v, offset + Math.min(depth, 0) - 1)
      const axis = new oc.gp_Ax2(new oc.gp_Pnt(...origin), new oc.gp_Dir(...vector(0, 0, 1)))
      cutter = new oc.BRepPrimAPI_MakeCylinder(
        axis,
        bore.diameter / 2,
        (Math.abs(depth) + 2) * base.scale[0]
      ).Shape()
    } else {
      cutter = makeBody(oc, tool)
      massProperties(oc, cutter)
    }
    const Constructor = {
      bore: oc.BRepAlgoAPI_Cut,
      cut: oc.BRepAlgoAPI_Cut,
      fuse: oc.BRepAlgoAPI_Fuse,
      common: oc.BRepAlgoAPI_Common,
    }[operation]
    const boolean = new Constructor(body, cutter, new oc.Message_ProgressRange())
    if (!boolean.IsDone()) throw Error('Boolean operation failed. Check for tangencies.')
    result = boolean.Shape()
  }
  const kernelMass = result === body ? original : massProperties(oc, result)
  const mm3 = kernelMass.volume * 1e9
  if (['bore', 'cut'].includes(operation) && initial - mm3 <= Math.max(initial * 1e-11, 1e-8))
    throw Error('The tool removes no volume. Move it into the workpiece.')
  const writer = new oc.STEPControl_Writer()
  const done = oc.IFSelect_ReturnStatus.IFSelect_RetDone
  const path = 'solid.step'
  if (
    writer.Transfer(
      result,
      oc.STEPControl_StepModelType.STEPControl_AsIs,
      true,
      new oc.Message_ProgressRange()
    ) !== done ||
    writer.Write(path) !== done
  )
    throw Error('STEP transfer failed.')
  const step = oc.FS.readFile(path)
  oc.FS.unlink(path)
  const rendered = mesh(oc, result)
  rendered.shape.kernelMass = kernelMass
  return { ...rendered, step, mm3, initial }
}

if (typeof module !== 'undefined') module.exports = { frame, buildSolid }
else
  self.onmessage = async ({ data }) => {
    try {
      const oc = await loadOCCT()
      self.postMessage({ stage: 'Computing geometry and validating topology…' })
      const result = buildSolid(oc, data)
      self.postMessage(result, [result.step.buffer])
    } catch (e) {
      self.postMessage({ error: e?.message || 'Solid operation failed. Check the sketch or tool.' })
    }
  }
