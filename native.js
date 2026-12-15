'use strict'
const NativeDesign = (() => {
  // Recover only unmodified circles from the 64-point circle tool.
  function circle(r) {
    if (r.length !== 64) return null
    const x = (r[0][0] + r[32][0]) / 2,
      y = r[0][1],
      radius = r[0][0] - x
    return radius > 0 &&
      r.every(
        ([u, v], i) =>
          Math.hypot(
            u - x - radius * Math.cos((i * Math.PI) / 32),
            v - y - radius * Math.sin((i * Math.PI) / 32)
          ) < 1e-9
      )
      ? [x, y, radius]
      : null
  }

  function geometry(q) {
    const p = typeof module === 'undefined' ? Profiles : require('./profiles')
    p.extrude(q)
    return q.loops.map((r) => circle(r) || r)
  }

  function macro(q) {
    const rings = geometry(q)
    const rotations = { XY: [0, 0, 1, 0], XZ: [1, 0, 0, 90], YZ: [1, 1, 1, 120] }
    const axis = { XY: 2, XZ: 1, YZ: 0 }[q.plane]
    const origin = [0, 0, 0]
    origin[axis] = q.offset
    const rotation = rotations[q.plane]
    if (![q.offset, q.depth, ...rings.flat(2)].every(Number.isFinite)) throw Error('Invalid sketch')
    return `# SWORT FlightTrace | FreeCAD 1.0 | units mm
# Creates an unsaved document. Edit Profile or Extrusion.LengthFwd.
import FreeCAD as App, Part, Sketcher
V = App.Vector
doc = App.newDocument("FlightTrace")
sk = doc.addObject("Sketcher::SketchObject", "Profile")
sk.Placement = App.Placement(V(${origin.join(',')}), App.Rotation(V(${rotation.slice(0, 3).join(',')}), ${rotation[3]}))
rings = ${JSON.stringify(rings)}
constraints = []
for points in rings:
    if isinstance(points[0], (float, int)):
        x, y, radius = points
        i = sk.addGeometry(Part.Circle(V(x,y,0), V(0,0,1), radius), False)
        constraints.append(Sketcher.Constraint("Radius", i, radius))
    else:
        lines = [Part.LineSegment(V(a[0],a[1],0), V(b[0],b[1],0))
                 for a,b in zip(points, points[1:]+points[:1])]
        ids = sk.addGeometry(lines, False)
        for a,b in zip(ids, ids[1:]+ids[:1]):
            constraints.append(Sketcher.Constraint("Coincident", a, 2, b, 1))
if constraints:
    sk.addConstraint(constraints)
doc.recompute()
solid = doc.addObject("Part::Extrusion", "Extrusion")
solid.Base = sk
solid.DirMode = "Custom"
solid.Dir = V(${origin.map((_, i) => (i === axis ? Math.sign(q.depth) : 0)).join(',')})
solid.LengthFwd = ${Math.abs(q.depth)}
solid.Solid = True
doc.recompute()
if solid.Shape.isNull() or not solid.Shape.isValid() or len(solid.Shape.Solids) != 1:
    raise ValueError("Invalid extrusion. Check the sketch and cut boundaries.")
if App.GuiUp:
    import FreeCADGui as Gui
    sk.Visibility = False
    Gui.activeDocument().activeView().viewAxonometric()
    Gui.activeDocument().activeView().fitAll()
`
  }

  function outline(q) {
    const rings = geometry(q)
    const mm = (n) => Number(n.toFixed(6))
    const point = ([x, y]) => mm(x) + ' ' + mm(-y)
    const style = '(stroke (width 0.05) (type default)) (layer "Edge.Cuts")'
    const edges = rings.flatMap((r) => {
      if (typeof r[0] === 'number') {
        const [x, y, rad] = r
        return [
          '(gr_circle (center ' + point(r) + ') (end ' + point([x + rad, y]) + ') ' + style + ')',
        ]
      }
      return r.map(
        (a, i) =>
          '(gr_line (start ' +
          point(a) +
          ') (end ' +
          point(r[(i + 1) % r.length]) +
          ') ' +
          style +
          ')'
      )
    })
    return [
      '(kicad_pcb (version 20221018) (generator flighttrace)',
      '(general (thickness 1.6)) (paper "A4")',
      '(layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))',
      '(net 0 "")',
      ...edges,
      ')',
    ].join('\n')
  }
  const font = '(effects (font (size 1.27 1.27)))'
  const stroke = '(stroke (width 0.254) (type default)) (fill (type none))'
  const path = (points) =>
    '(polyline (pts ' + points.map((p) => '(xy ' + p + ')').join(' ') + ') ' + stroke + ')'
  const box = '(rectangle (start -3.81 1.27) (end 3.81 -1.27) ' + stroke + ')'
  const symbols = {
    V: box + path(['-1.27 -1.27', '-1.27 1.27']) + path(['1.27 -1.27', '1.27 1.27']),
    R: box,
    C:
      path(['-3.81 0', '-0.635 0']) +
      path(['0.635 0', '3.81 0']) +
      [-0.635, 0.635].map((x) => path([x + ' -2.54', x + ' 2.54'])).join(' '),
    D:
      path(['-3.81 0', '-1.905 0']) +
      path(['1.905 0', '3.81 0']) +
      path(['-1.905 1.905', '1.905 0', '-1.905 -1.905', '-1.905 1.905']) +
      path(['1.905 -1.905', '1.905 1.905']),
    L: [-2.54, 0, 2.54]
      .map(
        (x) =>
          '(arc (start ' +
          (x - 1.27).toFixed(2) +
          ' 0) (mid ' +
          x +
          ' 1.27) (end ' +
          (x + 1.27).toFixed(2) +
          ' 0) ' +
          stroke +
          ')'
      )
      .join(' '),
  }
  const id = (i) => 'd1c44517-6426-414f-9a76-' + String(i).padStart(12, '0')
  const prop = (key, value, x, y, hidden = false) =>
    '(property "' +
    key +
    '" ' +
    JSON.stringify(value) +
    ' (at ' +
    x +
    ' ' +
    y +
    ' 0) ' +
    (hidden ? '(hide yes) ' : '') +
    font +
    ')'
  function symbol(d) {
    const t = d.type,
      name = t === 'V' ? 'J' : t
    return (
      '(symbol "SWORT:' +
      name +
      '" (pin_names (hide yes)) (in_bom yes) (on_board yes) ' +
      prop('Reference', name, 0, 5.08) +
      prop('Value', name, 0, -5.08) +
      '(symbol "' +
      name +
      '_0_1" ' +
      symbols[t] +
      ') (symbol "' +
      name +
      '_1_1" ' +
      d.pin
        .map(
          (n, k) =>
            '(pin passive line (at ' +
            (k ? '7.62 0 180' : '-7.62 0 0') +
            ') (length 3.81) (name "' +
            (t === 'D' ? (k ? 'K' : 'A') : '~') +
            '" ' +
            font +
            ') (number "' +
            n +
            '" ' +
            font +
            '))'
        )
        .join(' ') +
      '))'
    )
  }

  function project(p) {
    const H = typeof module === 'undefined' ? Hardware : require('./hardware')
    const { devices, warnings } = H.compile(p)
    const types = new Map(devices.map((d) => [d.type, symbol(d)]))
    const sch = [
      '(kicad_sch (version 20231120) (generator "flighttrace") (uuid ' + id(0) + ') (paper "A4")',
      '(lib_symbols ' + [...types.values()].join('\n') + ')',
    ]
    let seq = 100
    const libs = {
      'sym-lib-table':
        '(sym_lib_table (version 7) (lib (name "SWORT")(type "KiCad")(uri "${KIPRJMOD}/SWORT.kicad_sym")(options "")(descr "")))',
      'fp-lib-table':
        '(fp_lib_table (version 7) (lib (name "SWORT")(type "KiCad")(uri "${KIPRJMOD}/SWORT.pretty")(options "")(descr "")))',
      'SWORT.kicad_sym':
        '(kicad_symbol_lib (version 20231120) (generator "flighttrace")\n' +
        [...types.values()].map((s) => s.replace('SWORT:', '')).join('\n') +
        ')',
    }
    const key = (d) => 'SWORT_THT_' + d.pitch + '_' + d.type
    const f = H.files(p, { id, key, libs })
    const uid = () => '(uuid ' + id(seq++) + ')'
    for (const [i, d] of devices.entries()) {
      const x = 50.8 + 88.9 * (i % 3),
        y = 38.1 + 35.56 * Math.floor(i / 3)
      const pos = (dx) => (x + dx).toFixed(2) + ' ' + y.toFixed(2)
      const ref = id(i + 1),
        fp = key(d)
      sch.push(
        '(symbol (lib_id "SWORT:' +
          (d.type === 'V' ? 'J' : d.type) +
          '") (at ' +
          pos(0) +
          ' 0) (unit 1) (in_bom yes) (on_board yes) (uuid ' +
          ref +
          ')',
        prop('Reference', d.ref, x, y - 5.08),
        prop('Value', d.label, x, y + 5.08),
        prop('Footprint', 'SWORT:' + fp, x, y, true),
        ...d.pin.map((n) => '(pin "' + n + '" ' + uid() + ')'),
        '(instances (project "board" (path "/' +
          id(0) +
          '" (reference "' +
          d.ref +
          '") (unit 1)))))'
      )
      for (const [k, n] of [d.a, d.b].entries()) {
        const sign = k ? 1 : -1,
          end = pos(sign * 15.24)
        sch.push(
          '(wire (pts (xy ' +
            pos(sign * 7.62) +
            ') (xy ' +
            end +
            ')) (stroke (width 0) (type default)) ' +
            uid() +
            ')',
          '(global_label ' +
            JSON.stringify(n) +
            ' (shape passive) (at ' +
            end +
            ' ' +
            (k ? 0 : 180) +
            ') (effects (font (size 1.27 1.27)) (justify ' +
            (k ? 'left' : 'right') +
            ')) ' +
            uid() +
            ')'
        )
      }
    }
    sch.push('(sheet_instances (path "/" (page "1"))))')
    return {
      ...libs,
      'board.kicad_sch': sch.join('\n'),
      'board.kicad_pcb': f['board.kicad_pcb'],
      'README.txt': [
        'SWORT FlightTrace | Open board.kicad_pro in KiCad 10.',
        'Generic through-hole geometry. Check footprints and ratings against the selected parts.',
        'Import board.json to return to the original FlightTrace circuit. KiCad edits do not flow back.',
        ...warnings,
      ].join('\n'),
      'board.kicad_pro': '{}',
      'bom.csv': f['bom.csv'],
      'board.json': JSON.stringify(p, null, 2),
    }
  }
  return { macro, outline, project, geometry }
})()
if (typeof module !== 'undefined') module.exports = NativeDesign
