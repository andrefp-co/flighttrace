'use strict'
// Run with Playwright Core and Chrome. All edits are confined to an ephemeral
// guest context. The local section algorithm is supplied by this checkout.
// Never send an edit, save a cloud project, use an account or request pricing.
const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const root = path.resolve(__dirname, '..')
const log = (...a) => console.log('FT87', ...a)
async function check(browser, width) {
  const touch = width < 600
  const ctx = await browser.newContext({
    viewport: { width, height: touch ? 844 : 900 },
    hasTouch: touch,
    isMobile: touch,
    serviceWorkers: 'block',
  })
  try {
    const page = await ctx.newPage()
    page.setDefaultTimeout(25000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.name))
    await page.route('**/*', (route) => {
      const req = route.request(),
        url = new URL(req.url())
      if (!['http:', 'https:'].includes(url.protocol)) return route.continue()
      if (url.origin === 'https://swort.org' && ['GET', 'HEAD'].includes(req.method()))
        return route.continue()
      return route.abort()
    })
    await page.goto(pathToFileURL(path.join(root, 'section-review.html')).href)
    for (const id of [
      'reset',
      'tip',
      'skin',
      'tip',
      'sensor',
      'tip',
      'skin',
      'tip',
      'sensor',
      'reset',
    ]) {
      await page.locator('#' + id).click()
      await page.locator('#verify').click()
      assert.match(await page.locator('#proof').innerText(), /Exact match/)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    }
    log(width, '10 offline example comparisons passed')
    await page.addInitScript({ path: path.join(root, 'section87.js') })
    await page.addInitScript({ path: path.join(root, 'revision87.js') })
    await page.addInitScript({ path: path.join(__dirname, 'study87.js') })
    // Only this disposable browser sees the instrumented copy. No deployed
    // resource is written. Limit hooks to the observed solver build.
    await page.route('https://swort.org/r14-properties.js*', async (route) => {
      const response = await route.fetch({ maxRedirects: 0 })
      let code = await response.text()
      const digest = require('node:crypto').createHash('sha256').update(code).digest('hex')
      if (digest !== '0945d5e87d3775505d2a94719e43f4d35c947786c8f154934584c16daf125553')
        return route.fulfill({ response })
      const markers = [['B', 'project']]
      log(
        width,
        'solver revision',
        digest,
        markers.map(([k]) => code.split('function ' + k + '(').length - 1)
      )
      for (const [id, kind] of markers) {
        const signature = 'function ' + id + '('
        if (code.split(signature).length !== 2) continue
        code = code.replace(
          signature,
          'function ' +
            id +
            '(...args){return globalThis.FTStudy87.kernel("' +
            kind +
            '",ft87' +
            id +
            ',args)}function ft87' +
            id +
            '('
        )
      }
      await route.fulfill({ response, body: code })
    })
    // Apply the same exact lattice cache to the pinned 86.6 browser fixture.
    // The private 87 solver already includes a wing cache.
    await page.route('https://swort.org/static/v86/studio.js*', async (route) => {
      const response = await route.fetch({ maxRedirects: 0 })
      const code = await response.text()
      const digest = require('node:crypto').createHash('sha256').update(code).digest('hex')
      if (digest !== '2357cd66c3ddf667d37c58295174a0a139fdb02713c92d56f9ea376567ff96a1')
        return route.fulfill({ response })
      const end = code.indexOf('lattice:g,')
      const start = code.lastIndexOf('function g(', end)
      log(width, 'lattice fixture', start, end, code[start + 1639] === '}')
      if (start < 0 || end < 0 || code[start + 1639] !== '}') return route.fulfill({ response })
      const body =
        code.slice(0, start) +
        'function g(...a){return globalThis.FTStudy87.kernel("lattice",ft87Wing,a)}function ft87Wing(' +
        code
          .slice(start + 'function g('.length, start + 1640)
          .replace('o(J,', '((A,b)=>globalThis.FTStudy87.kernel("solve",o,[A,b]))(J,') +
        code.slice(start + 1640)
      await route.fulfill({ response, body })
    })
    const response = await page.goto('https://swort.org/', {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    })
    log(width, 'hosted Home HTTP', response.status())
    assert.ok(response.ok())
    await page.locator('#openXR83').click()
    await page.waitForFunction(
      () => globalThis.XR75?.evidence?.()?.model?.parts?.length === 96,
      null,
      { timeout: 20000 }
    )
    const status = await page.evaluate(() => ({
      count: XR75.evidence().model.parts.length,
      mass: XR75.evidence().model.massKg,
      holds: XR75.meshFindings()?.length,
      review87: !!document.getElementById('xrRev87'),
      mesh: !!globalThis.R14Mesh,
      properties: !!globalThis.R14Properties,
    }))
    log(width, 'hosted sample', JSON.stringify(status))
    assert.equal(status.count, 96)
    assert.ok(Math.abs(status.mass - 2.617567623355686) < 1e-9, 'Unexpected initial XR revision')
    const cuts = await page.evaluate(async () => {
      const M = globalThis.R14Mesh,
        S = globalThis.FTSection87
      const src = await M.load(),
        d = XR75.design(),
        parts = M.build(src, d.edits),
        index = S.create()
      let cases = 0,
        reused = 0,
        coordinates = 0,
        fast = 0,
        full = 0,
        fixed = 0,
        study
      const pinned = S.create()
      function eq(a, b) {
        if (Object.is(a, b)) return true
        return (
          !!a &&
          !!b &&
          typeof a === 'object' &&
          typeof b === 'object' &&
          Array.isArray(a) === Array.isArray(b) &&
          Object.keys(a).length === Object.keys(b).length &&
          Object.keys(a).every((k) => Object.hasOwn(b, k) && eq(a[k], b[k]))
        )
      }
      function compare(list) {
        let a, b, c
        const calls = [
          () => {
            a = index.update(list)
          },
          () => {
            b = S.full(list)
          },
          () => {
            const delta = list === parts ? [] : list.filter((p, i) => p !== parts[i])
            c = study ? study.variant(delta) : (study = pinned.prepare(parts))
          },
        ]
        for (let k = 0; k < 3; k++) {
          const j = (cases + k) % 3,
            t = performance.now()
          calls[j]()
          const cost = performance.now() - t
          if (j === 0) fast += cost
          if (j === 1) full += cost
          if (j === 2) fixed += cost
        }
        if (!eq(c.section, b)) throw Error('Independent variant mismatch ' + cases)
        if (!eq(a.section, b)) throw Error('Section mismatch ' + cases)
        cases++
        coordinates += 4 * b.segments.length
        return a.reused
      }
      compare(parts)
      for (const [i, p] of src.entries()) {
        const edit = parts.slice()
        edit[i] = M.apply(p, { ...d.edits[p.id], move: [0, 0, 1] })
        if (compare(edit)) reused++
        compare(parts)
      }
      for (const id of ['P51', 'P30', 'P33']) {
        const i = src.findIndex((p) => p.id === id),
          p = src[i],
          edit = parts.slice()
        edit[i] = M.apply(p, {
          ...d.edits[id],
          move: [0, 350.5 - (p.minMm[1] + p.maxMm[1]) / 2, 0],
        })
        if (compare(edit)) throw Error('Missed new intersection')
        compare(parts)
      }
      return {
        cases,
        reused,
        coordinates,
        fast,
        full,
        fixed,
        triangles: parts.reduce((n, p) => n + p.pos.length / 9, 0),
      }
    })
    log(width, 'candidate cut on hosted XR', JSON.stringify(cuts))
    assert.equal(cuts.cases, 199)
    assert.equal(cuts.reused, 93)
    assert.equal(cuts.coordinates, 1518224)
    assert.equal(cuts.triangles, 520842)
    const study = await page.evaluate(async () => {
      const M = R14Mesh,
        P = R14Properties,
        D = R14Dynamics,
        L = XRLink
      const before = performance.now(),
        src = await M.load(),
        load = performance.now() - before,
        { name, edits: initial, equipment } = XR75.design()
      const d = { name, edits: initial, equipment }
      const start = performance.now(),
        session = await FTStudy87.create()
      const setup = performance.now() - start
      let prev, parts, plan
      function baseline(input, full) {
        const q = M.parse(input, src)
        const list =
          full || !prev
            ? M.build(src, q.edits)
            : src.map((p, i) =>
                JSON.stringify(q.edits[p.id]) === JSON.stringify(prev.edits[p.id])
                  ? parts[i]
                  : M.apply(p, q.edits[p.id] || {})
              )
        const model = P.compute(list, q.equipment, q)
        const dense = P.denseStations(model.wingStations),
          flight = D.properties(model)
        const next = L.plan(q, model, full ? undefined : plan).calculate()
        if (!full) {
          parts = list
          prev = q
          plan = next
        }
        return { model, dense, flight, linked: next.report }
      }
      function edits(d, sources, L) {
        const cases = []
        function add(label, change) {
          const next = structuredClone(d)
          change(next)
          cases.push({ label, d: next })
        }
        for (const part of sources)
          add(part.id, (v) => {
            v.edits[part.id] = { ...v.edits[part.id], move: [0, 0, 1] }
          })
        for (const id of ['P51', 'P30', 'P33'])
          add('enter ' + id, (v) => {
            const p = sources.find((g) => g.id === id)
            v.edits[id] = { move: [0, 350.5 - (p.minMm[1] + p.maxMm[1]) / 2, 0] }
          })
        add('return', () => {})
        add('avionics +20g', (v) => (v.equipment.find((e) => e.id === 'avionics').massG += 20))
        add(
          'move avionics',
          (v) => (v.equipment.find((e) => e.id === 'avionics').centerMm[0] += 25)
        )
        add('material density', (v) => {
          v.densityGcm3 = { LWPLA: 0.52, PETG: 1.14 }
        })
        add('new reserve', (v) => (v.powerPack = { ...L.defaults(), reserve: 30 }))
        add('change speed', (v) => (v.powerPack = { ...L.defaults(), speed: 22 }))
        add('change thermal conditions', (v) => (v.powerPack = { ...L.defaults(), ambient: 33 }))
        add('change capacity', (v) => (v.powerPack = { ...L.defaults(), wh: 120 }))
        add('rename', (v) => (v.name = 'XR review copy'))
        add('restore', () => {})
        add('repeat', () => {})
        return cases
      }
      const suite = [{ label: 'base', d }, ...edits(d, src, L)]
      const target = ['P24', 'P33', 'P35']
      const rows = [],
        totals = { old: load, fast: setup, full: load }
      let exact = 0
      let hits = { project: 0, lattice: 0, solve: 0 }
      for (const [i, example] of suite.entries()) {
        const id = example.label
        let input
        try {
          input = M.stringify(example.d, src)
        } catch (error) {
          throw Error(id + ' stringify ' + error.message)
        }
        let a, b, ref
        const row = { id }
        const timed = {
          fast() {
            a = session.run(input)
          },
          old() {
            b = baseline(input, false)
          },
          full() {
            ref = baseline(input, true)
          },
        }
        for (let k = 0; k < 3; k++) {
          const key = Object.keys(timed)[(i + k) % 3]
          const t = performance.now()
          try {
            timed[key]()
          } catch (error) {
            throw Error(id + ' ' + key + ' ' + error.message)
          }
          row[key] = performance.now() - t
          totals[key] += row[key]
        }
        try {
          exact += FTRevision87.compare(a.data, ref).numbers
          FTRevision87.compare(b, ref)
        } catch (e) {
          const shape = (x) => [
            typeof x.dense,
            x.dense?.length,
            JSON.stringify(x.dense)?.slice(0, 30),
          ]
          throw Error(
            [id, e.message, JSON.stringify([shape(a.data), shape(b), shape(ref)])].join(' ')
          )
        }
        for (const key of Object.keys(hits)) hits[key] += a.hits[key]
        rows.push(row)
        a.data.model.cgMm[0] = -1234
      }
      const med = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]
      const pairs = []
      for (const id of target) {
        const j = suite.findIndex((c) => c.label === id)
        const source = M.stringify(suite[j - 1].d, src),
          input = M.stringify(suite[j].d, src)
        const old = [],
          fast = []
        for (let i = 0; i < 9; i++) {
          session.run(source)
          baseline(source, false)
          let a, b
          function A() {
            const t = performance.now()
            a = session.run(input)
            fast.push(performance.now() - t)
          }
          function B() {
            const t = performance.now()
            b = baseline(input, false)
            old.push(performance.now() - t)
          }
          if (i % 2) {
            A()
            B()
          } else {
            B()
            A()
          }
          FTRevision87.compare(a.data, b)
        }
        pairs.push({ id, old: med(old), fast: med(fast) })
      }
      return {
        load,
        setup,
        exact,
        profile: session.stats(),
        hits,
        totals,
        base: rows[0],
        count: rows.length,
        slower: rows.filter((x) => x.fast > x.old).map((x) => x.id),
        pairs,
      }
    })
    log(width, 'shared comparison', JSON.stringify(study))
    assert.equal(study.count, 111)
    assert.ok(study.hits.solve > 0, 'No repeated load vectors detected')
    assert.equal(study.exact, 328560)
    assert.ok(study.hits.project > 0 && study.hits.lattice > 0, 'Unrecognized solver fixture')
    {
      const flights = await page.evaluate(async () => {
        function revision(base, i, defaults) {
          const d = structuredClone(base)
          const avionics = d.equipment.find((e) => e.id === 'avionics')
          if (i === 1 || i === 2) avionics.massG += 20
          if (i === 2) avionics.centerMm[0] += 40
          if (i === 3) d.edits.P40 = { rot: [0, 4, 0] }
          if (i === 4) {
            d.equipment.find((e) => e.id === 'battery').massG = 910
            d.powerPack = { ...defaults, volts: 22.2, wh: 155, mohm: 34, amps: 30 }
          }
          return JSON.stringify(d)
        }
        const profiles = [
          ['calm', 8],
          ['gust', 8],
          ['crosswind', 8],
          ['power', 40],
          ['approach', 40],
          ['touchdown', 40],
          ['ridge', 80],
          ['pulse', 5],
        ]
        function fly(lib, prepared, profile, seconds, coupled) {
          const { model, design } = prepared
          const manual = profile === 'pulse'
          const dt = manual ? 0.005 : 0.01
          const cfg = {
            scenario: manual ? 'calm' : profile,
            assist: !manual,
            dt,
            seed: 75,
            ...(coupled
              ? {
                  powerPack: design.powerPack ?? lib.L.defaults(),
                  batteryMassG: design.equipment.find((e) => e.id === 'battery').massG,
                }
              : {}),
          }
          const t = performance.now()
          const sim = lib.D.create(model, cfg)
          const created = performance.now()
          const frames = [sim.state]
          for (let i = 0; i < Math.round(seconds / dt) && !sim.state.stop; i++) {
            frames.push(
              manual
                ? sim.step({ roll: i < 80 ? 0.22 : 0, pitch: i < 160 ? 0.085 : 0 })
                : sim.step()
            )
          }
          const end = performance.now()
          return {
            setupMs: created - t,
            stepMs: end - created,
            totalMs: end - t,
            frames,
            settings: { cfg, dt: sim.dt, trim: sim.trim, info: sim.info },
          }
        }

        function exact(x, y, context) {
          let numbers = 0
          function walk(a, b) {
            if (typeof a === 'number') {
              if (!Number.isFinite(a)) throw Error(context + ' produced a non-finite value.')
              numbers++
            }
            if (a && typeof a === 'object') {
              const keys = Object.keys(a)
              if (
                !b ||
                typeof b !== 'object' ||
                Array.isArray(a) !== Array.isArray(b) ||
                keys.length !== Object.keys(b).length ||
                (Array.isArray(a) && a.length !== b.length)
              )
                return false
              for (const k of keys) if (!Object.hasOwn(b, k) || !walk(a[k], b[k])) return false
              return true
            }
            return Object.is(a, b)
          }
          if (!walk(x, y)) throw Error(context + ' differs')
          return numbers
        }

        const M = R14Mesh,
          P = R14Properties,
          D = R14Dynamics,
          L = XRLink
        const lib = { D, L },
          src = await M.load(),
          session = await FTStudy87.create()
        let flights = 0,
          frames = 0,
          numbers = 0,
          settings = 0
        for (let i = 0; i < 6; ++i) {
          const recipe = revision(XR75.design(), i, L.defaults())
          const design = M.parse(recipe, src)
          const original = P.compute(M.build(src, design.edits), design.equipment, design)
          const candidate = session.run(recipe).data.model
          FTRevision87.compare(candidate, original)
          for (const [profile, seconds] of profiles)
            for (const coupled of [false, true]) {
              const a = fly(lib, { model: original, design }, profile, seconds, coupled)
              const b = fly(
                lib,
                { model: candidate, design: M.parse(recipe, src) },
                profile,
                seconds,
                coupled
              )
              settings += exact(a.settings, b.settings, profile)
              numbers += exact(a.frames, b.frames, profile)
              frames += a.frames.length
              flights++
            }
        }
        return { flights, frames, numbers, settings }
      })
      log(width, 'replayed with hosted dynamics', JSON.stringify(flights))
      assert.equal(flights.flights, 96)
      assert.equal(flights.frames, 221650)
      assert.equal(flights.numbers, 10181452)
    }
    if (!(await page.locator('#xrEquip75').isVisible()))
      await page.locator('#xrInspector75').click()
    await page.locator('#xrEquip75').click()
    await page.locator('#xrCargo75 [data-item="2"]').click()
    assert.equal(Number(await page.inputValue('#xrWeight75')), 110)
    await page.fill('#xrWeight75', '130')
    await page.locator('#xrSetMass75').click()
    assert.ok(
      await page.evaluate(() => Math.abs(XR75.evidence().model.massKg - 2.637567623355686) < 1e-9)
    )
    const undo = page.locator('#xrUndo75:visible, #xrMobileUndo:visible').first()
    await undo.click()
    assert.equal(await page.evaluate(() => XR75.evidence().model.massKg), status.mass)
    for (const view of ['review', 'flight', 'design']) {
      await page.evaluate((view) => XR75.go(view), view)
      await page.waitForFunction((v) => location.hash === '#xr-' + v, view)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      log(
        width,
        view,
        await page.evaluate(() => [
          location.hash,
          document.title,
          document.documentElement.scrollWidth,
          innerWidth,
          document.body.innerText.replace(/\s+/g, ' ').slice(0, 180),
        ])
      )
    }
    log(width, 'guest mass edit and undo passed. JS errors', errors.length)
    assert.deepEqual(errors, [])
  } finally {
    await ctx.close()
  }
}
async function main() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  })
  let failures = 0
  try {
    for (const width of [1440, 390]) {
      try {
        await check(browser, width)
      } catch (e) {
        log(width, 'FAILED', e.message.split('\n')[0].slice(0, 440))
        failures++
      }
    }
    assert.equal(failures, 0)
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error('FT87 browser test failed', e.message.split('\n')[0])
  process.exitCode = 1
})
