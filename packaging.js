'use strict'
const Packaging = (() => {
  const models = typeof module === 'undefined' ? PackageModels : require('./data/packages')
  const environment = { above: 10, below: 3, ambient: 25, seconds: 120 }
  const defaults = {
    dx: 0,
    dy: 0,
    rotation: 0,
    height: 1,
    power: 0,
    theta: 80,
    capacity: 1,
    limit: 85,
    tolerance: 0.25,
  }
  function settings(f) {
    return { ...defaults, power: f.loss ?? 0, ...f.fit }
  }
  function thermal(q, env) {
    const rise = q.power * q.theta,
      tau = q.theta * q.capacity
    const temperature = env.ambient - rise * Math.expm1(-env.seconds / tau)
    return { tau, temperature, steady: env.ambient + rise, margin: q.limit - temperature }
  }
  function geometry(b, f) {
    const q = settings(f)
    const model = q.step || (Object.hasOwn(models, q.model) ? models[q.model] : null)
    const r = ((f.angle + q.rotation) * Math.PI) / 180,
      c = Math.cos(r),
      s = Math.sin(r)
    const ox = f.x + q.dx,
      oy = f.y + q.dy
    let x = Infinity,
      y = Infinity,
      X = -Infinity,
      Y = -Infinity,
      h = q.height
    const points = []
    if (model) {
      const p = model.p
      let u = Infinity,
        v = Infinity,
        z = Infinity,
        U = -Infinity,
        V = -Infinity,
        Z = -Infinity
      for (let j = 0; j < p.length; j += 3) {
        u = Math.min(u, p[j])
        U = Math.max(U, p[j])
        v = Math.min(v, p[j + 1])
        V = Math.max(V, p[j + 1])
        z = Math.min(z, p[j + 2])
        Z = Math.max(Z, p[j + 2])
      }
      h = (Z - z) / 1000
      for (let j = 0; j < p.length; j += 3) {
        const a = (p[j] - (u + U) / 2) / 1000,
          d = ((p[j + 1] - (v + V) / 2) / 1000) * (f.back ? -1 : 1)
        const px = ox + c * a - s * d,
          py = oy - s * a - c * d,
          dz = (p[j + 2] - z) / 1000
        points.push(px, py, f.back ? -dz : b.thickness + dz)
        x = Math.min(x, px)
        y = Math.min(y, py)
        X = Math.max(X, px)
        Y = Math.max(Y, py)
      }
    } else {
      for (const pad of f.pads) {
        const angle = (pad.angle * Math.PI) / 180,
          a = Math.abs(Math.cos(angle)),
          d = Math.abs(Math.sin(angle)),
          dx = (a * pad.width + d * pad.height) / 2,
          dy = (a * pad.height + d * pad.width) / 2
        x = Math.min(x, pad.x - dx)
        X = Math.max(X, pad.x + dx)
        y = Math.min(y, pad.y - dy)
        Y = Math.max(Y, pad.y + dy)
      }
      if (x === Infinity) return null
      for (const dz of [0, h])
        for (const py of [Y, y])
          for (const px of [x, X]) points.push(px, py, f.back ? dz - h : b.thickness + dz)
    }
    return {
      x,
      y,
      X,
      Y,
      h,
      points,
      index: model
        ? model.ix
        : [
            0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 4, 6, 0, 6,
            2, 1, 3, 7, 1, 7, 5,
          ],
      model: !!model,
    }
  }
  // Check the whole package envelope. Testing only four corners misses
  // narrow concavities, through-slots and cutouts under a component.
  function crossesBox(g, loop) {
    let a = loop.at(-1)
    for (const b of loop) {
      let low = 0,
        high = 1
      for (let i = 0; i < 2; i++) {
        const d = b[i] - a[i],
          min = i ? g.y : g.x,
          max = i ? g.Y : g.X
        if (d === 0) {
          if (a[i] <= min || a[i] >= max) {
            high = 0
            break
          }
        } else {
          const u = (min - a[i]) / d,
            v = (max - a[i]) / d
          low = Math.max(low, Math.min(u, v))
          high = Math.min(high, Math.max(u, v))
        }
      }
      if (high > low) return true
      a = b
    }
    return false
  }
  function fitIssue(b, g) {
    if (g.x < 0 || g.y < 0 || g.X > b.w || g.Y > b.h) return 'Extends past board bounds'
    if (!b.outline) return 'Legacy bounds only · reimport the PCB to check fit'
    const link = typeof module === 'undefined' ? BoardLink : require('./board-link')
    const mid = [(g.x + g.X) / 2, (g.y + g.Y) / 2]
    if (!link.contains(b.outline, mid) || crossesBox(g, b.outline))
      return 'Extends past board outline'
    if (b.cutouts?.some((loop) => link.contains(loop, mid) || crossesBox(g, loop)))
      return 'Overlaps board cutout'
    if (
      b.holes?.some(
        ({ x, y, diameter }) =>
          Math.hypot(Math.max(g.x - x, x - g.X, 0), Math.max(g.y - y, y - g.Y, 0)) < diameter / 2
      )
    )
      return 'Overlaps mounting hole'
  }
  function analyze(b) {
    const env = { ...environment, ...b.study }
    let triangles = 12
    const items = b.components.map((f) => {
      const q = settings(f),
        g = geometry(b, f),
        issues = [],
        heat = thermal(q, env)
      triangles += (g?.index.length ?? 0) / 3
      if (triangles > 200000)
        throw Error('Board review exceeds 200,000 triangles. Simplify detailed package models.')
      const clearance = g ? (f.back ? env.below : env.above) - g.h : null
      if (!g) issues.push('No geometry')
      else {
        if (clearance < 0) issues.push('Enclosure overlap ' + (-clearance).toFixed(2) + ' mm')
        const issue = fitIssue(b, g)
        if (issue) issues.push(issue)
      }
      const delta = q.align ? Math.hypot(f.x + q.dx - q.targetX, f.y + q.dy - q.targetY) : null
      if (delta !== null && delta > q.tolerance) issues.push('Alignment exceeds tolerance')
      if (heat.margin < 0) issues.push('Temperature exceeds limit')
      return { g, f, heat, issues, delta, clearance }
    })
    for (const [i, a] of items.entries()) {
      if (!a.g) continue
      for (let j = 0; j < i; j++) {
        const d = items[j]
        if (!d.g || !!d.f.back !== !!a.f.back) continue
        if (
          Math.min(a.g.X, d.g.X) > Math.max(a.g.x, d.g.x) + 1e-6 &&
          Math.min(a.g.Y, d.g.Y) > Math.max(a.g.y, d.g.y) + 1e-6
        ) {
          for (const [one, other] of [
            [a, d],
            [d, a],
          ])
            if (one.issues.length < 10) one.issues.push('Bounds overlap ' + other.f.ref)
        }
      }
    }
    return items
  }
  function retain(old, b) {
    if (!old) return b
    b.study = old.study
    const key = (f) => JSON.stringify([f.ref, f.footprint, f.value])
    const map = new Map(old.components.map((f) => [key(f), f.fit]))
    for (const f of b.components) if (map.get(key(f))) f.fit = map.get(key(f))
    return b
  }
  return { models, environment, settings, thermal, geometry, analyze, retain }
})()
if (typeof module !== 'undefined') module.exports = Packaging
