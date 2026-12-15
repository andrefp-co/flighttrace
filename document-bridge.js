'use strict'
// Transfer numeric geometry only. The document skeleton is generated with FreeCAD 1.0.
const DocumentBridge = (() => {
  function make(q, template) {
    const browser = typeof module === 'undefined'
    const N = browser ? NativeDesign : require('./native'),
      H = browser ? Hardware : require('./hardware')
    const rings = N.geometry(q)
    // The sketch lives in its own XY coordinate system. Reorient the assembly mesh on return.
    const v = [0, 0, Math.sign(q.depth)]
    const geo = [],
      constraints = []
    for (const ring of rings) {
      const start = geo.length
      if (typeof ring[0] === 'number') {
        geo.push([
          'Circle',
          'CenterX="' +
            ring[0] +
            '" CenterY="' +
            ring[1] +
            '" CenterZ="0" NormalX="0" NormalY="0" NormalZ="1" AngleXU="0" Radius="' +
            ring[2] +
            '"',
        ])
        continue
      }
      ring.forEach(([a, b], i) => {
        const next = (i + 1) % ring.length,
          [c, d] = ring[next]
        geo.push([
          'LineSegment',
          'StartX="' +
            a +
            '" StartY="' +
            b +
            '" StartZ="0" EndX="' +
            c +
            '" EndY="' +
            d +
            '" EndZ="0"',
        ])
        constraints.push(
          '<Constrain Name="" Type="1" Value="0" First="' +
            (start + i) +
            '" FirstPos="2" Second="' +
            (start + next) +
            '" SecondPos="1" Third="-2000" ThirdPos="0" LabelDistance="10" LabelPosition="0" IsDriving="1" IsInVirtualSpace="0" IsActive="1"/>'
        )
      })
    }
    const xml = template
      .replace(
        'GEOMETRY_HERE',
        '<GeometryList count="' +
          geo.length +
          '">' +
          geo
            .map(
              ([kind, attrs], i) =>
                '<Geometry type="Part::Geom' +
                kind +
                '" id="' +
                (i + 1) +
                '" migrated="1"><GeoExtensions count="1"><GeoExtension type="Sketcher::SketchGeometryExtension" id="' +
                (i + 1) +
                '" internalGeometryType="0" geometryModeFlags="00000000000000000000000000000000" geometryLayer="0"/></GeoExtensions><' +
                kind +
                ' ' +
                attrs +
                '/><Construction value="0"/></Geometry>'
            )
            .join('') +
          '</GeometryList>'
      )
      .replace(
        'CONSTRAINTS_HERE',
        '<ConstraintList count="' +
          constraints.length +
          '">' +
          constraints.join('') +
          '</ConstraintList>'
      )
      .replace(
        'PLACEMENT_HERE',
        '<PropertyPlacement Px="0" Py="0" Pz="0" Q0="0" Q1="0" Q2="0" Q3="1"/>'
      )
      .replace(
        'DIRECTION_HERE',
        '<PropertyVector valueX="' + v[0] + '" valueY="' + v[1] + '" valueZ="' + v[2] + '"/>'
      )
      .replace('DEPTH_HERE', '<Float value="' + Math.abs(q.depth) / 2 + '"/>')
    // The embedded engine sets LengthFwd to the actual value to force the first recompute.
    return H.zip({ 'Document.xml': xml, 'StringHasher.Table.txt': 'StringTableStart v1 0\n' })
      .buffer
  }
  function stl(bytes, plane = 'XY', offset = 0) {
    const v = new DataView(bytes),
      points = [],
      index = [],
      map = new Map()
    function vertex(x, y, z) {
      if (index.length >= 120000) throw Error('Over 40,000 triangles. Simplify the FreeCAD model.')
      const key = [x, y, z].join(',')
      if (!map.has(key)) {
        if (![x, y, z].every((a) => Number.isFinite(a) && Math.abs(a) <= 500000))
          throw Error('Invalid vertex')
        map.set(key, points.length / 3)
        const a = x / 1000,
          b = y / 1000,
          c = (z + offset) / 1000
        points.push(...(plane === 'XZ' ? [a, c, b] : plane === 'YZ' ? [c, a, b] : [a, b, c]))
      }
      index.push(map.get(key))
    }
    if (v.byteLength >= 84 && 84 + v.getUint32(80, true) * 50 === v.byteLength) {
      for (let i = 96; i < v.byteLength; i += 50)
        for (let j = i; j < i + 36; j += 12)
          vertex(v.getFloat32(j, true), v.getFloat32(j + 4, true), v.getFloat32(j + 8, true))
    } else if (v.byteLength < 16000000) {
      for (const m of new TextDecoder()
        .decode(bytes)
        .matchAll(/\bvertex\s+(\S+)\s+(\S+)\s+(\S+)/gi))
        vertex(+m[1], +m[2], +m[3])
    }
    if (!index.length || index.length % 3) throw Error('No visible solid to sync')
    if (plane === 'XZ')
      for (let i = 0; i < index.length; i += 3)
        [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]]
    return { points, index }
  }
  return { make, stl }
})()
if (typeof module !== 'undefined') module.exports = DocumentBridge
