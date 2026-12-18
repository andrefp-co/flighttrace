// Temperatures are offsets from the built-in standard atmosphere. Wind is
// meteorological, clockwise from true north. Clouds only affect rendering.
export const worlds = {
  harbor: {
    label: 'Harbor · Manhattan',
    site: 'city',
    from: 270,
    wind: 0,
    offset: 0,
    sky: 'scattered',
    sun: 'afternoon',
  },
  east: {
    label: 'Crosswind · JFK',
    site: 'KJFK',
    from: 132,
    wind: 6,
    offset: -3,
    sky: 'broken',
    sun: 'morning',
  },
  alpine: {
    label: 'High field · Bogotá',
    site: 'SKBO',
    from: 50,
    wind: 3,
    offset: 12,
    sky: 'clear',
    sun: 'noon',
  },
  sunset: {
    label: 'Sunset · Manhattan',
    site: 'city',
    from: 230,
    wind: 4,
    offset: 5,
    sky: 'scattered',
    sun: 'evening',
  },
  cold: {
    label: 'Cold air · Anchorage',
    site: 'PANC',
    from: 260,
    wind: 5,
    offset: -25,
    sky: 'broken',
    sun: 'morning',
  },
}
export function weatherInputs(values) {
  const { wind, from, offset, sky } = values
  if (
    ![wind, from, offset].every(Number.isFinite) ||
    wind < 0 ||
    wind > 15 ||
    from < 0 ||
    from > 360 ||
    offset < -30 ||
    offset > 30 ||
    !['scattered', 'clear', 'broken'].includes(sky)
  )
    throw Error('Check wind, direction and temperature ranges.')
  return { wind, from, offset, sky }
}
export function frameAt(frames, time) {
  if (!frames.length || !Number.isFinite(time)) throw Error('No replay position')
  if (time <= frames[0].time) return frames[0]
  if (time >= frames.at(-1).time) return frames.at(-1)
  let lo = 0,
    hi = frames.length - 1
  while (hi - lo > 1) {
    const m = (hi + lo) >> 1
    if (frames[m].time <= time) lo = m
    else hi = m
  }
  const a = frames[lo],
    b = frames[hi],
    u = (time - a.time) / (b.time - a.time),
    s = { ...a }
  for (const k of Object.keys(a)) {
    if (!Number.isFinite(a[k]) || !Number.isFinite(b[k])) continue
    let d = b[k] - a[k]
    if (['lon', 'bank', 'heading'].includes(k)) d = ((d + 540) % 360) - 180
    const x = a[k] + u * d
    s[k] =
      k === 'heading' ? (x + 360) % 360 : k === 'lon' || k === 'bank' ? ((x + 540) % 360) - 180 : x
  }
  return s
}
export function rig(camera, t, jet) {
  const range = jet ? 104 : 21
  if (camera === 'side') return { yaw: 75, angle: 8, range }
  if (camera === 'orbit') return { yaw: 22.5 * t, angle: 14 + 7 * Math.sin(t * 0.4), range }
  if (camera === 'overhead') return { yaw: 0, angle: 89.8, range: range * 1.65 }
  return { yaw: 0, angle: 14, range }
}

