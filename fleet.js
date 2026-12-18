'use strict'
// Boeing D6-58333 Rev P, sections 2.2.1 through 2.2.3. Metres from the nose.
// The surface lofts and internal detail are original illustrative geometry.
const Fleet = (() => {
  const A = typeof module === 'undefined' ? Assembly : require('./assembly')
  const models = [
    ...[
      [8, 56.72, 16.92, 17.76, 9.73, 22.78],
      [9, 62.81, 17.02, 20.8, 9.91, 25.83],
      [10, 68.3, 17.02, 23.85, 9.71, 28.88],
    ].map(([v, length, height, intake, engineOffset, wheelbase]) => ({
      name: 'Boeing 787-' + v,
      length,
      height,
      intake,
      engineOffset,
      wheelbase,
      span: 60.12,
      tail: 19.81,
      width: 5.77,
      depth: 5.94,
      track: 9.8,
      noseGear: 5.41,
      kind: 'transport',
      speed: 248,
      alt: 11000,
    })),
    {
      name: 'Skyhawk size study',
      kind: 'trainer',
      length: 8.3,
      span: 11,
      height: 2.7,
      speed: 55,
      alt: 2600,
    },
    {
      name: 'Cirrus Ridge · glider',
      kind: 'glider',
      length: 7.8,
      span: 18,
      height: 1.5,
      speed: 38,
      alt: 3600,
    },
    {
      name: 'Meridian · delta concept',
      kind: 'delta',
      length: 31,
      span: 16,
      height: 6.5,
      speed: 610,
      alt: 18000,
    },
    {
      name: 'Horizon · high-speed concept',
      kind: 'lifting',
      length: 24,
      span: 13,
      height: 4,
      speed: 1750,
      alt: 35000,
    },
    {
      name: 'Quadcopter drone · inspection',
      profile: 'drone',
      length: 0.6,
      span: 0.608,
      height: 0.122,
      speed: 0,
      alt: 2,
    },
    {
      name: 'Fixed-wing UAV · survey',
      profile: 'survey',
      length: 1.26,
      span: 2.2,
      height: 0.38,
      speed: 18,
      alt: 120,
    },
    {
      name: 'Model rocket · recovery replay',
      profile: 'rocket',
      length: 1.42,
      span: 0.4,
      height: 0.4,
      speed: 0,
      alt: 0,
    },
  ]
  function make(id, gear = true) {
    const model = models[id]
    if (!model) throw Error('Unknown airframe')
    const { length: L, span: B, height: H, kind } = model
    const parts = []
    let shape
    function part(name, tone = 211, role = 3) {
      shape = { points: [], index: [], tone }
      parts.push({ ...A.make(7), name, role, shape, reference: id })
    }
    function vertex([x, y, z]) {
      shape.points.push(+x.toFixed(5), +(L / 2 - y).toFixed(5), +z.toFixed(5))
      return shape.points.length / 3 - 1
    }
    function skin(stations, fn, n, caps = true) {
      let prev
      stations.forEach((s, i) => {
        const ring = Array.from({ length: n }, (_, j) => vertex(fn(s, (2 * Math.PI * j) / n)))
        for (let j = 0; j < n; j++) {
          const k = (j + 1) % n
          if (prev) shape.index.push(prev[j], ring[j], ring[k], prev[j], ring[k], prev[k])
          if (caps && j > 0 && j < n - 1) {
            if (i === 0) shape.index.push(ring[0], ring[j], ring[k])
            if (i === stations.length - 1) shape.index.push(ring[0], ring[k], ring[j])
          }
        }
        prev = ring
      })
    }
    function tube(stations, x = 0, n = 32) {
      skin(stations, ([y, w, h, z], t) => [x + w * Math.cos(t), y, z + h * Math.sin(t)], n)
    }
    function foil(stations, side, vertical = false) {
      skin(
        stations,
        ([r, lead, c, z, th], t) => {
          const u = (1 - Math.cos(t)) / 2
          const v = th * Math.sin(t) * (0.7 + 0.3 * Math.cos(t))
          return vertical ? [v, lead + c * u, r] : [r * side, lead + c * u, z + v]
        },
        24
      )
    }
    function wheels(x, y, r, w) {
      skin([x - w / 2, x + w / 2], (a, t) => [a, y + r * Math.cos(t), r + r * Math.sin(t)], 20)
    }
    function strut(x, y, r, h, d) {
      skin([r, h], (z, t) => [x + d * Math.cos(t), y + d * Math.sin(t), z], 12)
    }
    if (model.profile === 'drone') {
      part('Central enclosure', 204)
      tube([
        [0.19, 0.044, 0.021, 0.074],
        [0.24, 0.075, 0.04, 0.078],
        [0.36, 0.068, 0.035, 0.076],
        [0.415, 0.036, 0.018, 0.074],
      ])
      part('Camera housing', 48)
      tube([
        [0.144, 0.027, 0.027, 0.044],
        [0.208, 0.033, 0.032, 0.044],
      ])
      part('Optical glass', -1)
      tube([
        [0.14, 0.019, 0.019, 0.044],
        [0.145, 0.02, 0.02, 0.044],
      ])
      for (const side of [-1, 1])
        for (const row of [-1, 1]) {
          const x = side * 0.174,
            y = 0.3 + row * 0.17
          part((row < 0 ? 'Front' : 'Rear') + (side < 0 ? ' left' : ' right') + ' boom', 73)
          skin(
            [0.18, 1],
            (u, a) => [
              x * u + 0.012 * Math.cos(a),
              0.3 + row * 0.17 * u - side * row * 0.012 * Math.cos(a),
              0.074 + 0.011 * Math.sin(a),
            ],
            12
          )
          part('Motor housing ' + parts.length, 115)
          strut(x, y, 0.049, 0.106, 0.021)
          strut(x, y, 0.106, 0.122, 0.009)
          part('Rotor ' + parts.length, 47)
          for (const sign of [-1, 1]) {
            const angle = side * row * 0.52
            skin(
              [
                [0.007, 0.006],
                [0.042, 0.012],
                [0.115, 0.007],
                [0.13, 0.002],
              ],
              ([r, w], a) => [
                x + sign * r * Math.cos(angle) - w * Math.sin(angle) * Math.cos(a),
                y + sign * r * Math.sin(angle) + w * Math.cos(angle) * Math.cos(a),
                0.115 + 0.002 * Math.sin(a),
              ],
              10
            )
          }
          part('Foot ' + parts.length, 57)
          strut(x, y, 0, 0.05, 0.008)
        }
      return parts
    }
    if (model.profile === 'rocket') {
      part('Exhibit body', 221)
      tube(
        [
          [0.24, 0.078, 0.078, 0],
          [1.42, 0.078, 0.078, 0],
        ],
        0,
        40
      )
      part('Ogive display cap', 65)
      tube(
        [
          [0, 0.003, 0.003, 0],
          [0.055, 0.034, 0.034, 0],
          [0.14, 0.064, 0.064, 0],
          [0.24, 0.078, 0.078, 0],
        ],
        0,
        40
      )
      part('Identification bands', 63)
      for (const z of [0.31, 0.39, 1.19, 1.37])
        tube(
          [
            [z, 0.079, 0.079, 0],
            [z + 0.032, 0.079, 0.079, 0],
          ],
          0,
          40
        )
      for (let j = 0; j < 4; j++) {
        const a = (j * Math.PI) / 2
        part('Tail panel ' + (j + 1), j % 2 ? 65 : 178)
        skin(
          [
            [0.074, 1.06, 0.34],
            [0.2, 1.3, 0.12],
          ],
          ([r, y, c], t) => [
            r * Math.cos(a) - 0.006 * Math.sin(t) * Math.sin(a),
            y + (c * (1 - Math.cos(t))) / 2,
            r * Math.sin(a) + 0.006 * Math.sin(t) * Math.cos(a),
          ],
          12
        )
      }
      return parts
    }
    if (model.profile === 'survey') {
      part('Survey fuselage', 211, 0)
      tube([
        [0, 0.008, 0.008, 0.13],
        [0.08, 0.068, 0.055, 0.13],
        [0.29, 0.089, 0.088, 0.13],
        [0.58, 0.06, 0.055, 0.13],
        [1.2, 0.018, 0.018, 0.15],
        [1.26, 0.007, 0.01, 0.15],
      ])
      part('Camera window', -1)
      tube([
        [0.17, 0.038, 0.026, 0.06],
        [0.32, 0.044, 0.026, 0.06],
      ])
      for (const side of [-1, 1]) {
        part(side === 1 ? 'Right wing' : 'Left wing', 223, 1)
        foil(
          [
            [0, 0.29, 0.34, 0.17, 0.03],
            [0.68, 0.36, 0.26, 0.2, 0.022],
            [1.03, 0.46, 0.15, 0.25, 0.011],
            [1.07, 0.49, 0.1, 0.27, 0.006],
          ],
          side
        )
        part('Contrast tip ' + parts.length, 55)
        foil(
          [
            [1.07, 0.49, 0.1, 0.27, 0.006],
            [1.1, 0.52, 0.052, 0.29, 0.004],
          ],
          side
        )
        part('Tailplane ' + parts.length, 183, 2)
        foil(
          [
            [0, 0.992, 0.21, 0.145, 0.014],
            [0.32, 1.07, 0.1, 0.16, 0.006],
          ],
          side
        )
      }
      part('Vertical tail', 69)
      foil(
        [
          [0.15, 0.92, 0.31, 0, 0.013],
          [0.38, 1.13, 0.08, 0, 0.005],
        ],
        1,
        true
      )
      return parts
    }
    if (kind === 'transport') {
      const { intake: f, engineOffset: d, noseGear, track, wheelbase } = model
      const mid = 5.34
      part('Pressure shell · reference', 225, 0)
      const sections = [
        [0, 0.035, 0.035, 3.93],
        [0.32, 0.71, 0.48, 4],
        [1, 1.34, 0.99, 4.17],
        [2.2, 1.95, 1.64, 4.55],
        [3.5, 2.38, 2.31, 4.95],
        [5.2, 2.7, 2.75, 5.2],
        [7.4, 2.855, 2.94, 5.31],
        [9, 2.885, 2.97, mid],
        [L - 17, 2.885, 2.97, mid],
        [L - 13, 2.73, 2.79, 5.48],
        [L - 9, 2.27, 2.2, 5.92],
        [L - 5, 1.49, 1.33, 6.52],
        [L - 2, 0.76, 0.62, 6.96],
        [L - 0.81, 0.08, 0.08, 7.14],
      ]
      tube(sections, 0, 48)
      part('Flight deck glazing', -1)
      // Glazing follows the loft instead of intersecting it.
      for (const side of [-1, 1])
        for (const [a, b, left, right] of [
          [1.12, 2.1, 0.36, 1.51],
          [2.16, 3.12, 0.34, 0.76],
          [3.18, 4.02, 0.33, 0.62],
        ]) {
          const corner = (y, t) => {
            const j = sections.findIndex((q) => q[0] >= y),
              u = sections[j - 1],
              v = sections[j]
            const [, w, h, z] = u.map((x, i) => x + ((v[i] - x) * (y - u[0])) / (v[0] - u[0]))
            return vertex([side * (w + 0.032) * Math.cos(t), y, z + (h + 0.032) * Math.sin(t)])
          }
          const grid = Array.from({ length: 11 }, (_, i) =>
            Array.from({ length: 13 }, (_, j) => {
              const u = i / 10,
                v = j / 12
              const inset = 0.042 * Math.max(0, 1 - Math.min(j, 12 - j))
              return corner(
                a + (b - a) * (inset + (1 - 2 * inset) * u),
                left + (right - left) * v + 0.02 * u
              )
            })
          )
          for (let i = 0; i < 10; i++)
            for (let j = 0; j < 12; j++) {
              const p = grid[i],
                q = grid[i + 1]
              shape.index.push(p[j], q[j], q[j + 1], p[j], q[j + 1], p[j + 1])
            }
        }
      for (const side of [-1, 1]) {
        const label = side < 0 ? 'Port' : 'Starboard'
        part(label + ' · cabin glazing', 40)
        for (let y = 7.8; y < L - 14; y += 0.56) {
          if ([9.8, f + 0.6, L - 19].some((a) => Math.abs(y - a) < 0.7)) continue
          const sec = sections.findIndex((s) => s[0] >= y),
            a = sections[sec - 1],
            b = sections[sec]
          const width = a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0])
          skin(
            [width - 0.13, width + 0.012],
            (x, t) => [side * x, y + 0.143 * Math.cos(t), 5.7 + 0.214 * Math.sin(t)],
            10
          )
        }
        part(label + ' · swept wing', 195, 1)
        foil(
          [
            [1.8, f + 0.4, 12.7, 4.1, 0.83],
            [5.5, f + 3.2, 9.9, 4.13, 0.64],
            [11.9, f + 7.6, 5.8, 4.68, 0.39],
            [20, f + 13.1, 3.8, 5.76, 0.23],
            [26, f + 17.1, 2.42, 6.77, 0.14],
            [29.3, f + 19.94, 1.68, 7.54, 0.072],
            [30.06, f + 21.48, 0.27, 7.91, 0.025],
          ],
          side
        )
        part(label + ' · horizontal tail', 199, 2)
        foil(
          [
            [0.2, L - 10.4, 5.72, 6.98, 0.34],
            [8.8, L - 4.73, 2.28, 7.76, 0.14],
            [9.905, L - 3.72, 1.23, 7.96, 0.08],
          ],
          side
        )
        part(label + ' · pylon', 148)
        foil(
          [
            [3.15, f + 0.95, 5.3, 0, 0.42],
            [5.37, f + 4.6, 4.4, 0, 0.21],
          ],
          1,
          true
        )
        for (let j = 0; j < shape.points.length; j += 3) shape.points[j] += side * d
        part(label + ' · fan cowl', 224)
        tube(
          [
            [f, 1.67, 1.67, 2.87],
            [f + 0.45, 1.86, 1.86, 2.87],
            [f + 2.15, 1.95, 1.95, 2.87],
            [f + 4.9, 1.67, 1.65, 2.87],
            [f + 5.43, 1.52, 1.51, 2.87],
          ],
          side * d
        )
        part(label + ' · inlet and exhaust', 42)
        tube(
          [
            [f - 0.015, 1.48, 1.48, 2.87],
            [f + 0.02, 1.49, 1.49, 2.87],
          ],
          side * d
        )
        tube(
          [
            [f + 5.39, 1.49, 1.49, 2.87],
            [f + 5.54, 1.38, 1.38, 2.87],
            [f + 6.22, 0.74, 0.74, 2.87],
            [f + 6.7, 0.23, 0.23, 2.87],
          ],
          side * d
        )
        part(label + ' · spinner', 130)
        tube(
          [
            [f - 0.19, 0.05, 0.05, 2.87],
            [f - 0.03, 0.31, 0.31, 2.87],
          ],
          side * d,
          16
        )
      }
      part('Vertical stabilizer', 93, 0)
      foil(
        [
          [6.96, L - 14.5, 13.1, 0, 0.64],
          [8.4, L - 10, 8.49, 0, 0.53],
          [15.95, L - 4.52, 4.1, 0, 0.18],
          [H, L - 3.06, 3.06, 0, 0.1],
        ],
        1,
        true
      )
      if (gear) {
        part('Main and nose struts', 152)
        strut(0, noseGear, 0.46, 3.3, 0.11)
        for (const s of [-1, 1]) strut((s * track) / 2, noseGear + wheelbase, 0.67, 4.5, 0.2)
        part('Landing gear tires', 32)
        for (const s of [-1, 1]) {
          wheels(s * 0.27, noseGear, 0.46, 0.31)
          for (const off of [-0.5, 0.5])
            for (const dy of [-0.79, 0.79])
              wheels((s * track) / 2 + off, noseGear + wheelbase + dy, 0.67, 0.43)
        }
      }
    } else {
      const trainer = kind === 'trainer',
        sail = kind === 'glider',
        slim = trainer || sail
      const r = L * (trainer ? 0.081 : sail ? 0.044 : 0.043),
        z = slim ? r * 1.68 : r * 1.45
      part('Fuselage', 222, 0)
      tube([
        ...(trainer
          ? [
              [0.32, 0.29, 0.28, z],
              [0.53, 0.49, 0.42, z],
            ]
          : [[0, 0.01, 0.01, z]]),
        [0.09 * L, trainer ? 0.5 : 0.51 * r, trainer ? 0.44 : 0.53 * r, z],
        [0.26 * L, r, r, z],
        [0.42 * L, r, r, z],
        [0.83 * L, 0.32 * r, 0.35 * r, z + 0.28 * r],
        [L, 0.05 * r, 0.06 * r, z + 0.44 * r],
      ])
      part('Canopy', -1)
      tube([
        [L * 0.135, 0.05, 0.05, z + 0.53 * r],
        [L * 0.26, r * 0.9, r * 0.69, z + 0.76 * r],
        [L * 0.35, r * 0.85, r * 0.66, z + 0.76 * r],
        [L * 0.48, r * 0.3, r * 0.16, z + 0.64 * r],
      ])
      for (const s of [-1, 1]) {
        part((s === 1 ? 'Right' : 'Left') + ' panel', 194, 1)
        const w = trainer ? z + 0.98 * r : z
        foil(
          slim
            ? [
                [0, L * 0.29, L * 0.225, w, 0.14],
                [B * 0.33, L * 0.31, L * 0.2, w + 0.17, 0.09],
                [B * 0.5, L * 0.36, L * 0.125, w + 0.28, 0.055],
              ]
            : [
                [0, L * 0.18, L * 0.71, w, r * 0.61],
                [B * 0.31, L * 0.56, L * 0.29, w, r * 0.24],
                [B * 0.5, L * 0.79, L * 0.075, w + 0.26, 0.08],
              ],
          s
        )
        if (slim) {
          part('Tailplane ' + s, 174, 2)
          foil(
            [
              [0, L * 0.79, L * 0.19, z + r * 0.48, 0.08],
              [B * (sail ? 0.086 : 0.16), L * 0.86, L * 0.129, z + r * 0.6, 0.035],
            ],
            s
          )
        }
      }
      part('Fin', 94, 0)
      foil(
        [
          [z, L * 0.69, L * 0.29, 0, 0.12],
          [H, L * 0.88, L * 0.115, 0, 0.025],
        ],
        1,
        true
      )
      if (trainer) {
        part('Lift struts', 206)
        for (const s of [-1, 1])
          skin(
            [0, 1],
            (t, a) => [
              s * (0.46 + 2.8 * t),
              3.1 + 0.05 * Math.cos(a),
              z - 0.37 + t * (r + 0.42) + 0.035 * Math.sin(a),
            ],
            10
          )
        part('Spinner', 161)
        tube([
          [0, 0.02, 0.02, z],
          [0.06, 0.125, 0.125, z],
          [0.19, 0.17, 0.17, z],
          [0.32, 0.17, 0.17, z],
        ])
        part('Rotor blades', 42)
        for (const s of [-1, 1])
          skin(
            [
              [0.12, 0.04],
              [0.37, 0.075],
              [0.86, 0.052],
              [0.95, 0.017],
            ],
            ([h, w], a) => [w * Math.cos(a), 0.24 + 0.021 * Math.sin(a), z + s * h],
            12
          )
      }
      if (gear && trainer) {
        part('Undercarriage', 52)
        for (const s of [-1, 0, 1]) {
          const y = s ? 3.42 : 1.22
          strut(s, y, 0.17, z, 0.055)
          wheels(s, y, 0.17, 0.14)
        }
      }
    }
    return parts
  }
  return { models, make }
})()
if (typeof module !== 'undefined') module.exports = Fleet