// Original illustrative meshes. Body axes: nose, left and up, in metres.
// Closed station rings form fuselage, nacelles, swept wings and empennage.
export function airframe(jet) {
  const groups = new Map()
  const metal = '#d8dde2',
    dark = '#202a32',
    paint = '#36554f',
    glass = '#30404d',
    stripe = '#a9cbb9'
  function face(color, a, b, c) {
    if (!groups.has(color)) groups.set(color, [])
    groups.get(color).push(...a, ...b, ...c)
  }
  function loft(rings, color, flipped = false) {
    for (let i = 0; i < rings.length - 1; i++) {
      let a = rings[i],
        b = rings[i + 1]
      if (flipped) [a, b] = [b, a]
      for (let j = 0; j < a.length; j++) {
        const k = (j + 1) % a.length,
          hue = typeof color === 'function' ? color(i, j) : color
        face(hue, a[j], a[k], b[k])
        face(hue, a[j], b[k], b[j])
      }
    }
  }
  function body(stations, color, y = 0, z = 0, n = 36) {
    loft(
      stations.map(([x, r, h, d = 0]) =>
        Array.from({ length: n }, (_, i) => {
          const a = (i * 2 * Math.PI) / n
          return [x, y + r * Math.cos(a), z + d + h * Math.sin(a)]
        })
      ),
      color
    )
  }
  const hull = jet
    ? [
        [-28, 0.05, 0.05, 1.5],
        [-25, 1, 1, 1.1],
        [-21, 1.96, 1.9, 0.6],
        [-15, 2.75, 2.8, 0.05],
        [-9, 2.9, 2.9],
        [18, 2.9, 2.9],
        [22, 2.7, 2.7],
        [24, 2.3, 2.3, -0.1],
        [26, 1.55, 1.4, -0.42],
        [27, 0.95, 0.85, -0.6],
        [27.6, 0.35, 0.32, -0.6],
        [27.8, 0.02, 0.02, -0.6],
      ]
    : [
        [-4.8, 0.03, 0.03, 0.36],
        [-4.3, 0.12, 0.15, 0.28],
        [-2.4, 0.32, 0.35, 0.18],
        [-1.4, 0.48, 0.58, 0.12],
        [-0.7, 0.57, 0.69, 0.09],
        [0.64, 0.57, 0.69, 0.09],
        [1.24, 0.48, 0.46, -0.04],
        [1.82, 0.42, 0.4, -0.05],
        [2.1, 0.19, 0.19, -0.07],
        [2.48, 0.01, 0.01, -0.07],
      ]
  body(hull, (i, j) => {
    if (jet && i === 7 && j >= 2 && j <= 15) return glass
    if (
      !jet &&
      ((i >= 3 && i <= 5 && [1, 2, 3, 4, 5, 12, 13, 14, 15, 16].includes(j)) ||
        (i === 5 && j >= 1 && j <= 16))
    )
      return glass
    if (!jet && i > 7) return dark
    if (j === 34 || j === 19) return paint
    if (j === 33 || j === 20) return stripe
    return j > 20 && j < 33 ? '#839098' : metal
  })
  function wing(stations, side, vertical = false) {
    loft(
      stations.map(([y, x, z, w]) =>
        Array.from({ length: 48 }, (_, k) => {
          const a = (2 * k * Math.PI) / 48,
            dx = 0.5 * w * Math.cos(a),
            dz = 0.066 * w * Math.sin(a) * (1 + 0.42 * Math.cos(a))
          return vertical ? [x + dx, -dz, y] : [x + dx, y * side, z + dz]
        })
      ),
      (i, j) =>
        vertical
          ? i < 2
            ? paint
            : stripe
          : i === stations.length - 2
            ? paint
            : j >= 19 && j <= 28
              ? '#a8b1b7'
              : j === 1
                ? '#f2f4f5'
                : metal,
      (!vertical && side > 0) || vertical
    )
  }
  for (const side of [1, -1]) {
    wing(
      jet
        ? [
            [1.9, 2, 0, 12],
            [8, 0.4, 0.1, 8],
            [21, -6.7, 1.6, 4.3],
            [29, -12, 3.5, 1.9],
            [30, -13, 4, 0.1],
          ]
        : [
            [0.01, 0.05, 0.77, 1.56],
            [2.3, 0.05, 0.84, 1.56],
            [5.28, 0, 0.98, 1.05],
            [5.55, -0.04, 0.98, 0.78],
            [5.57, -0.05, 0.98, 0.05],
          ],
      side
    )
    wing(
      jet
        ? [
            [0.04, -21, 1.8, 6],
            [11, -26, 3.6, 2],
            [11.6, -26.4, 3.7, 0.08],
          ]
        : [
            [0, -4, 0.28, 1.16],
            [1.63, -4.18, 0.29, 0.74],
            [1.69, -4.2, 0.29, 0.04],
          ],
      side
    )
    if (jet) {
      body(
        [
          [-0.6, 0.18, 0.18],
          [1, 1.2, 1.2],
          [5, 1.63, 1.63],
          [6, 1.68, 1.68],
          [6, 1.43, 1.43],
          [5.94, 0.01, 0.01],
        ],
        (i) => (i === 0 || i >= 4 ? dark : i === 3 ? '#9da5ad' : metal),
        side * 9,
        -1.83
      )
      body(
        [
          [0, 0.1, 0.1],
          [2, 0.25, 1.2],
          [5, 0.03, 0.1],
        ],
        metal,
        side * 9,
        -0.91
      )
      for (let i = 0; i < 48; i++)
        body(
          [
            [-0.15, 0.01, 0.01],
            [0, 0.06, 0.18],
            [0.15, 0.01, 0.01],
          ].map(([x, ...r]) => [x + i * 0.66 - 13, ...r]),
          dark,
          side * 2.87,
          0.38,
          8
        )
    } else {
      wing(
        [
          [0.39, 0.05, -0.38, 0.16],
          [3.48, 0.1, 0.89, 0.14],
          [3.5, 0.1, 0.91, 0.03],
        ],
        side
      )
      wing(
        [
          [0.38, -0.32, -0.33, 0.24],
          [1.01, -0.55, -0.98, 0.16],
          [1.03, -0.55, -0.99, 0.04],
        ],
        side
      )
      body(
        [
          [-0.76, 0.02, 0.02],
          [-0.66, 0.08, 0.15],
          [-0.47, 0.09, 0.16],
          [-0.36, 0.01, 0.02],
        ],
        dark,
        side,
        -1.04,
        14
      )
    }
    body(
      [
        [-0.16, 0.012, 0.01],
        [0, 0.048, 0.04],
        [0.1, 0.012, 0.01],
      ].map(([x, ...r]) => [x + (jet ? -13 : 0), ...r]),
      side > 0 ? '#cd3f3c' : '#31b15b',
      side * (jet ? 30 : 5.56),
      jet ? 4 : 1,
      12
    )
  }
  wing(
    jet
      ? [
          [1, -21, 0, 8],
          [6, -23, 0, 6],
          [11, -25.2, 0, 3.7],
          [12, -25.7, 0, 0.15],
        ]
      : [
          [0.27, -4.13, 0, 1.32],
          [1.08, -4.34, 0, 0.85],
          [1.67, -4.6, 0, 0.55],
          [1.72, -4.6, 0, 0.03],
        ],
    1,
    true
  )
  return groups
}
export function aircraftPrimitive(C, jet) {
  const instances = []
  for (const [color, coords] of airframe(jet)) {
    const vertices = new Float64Array(coords)
    const geometry = new C.Geometry({
      attributes: {
        position: new C.GeometryAttribute({
          componentDatatype: C.ComponentDatatype.DOUBLE,
          componentsPerAttribute: 3,
          values: vertices,
        }),
      },
      indices: Uint32Array.from({ length: vertices.length / 3 }, (_, i) => i),
      primitiveType: C.PrimitiveType.TRIANGLES,
      boundingSphere: C.BoundingSphere.fromVertices(vertices),
    })
    C.GeometryPipeline.computeNormal(geometry)
    instances.push(
      new C.GeometryInstance({
        geometry,
        attributes: {
          color: C.ColorGeometryInstanceAttribute.fromColor(C.Color.fromCssColorString(color)),
        },
      })
    )
  }
  return new C.Primitive({
    geometryInstances: instances,
    appearance: new C.PerInstanceColorAppearance({
      closed: false,
      translucent: false,
      faceForward: true,
    }),
    shadows: C.ShadowMode.ENABLED,
    asynchronous: false,
    allowPicking: false,
  })
}
