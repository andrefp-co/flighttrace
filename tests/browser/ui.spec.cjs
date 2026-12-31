'use strict'
// Browser regression checks. Run with `npm run test:browser [base URL]`.
// Not part of `npm test`: continuous integration has no browser.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('playwright')

const root = path.join(__dirname, '..', '..')
const types = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  svg: 'image/svg+xml',
  jpg: 'image/jpeg',
  csv: 'text/csv',
}
function serve() {
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const file = path.join(root, name.endsWith('/') ? name + 'index.html' : name)
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'content-type': types[path.extname(file).slice(1)] || 'application/octet-stream',
    })
    fs.createReadStream(file).pipe(res)
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

const desktop = { width: 1440, height: 900 },
  phone = { width: 390, height: 844 }
const autosave = 'swort.flighttrace.autosave.1'
let base, browser
const tests = []
const test = (name, fn) => tests.push([name, fn])

async function visit(route, { viewport = desktop, context, init } = {}) {
  const ctx = context || (await browser.newContext({ viewport }))
  const page = await ctx.newPage()
  page.problems = []
  page.alerts = []
  page.on('pageerror', (e) => page.problems.push('pageerror ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') page.problems.push('console ' + m.text())
  })
  page.on('dialog', (d) => {
    page.alerts.push(d.message())
    d.dismiss().catch(() => {})
  })
  if (init) await page.addInitScript(init)
  await page.goto(base + route)
  if (route.startsWith('index'))
    await page.waitForFunction(() =>
      /Saved|Unsaved/.test(document.getElementById('saved').textContent)
    )
  return page
}
const project = (page) => page.evaluate(() => saveProject())
require('./accessibility.cjs')({ test, visit, desktop, phone })
require('./hub65.cjs')({ test, visit, phone })
require('./studio67.cjs')({ test, visit })
require('./launch67.cjs')({ test, visit, phone })
require('./recording66.cjs')({ test, visit, phone })
require('./studio65.cjs')({ test, visit, phone })
require('./telemetry.cjs')({ test, visit, phone })
require('./preorder.cjs')({ test, visit, phone })
require('./isolation.cjs')({ test, visit, phone })
require('./pilot.cjs')({ test, visit, phone })
require('./academy63.cjs')({ test, visit, phone })
require('./access63.cjs')({ test, visit })
require('./launch.cjs')({ test, visit, phone })
require('./mobile-tools.cjs')({ test, visit, phone })
require('./menu-loading.cjs')({ test, visit })
require('./studio-startup.cjs')({ test, visit })
require('./world-loading.cjs')({ test, visit, phone })
require('./project-integrity.cjs')({ test, visit })
test('a filtered package pad corresponds to the PCB part placed on mobile',async()=>{
  const page=await visit('index.html#layout',{viewport:phone})
  await page.click('[data-panel="File"]')
  await page.click('#mlNew')
  await page.click('[data-panel="Parts"]')
  await page.selectOption('#mlLibrary','STM32F405RGTx')
  await page.click('#mlInspectPackage')
  assert.equal(await page.locator('#pkgSketch rect').count(),64)
  await page.fill('#pkgFind','VDD')
  await page.locator('#pkgList button:visible').last().click()
  assert.equal(await page.getAttribute('#pkgSketch .picked','data-pin'),'64')
  assert.ok(await page.locator('#packageView').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.click('#pkgPlace')
  await page.click('#mlCanvas')
  await page.click('[data-panel="Inspector"]')
  assert.equal(await page.locator('#mlProps input[list]').count(),64)
  assert.deepEqual(page.problems,[])
})
test('best move simulates, checks stale changes, applies and undoes on mobile', async () => {
  const page = await visit('index.html#electrical', { viewport: phone })
  await page.waitForSelector('#busFields input')
  const before = await page.evaluate(() => busValues())
  await page.click('#moveBadge')
  await page.click('#studyTab')
  await page.waitForSelector('.studyOption')
  assert.equal(await page.locator('.studyOption').count(), 3)
  assert.ok(await page.evaluate(() => $('moveCoach').scrollWidth <= $('moveCoach').clientWidth))
  assert.deepEqual(await page.evaluate(() => busValues()), before)
  await page.evaluate(() => { busInputs.limit.value = 3 })
  await page.locator('.studyOption button').first().click()
  assert.match(await page.innerText('#studyStatus'), /Inputs changed/)
  await page.evaluate(v => { busInputs.limit.value = v }, before.limit)
  await page.locator('.studyOption button').first().click()
  const after = await page.evaluate(() => busValues())
  assert.equal(after.limit, before.limit)
  assert.ok(after.efficiency > before.efficiency)
  await page.evaluate(() => { busInputs.sensors.value = 33 })
  await page.click('#studyUndo')
  assert.match(await page.innerText('#studyStatus'), /Inputs changed/)
  await page.evaluate(v => { busInputs.sensors.value = v }, before.sensors)
  await page.click('#studyUndo')
  assert.deepEqual(await page.evaluate(() => busValues()), before)
  await page.click('#practiceTab')
  await page.locator('#practiceOptions button').last().click()
  assert.match(await page.innerText('#practiceAnswer'), /Correct/)
  assert.deepEqual(page.problems, [])
})
test('move coach distinguishes a raised limit from reduced current and clears on import', async () => {
  const page = await visit('index.html#electrical')
  await page.waitForSelector('#busFields input')
  await page.click('#moveBadge')
  await page.click('#moveClose')
  const change = async (key, value) => {
    await page.evaluate(([key, value]) => {
      busInputs[key].value = value
      busInputs[key].dispatchEvent(new Event('input'))
    }, [key, value])
    await page.click('#moveBadge')
  }
  await change('limit', 20)
  assert.match(await page.innerText('#moveDetail'), /monitor changed/)
  await page.click('#moveClose')
  await change('limit', 2.2)
  await page.click('#moveClose')
  await change('computer', 3)
  assert.equal(await page.innerText('#moveDetail h3'), 'Improved')
  assert.match(await page.innerText('#moveDetail'), /199 → 0/)
  await page.selectOption('#moveCompare', { index: 1 })
  assert.equal(await page.innerText('#moveDetail h3'), 'Review')
  await page.selectOption('#moveCompare', { index: 0 })
  assert.equal(await page.innerText('#moveDetail h3'), 'Improved')
  await page.setViewportSize(phone)
  assert.ok(await page.isVisible('#moveDetail h3'))
  assert.ok(await page.evaluate(() => $('moveCoach').scrollWidth <= $('moveCoach').clientWidth))
  await page.click('#moveList button:nth-child(2)')
  assert.equal(await page.innerText('#moveDetail h3'), 'Review')
  await page.click('#moveClose')
  await page.evaluate(() => restoreRun(JSON.parse(saveProject())))
  await page.click('#moveBadge')
  assert.equal(await page.locator('#moveList button').count(), 1)
  assert.deepEqual(page.problems, [])
})
const closed = (page, id) => page.waitForSelector('#' + id + ':not([open])', { state: 'attached' })
const press = (page, id) => page.evaluate((id) => document.getElementById(id).click(), id)
// Resolves once the import has either restored the project or reported a message,
// and returns that message (null after a successful import).
async function importText(page, text) {
  const file = path.join(os.tmpdir(), 'flighttrace-ui-' + process.pid + '.json')
  fs.writeFileSync(file, text)
  await page.evaluate(() => {
    window.importResult = undefined
    if (window.importHooked) return
    window.importHooked = true
    const restore = window.restoreRun
    window.restoreRun = (data) => {
      restore(data)
      window.importResult = null
    }
    window.alert = (message) => (window.importResult = String(message))
  })
  try {
    await page.setInputFiles('#file', file)
    await page.waitForFunction(() => window.importResult !== undefined)
    return await page.evaluate(() => window.importResult)
  } finally {
    fs.rmSync(file, { force: true })
  }
}

const routes = [
  ['index.html', null],
  ['index.html#cad', null],
  ['index.html#bench', null],
  ['index.html#schematic', 'wiring'],
  ['index.html#review', 'reviewWindow'],
  ['index.html#projects', 'projectHub'],
  ['analyzer.html', null],
  ['analyzer.html#diagnostics', 'evidenceDesk'],
  ['research.html', null],
]
for (const viewport of [desktop, phone])
  for (const [route, dialog] of routes)
    test(route + ' at ' + viewport.width + ' loads cleanly without overflow', async () => {
      const page = await visit(route, { viewport })
      if (dialog) await page.waitForSelector('#' + dialog + '[open]', { timeout: 5000 })
      const state = await page.evaluate(() => {
        const top = document.querySelector('dialog[open]') || document.body
        const clipped = []
        for (const el of top.querySelectorAll('button,input,select,textarea,a[href]')) {
          const r = el.getBoundingClientRect()
          if (!r.width || !r.height || (r.right <= innerWidth + 1 && r.left >= -1)) continue
          let host = el.parentElement,
            scrolls = false
          for (; host && host !== document.body; host = host.parentElement)
            if (
              /auto|scroll/.test(getComputedStyle(host).overflowX) &&
              host.scrollWidth > host.clientWidth
            )
              scrolls = true
          if (!scrolls) clipped.push(el.id || el.textContent.trim().slice(0, 20))
        }
        return {
          wide: document.documentElement.scrollWidth - innerWidth,
          clipped,
          open: [...document.querySelectorAll('dialog[open]')].map((d) => d.id),
        }
      })
      assert.ok(state.wide <= 0, 'horizontal overflow of ' + state.wide + ' px')
      assert.deepEqual(state.clipped, [], 'controls outside the viewport')
      assert.deepEqual(state.open, dialog ? [dialog] : [])
      assert.deepEqual(page.problems, [])
      assert.deepEqual(page.alerts, [])
    })

test('a Bench deep link on a phone keeps the navigation header in view', async () => {
  const page = await visit('index.html#bench', { viewport: phone })
  await page.waitForFunction(() => !document.getElementById('labDesk').hidden)
  await page.waitForLoadState('load')
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())))
  assert.equal(await page.evaluate(() => scrollY), 0)
})

test('dialogs open from the keyboard, close on Escape and return focus', async () => {
  for (const viewport of [desktop, phone]) {
    const page = await visit('index.html#bench', { viewport })
    for (const [opener, dialog] of [
      ['help', 'guide'],
      ['export', 'files'],
      ['versions', 'projectHub'],
      ['assistant', 'copilot'],
      ['schematic', 'wiring'],
      ['openReview', 'reviewWindow'],
    ]) {
      await page.focus('#' + opener)
      await page.keyboard.press('Enter')
      await page.waitForSelector('#' + dialog + '[open]')
      const inside = await page.evaluate(
        (id) => document.getElementById(id).contains(document.activeElement),
        dialog
      )
      assert.ok(inside, 'focus moves into ' + dialog)
      await page.keyboard.press('Escape')
      await closed(page, dialog)
      assert.equal(await page.evaluate(() => document.activeElement.id), opener)
    }
    assert.deepEqual(page.problems, [])
  }
})

test('schematic node labels match the netlist of every preset', async () => {
  const page = await visit('index.html#bench')
  const presets = await page.evaluate(() => Object.keys(Circuit.presets))
  assert.ok(presets.length >= 5)
  for (const key of presets) {
    const seen = await page.evaluate((key) => {
      const cases = document.getElementById('cases')
      cases.value = key
      cases.dispatchEvent(new Event('change'))
      document.getElementById('schematic').click()
      const lines = Lab.save()
        .net.split('\n')
        .map((l) => l.split('//')[0].trim())
        .filter((l) => l && !l.startsWith('*'))
        .map((l) => l.split(/\s+/))
      const svg = document.querySelector('#wiringMap svg')
      const rows = {}
      for (const t of svg.querySelectorAll(':scope > text'))
        rows[t.textContent === '0 · GND' ? '0' : t.textContent] = +t.getAttribute('y') - 4
      const parts = [...svg.querySelectorAll('g[role=button]')].map((g) => ({
        name: g.getAttribute('aria-label').replace('Edit ', ''),
        dots: [...g.querySelectorAll(':scope > circle')].map((c) => +c.getAttribute('cy')),
      }))
      const fields = [...document.querySelectorAll('.branchRow')].map((r) =>
        [...r.querySelectorAll('input')].map((i) => i.value).join(' ')
      )
      document.getElementById('wiring').close()
      return { lines, rows, parts, fields }
    }, key)
    const nodes = new Set(seen.lines.flatMap((l) => l.slice(1, 3)))
    nodes.add('0')
    assert.deepEqual(Object.keys(seen.rows).sort(), [...nodes].sort(), key + ' node labels')
    assert.equal(seen.parts.length, seen.lines.length, key + ' part count')
    for (const [i, line] of seen.lines.entries()) {
      assert.equal(seen.parts[i].name, line[0])
      assert.deepEqual(
        seen.parts[i].dots,
        [seen.rows[line[1]], seen.rows[line[2]]],
        key + ' ' + line[0] + ' terminals sit on its nodes'
      )
      assert.equal(seen.fields[i], line.join(' '))
    }
  }
  assert.deepEqual(page.problems, [])
})

test('diagnostic findings move the cursor and the print view raises no error', async () => {
  for (const viewport of [desktop, phone]) {
    const page = await visit('analyzer.html#diagnostics', { viewport })
    await page.waitForSelector('#evidenceDesk[open] .sysFinding')
    await page.emulateMedia({ media: 'print' })
    const others = await page.evaluate(() =>
      [...document.body.children]
        .filter((e) => e.id !== 'evidenceDesk' && e.getClientRects().length)
        .map((e) => e.id || e.tagName)
    )
    assert.deepEqual(others, [], 'only the report prints')
    const pdf = (await page.pdf({ format: 'A4' })).toString('latin1')
    const sheets = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length
    assert.ok(sheets >= 1 && sheets <= 4, 'diagnostics print uses ' + sheets + ' pages')
    await page.emulateMedia({ media: 'screen' })
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())))
    assert.deepEqual(page.problems, [])
    const clock = () => page.evaluate(() => document.getElementById('time').value)
    const before = await clock()
    await page.click('.sysFinding')
    await closed(page, 'evidenceDesk')
    const after = await clock()
    assert.notEqual(after, before)
    assert.equal(after, '00:10.0')
    assert.deepEqual(page.problems, [])
  }
})

test('design review stays a preview, refuses a stale result and undoes exactly', async () => {
  const page = await visit('index.html#bench')
  const bench = () => page.evaluate(() => JSON.stringify(Lab.save()))
  const shown = () => page.waitForFunction(() => !document.getElementById('revOutput').hidden)
  const original = await bench()
  await press(page, 'openReview')
  await shown()
  assert.equal(await bench(), original, 'comparing does not edit the Bench')
  await page.emulateMedia({ media: 'print' })
  const pdf = (await page.pdf({ format: 'A4' })).toString('latin1')
  const sheets = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length
  assert.ok(sheets >= 1 && sheets <= 2, 'review print uses ' + sheets + ' pages')
  const controls = await page.evaluate(
    () =>
      [...document.querySelectorAll('#reviewWindow button')].filter(
        (b) => b.getClientRects().length
      ).length
  )
  assert.equal(controls, 0, 'buttons stay out of the printed review')
  await page.emulateMedia({ media: 'screen' })
  // An input changes after the comparison: the result must not be applied.
  await page.evaluate(() => {
    const damping = document.querySelectorAll('#loadSettings input')[3]
    damping.value = 2.5
    damping.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const edited = await bench()
  await press(page, 'revApply')
  assert.equal(await bench(), edited)
  assert.equal(await page.textContent('#revStatus'), 'Bench changed. Compare again.')
  await page.fill('#peakA', '9')
  assert.equal(await page.evaluate(() => document.getElementById('revOutput').hidden), true)
  await press(page, 'revApply')
  assert.equal(await bench(), edited)
  await press(page, 'evaluate')
  await shown()
  await press(page, 'revApply')
  await closed(page, 'reviewWindow')
  assert.equal(JSON.parse(await bench()).mass, 5)
  await press(page, 'openReview')
  assert.equal(await page.evaluate(() => document.getElementById('revUndo').disabled), false)
  await press(page, 'revUndo')
  assert.equal(await bench(), edited, 'undo restores the Bench as it was')
  assert.deepEqual(page.problems, [])
})

test('CAD linked mass stays right through mirror, copy, link, delete and undo', async () => {
  const page = await visit('index.html#cad')
  await page.waitForFunction(() => document.querySelectorAll('#nodes > div').length > 0)
  const state = () =>
    page.evaluate(() => {
      const d = Designer.save()
      return {
        mass: d.parts.map((p) => +p.mass.toFixed(6)),
        x: d.parts.map((p) => +p.pos[0].toFixed(6)),
        sx: d.parts.map((p) => p.scale[0]),
        datum: d.parts.map((p) => (p.datum ? d.parts.findIndex((q) => q.uid === p.datum) : -1)),
        shown: document.querySelectorAll('#geometry strong')[2].textContent,
        cg: document.querySelectorAll('#geometry strong')[3].textContent,
        bench: +Lab.save().mass.toFixed(6),
        message: document.getElementById('cadMessage').textContent,
      }
    })
  const library = (name) =>
    page.evaluate(
      (name) =>
        [...document.querySelectorAll('#library button')]
          .find((b) => b.textContent === name)
          .click(),
      name
    )
  const choose = (label, option) =>
    page.evaluate(
      ([label, option]) => {
        const select = [...document.querySelectorAll('#properties label')]
          .find((l) => l.firstChild.textContent === label)
          .querySelector('select')
        if (typeof option === 'string') select.value = option
        else select.selectedIndex = option
        select.dispatchEvent(new Event('change'))
      },
      [label, option]
    )
  const pick = (i) =>
    page.evaluate((i) => document.querySelectorAll('#nodes > div')[i].firstChild.click(), i)
  const same = async (expected, label) => {
    const s = await state()
    for (const [k, v] of Object.entries(expected)) assert.deepEqual(s[k], v, label + ' ' + k)
    assert.ok(Number.isFinite(s.bench) && s.bench >= 0, label + ' Bench mass is finite')
  }
  await press(page, 'blank')
  await library('Block')
  await choose('Mass model', 'Aluminum')
  await same({ mass: [10.8], shown: '10.80', cg: '0.00' }, 'closed aluminium solid')
  await press(page, 'linkLab')
  await page.waitForFunction(() => Lab.save().linkedMass)
  await press(page, 'modelTab')
  await page.waitForFunction(() => !document.getElementById('designer').hidden)
  await same({ bench: 10.8 }, 'link')
  const one = { mass: [10.8], sx: [-1], bench: 10.8, shown: '10.80' }
  await press(page, 'mirror')
  await same(one, 'mirror')
  await press(page, 'undoCAD')
  await same({ ...one, sx: [1] }, 'undo mirror')
  await press(page, 'redoCAD')
  await same(one, 'redo mirror')
  const two = { mass: [10.8, 10.8], sx: [-1, -1], x: [0, 1], bench: 21.6, shown: '21.60' }
  await press(page, 'duplicate')
  await same({ ...two, datum: [-1, -1] }, 'duplicate')
  await press(page, 'undoCAD')
  await same(one, 'undo duplicate')
  await press(page, 'redoCAD')
  await same(two, 'redo duplicate')
  await pick(1)
  await choose('Follow translation', 1)
  await same({ ...two, datum: [-1, 0] }, 'translation constraint')
  await press(page, 'undoCAD')
  await same({ ...two, datum: [-1, -1] }, 'undo constraint')
  await press(page, 'redoCAD')
  await same({ ...two, datum: [-1, 0] }, 'redo constraint')
  await pick(0)
  await choose('Follow translation', 1)
  await same({ ...two, datum: [-1, 0], message: 'Circular translation constraint' }, 'cycle')
  // A linked part mirrors across the same plane as a free one.
  await pick(1)
  await press(page, 'mirror')
  await same({ ...two, sx: [-1, 1], x: [0, -1], datum: [-1, 0] }, 'mirror linked part')
  await press(page, 'undoCAD')
  await same({ ...two, datum: [-1, 0] }, 'undo mirror of linked part')
  await pick(0)
  await press(page, 'deleteCAD')
  await same({ mass: [10.8], x: [1], datum: [-1], bench: 10.8, shown: '10.80' }, 'delete datum')
  await press(page, 'undoCAD')
  await same({ ...two, datum: [-1, 0] }, 'undo delete')
  await press(page, 'redoCAD')
  await same({ mass: [10.8], datum: [-1], bench: 10.8 }, 'redo delete')
  await press(page, 'deleteCAD')
  await same({ mass: [], bench: 0, shown: '0.00' }, 'delete last part')
  await press(page, 'undoCAD')
  await same({ mass: [10.8], bench: 10.8 }, 'undo last delete')
  assert.deepEqual(page.problems, [])
})

test('exported project JSON reimports to the same state', async () => {
  const page = await visit('index.html#cad')
  await page.waitForFunction(() => document.querySelectorAll('#nodes > div').length > 0)
  await page.fill('#projectName', 'Round trip')
  const saved = await project(page)
  await page.fill('#projectName', 'Something else')
  assert.equal(await importText(page, saved), null)
  assert.equal(await project(page), saved)
})

test('an invalid, truncated or inconsistent import reports and leaves the project intact', async () => {
  const page = await visit('index.html#cad')
  await page.waitForFunction(() => document.querySelectorAll('#nodes > div').length > 0)
  await page.fill('#projectName', 'Keep me')
  const saved = await project(page)
  const edit = (change) => {
    const copy = JSON.parse(saved)
    change(copy)
    return JSON.stringify(copy)
  }
  const bad = {
    truncated: saved.slice(0, saved.length >> 1),
    'not JSON': 'hello',
    empty: '',
    'wrong version': edit((o) => (o.version = 'X')),
    'no rows': edit((o) => (o.rows = [])),
    'dangling datum': edit((o) =>
      Object.assign(o.workspace.design.parts[1], { datum: 'gone', delta: [0, 0, 0] })
    ),
    'cyclic datum': edit((o) => {
      const [a, b] = o.workspace.design.parts
      Object.assign(a, { datum: b.uid, delta: [0, 0, 0] })
      Object.assign(b, { datum: a.uid, delta: [0, 0, 0] })
    }),
    'null mass': edit((o) => (o.workspace.design.parts[0].mass = null)),
    'bad bench': edit((o) => (o.workspace.lab.net = 5)),
    'bad reference run': edit((o) => (o.pin = { p: o.p, rows: [] })),
  }
  for (const [label, text] of Object.entries(bad)) {
    const message = await importText(page, text)
    assert.ok(message, label + ' shows a message')
    assert.equal(await project(page), saved, label + ' leaves the project intact')
  }
  assert.deepEqual(page.problems, [])
})

test('an import that fails part way puts the previous project back', async () => {
  const page = await visit('index.html')
  const result = await page.evaluate(async () => {
    const state = () =>
      JSON.stringify([rows.length, p.mass, $('projectName').value, $('firmware').value, Lab.save()])
    const before = state()
    const other = JSON.parse(saveProject())
    await globalThis.StudioModules?.prepare(other)
    other.p.mass = 1200
    other.rows = other.rows.slice(0, 5)
    other.workspace.name = 'Should not stay'
    other.workspace.monitor = 'warning = 0'
    const real = Lab.restore
    let calls = 0
    Lab.restore = (data) => {
      if (!calls++) throw Error('injected failure')
      return real(data)
    }
    let message = ''
    try {
      restoreRun(other)
    } catch (e) {
      message = e.message
    }
    Lab.restore = real
    return { message, same: state() === before, before, after: state() }
  })
  assert.equal(result.message, 'injected failure')
  assert.ok(result.same, 'project changed after a failed import: ' + result.after)
  assert.deepEqual(page.problems, [])
  await page.context().close()
})
test('a diode in the netlist is drawn with its own symbol and a readable label', async () => {
  const page = await visit('index.html#schematic')
  const labels = await page.evaluate(() => {
    $('net').value = 'V1 in 0 5\nD1 in out IS=1e-14 N=1\nR1 out 0 1k'
    $('net').dispatchEvent(new Event('input', { bubbles: true }))
    $('schematic').click()
    return [...document.querySelectorAll('#wiring svg text')].map((t) => t.textContent)
  })
  assert.ok(
    labels.some((t) => /^IS 1\.0e-14 A, N 1$/.test(t)),
    labels.join(' | ')
  )
  assert.ok(!labels.some((t) => /undefined|NaN/.test(t)), labels.join(' | '))
  assert.deepEqual(page.problems, [])
  await page.context().close()
})
test('the ECAD menu checks ratings and downloads a KiCad netlist and a parts list', async () => {
  const page = await visit('index.html#bench')
  await page.evaluate(() => {
    $('net').value = 'V1 in 0 SIN 10 50\nC1 out 0 100u\nR1 out 0 1k // pkg=0603'
    $('net').dispatchEvent(new Event('input', { bubbles: true }))
  })
  // The diode comes from the library picker, with its model values and part name.
  await page.click('#partsBar button:has-text("+ D")')
  await page.click('text=1N4148')
  assert.match(
    await page.inputValue('#net'),
    /D1 in out IS=2\.52e-9 N=1\.752 RS=0\.568 \/\/ part=1N4148/
  )
  const choose = async (label) => {
    await page.click('#ecad')
    await page.getByRole('menuitem', { name: label }).click()
  }
  await choose('Check part ratings')
  assert.match(await page.textContent('#solver'), /Ratings not checked: run the circuit first/)
  await page.locator('#loadSettings input').nth(0).fill('0.1')
  await page.locator('#loadSettings input').nth(1).fill('2000')
  await page.click('#solve')
  await choose('Check part ratings')
  assert.match(await page.textContent('#solver'), /R1: .*Package 0603 is too small/)
  await choose('Tolerance corners')
  assert.match(
    await page.textContent('#solver'),
    /C1 ±20%, R1 ±1% · all corners, 5 runs\. Final .* nominal, .* to .* V/
  )
  const save = async (label) => {
    const [file] = await Promise.all([page.waitForEvent('download'), choose(label)])
    return [file.suggestedFilename(), fs.readFileSync(await file.path(), 'utf8')]
  }
  const [netName, net] = await save('KiCad netlist')
  assert.equal(netName, 'bench.net')
  assert.match(net, /\(comp \(ref "D1"\)\n\s+\(value "1N4148"\)/)
  assert.match(net, /\(name "in"\)\n\s+\(node \(ref "V1"\) \(pin "1"\)/)
  const [bomName, bom] = await save('Bill of materials')
  assert.equal(bomName, 'bench-bom.csv')
  assert.equal(bom.trim().split('\n').length, 5)
  const [cirName, cir] = await save('SPICE deck')
  assert.equal(cirName, 'bench.cir')
  assert.match(cir, /D1 in out/)
  assert.deepEqual(page.problems, [])
  await page.context().close()
})
test('a stale or failed hardware draft cannot be exported by any handler', async () => {
  const page = await visit('index.html#pcb')
  await page.waitForFunction(() => /Basic checks passed/.test($('pcState').textContent))
  const [zip] = await Promise.all([page.waitForEvent('download'), page.click('#pcProject')])
  assert.equal(zip.suggestedFilename(), 'FlightTrace-KiCad.zip')
  const ids = ['pcProject', 'pcKi', 'pcPack', 'pcBom', 'pcIno', 'pcSave', 'pcCad', 'pcSend']
  const escapes = async () => {
    const got = [],
      note = (d) => got.push(d.suggestedFilename())
    page.on('download', note)
    // Call the handlers directly, as a script or a stray shortcut could, not through the buttons.
    await page.evaluate((ids) => ids.forEach((i) => $(i).onclick()), ids)
    await page.waitForTimeout(600)
    page.off('download', note)
    return got
  }
  const disabled = () => page.evaluate((ids) => ids.filter((i) => $(i).disabled), ids)
  await page.fill('#pcNet', 'V1 in 0 5\nR1 in out 2k\nC1 out 0 1u\nR2 out 0 10k')
  assert.deepEqual(await disabled(), ids)
  assert.deepEqual(await escapes(), [])
  assert.match(await page.textContent('#pcState'), /Rebuild before exporting/)
  await page.fill('#pcNet', 'V1 in 0 5\nR1 in out 1k\nR2 out out 1k')
  await page.click('#pcRun')
  assert.match(await page.textContent('#pcState'), /Use two distinct nodes/)
  assert.deepEqual(await escapes(), [])
  // A dead short across the input is rebuilt, reported, and its artwork stays locked.
  await page.fill('#pcNet', 'V1 in 0 5\nR1 in 0 1')
  await page.click('#pcRun')
  assert.match(await page.textContent('#pcState'), /above the 3 A header rating/)
  assert.deepEqual(
    (await escapes()).sort(),
    ['board.json', 'drive.ino'],
    'only the project file and the sketch may leave'
  )
  await page.fill('#pcNet', 'V1 in 0 5\nR1 in out 1k\nC1 out 0 1u\nR2 out 0 10k')
  await page.click('#pcRun')
  assert.deepEqual(await disabled(), [])
  assert.deepEqual(page.problems, [])
  await page.context().close()
})
test('a project from an older schema opens with defaults for the missing parts', async () => {
  const page = await visit('index.html')
  const current = JSON.parse(await project(page))
  const bare = { version: current.version, p: current.p, rows: current.rows }
  assert.equal(await importText(page, JSON.stringify(bare)), null)
  assert.equal(await page.inputValue('#projectName'), 'Imported flight')
  const old = structuredClone(current)
  old.workspace.name = 'Older file'
  old.workspace.scripts.length = 3
  for (const key of ['lab', 'design', 'review']) delete old.workspace[key]
  delete old.pin
  assert.equal(await importText(page, JSON.stringify(old)), null)
  const next = JSON.parse(await project(page))
  assert.equal(next.workspace.name, 'Older file')
  assert.equal(next.workspace.scripts.length, 4)
  assert.deepEqual(next.rows, current.rows)
  assert.equal(next.workspace.lab.net, await page.evaluate(() => Circuit.presets.stage.net))
  assert.deepEqual(page.problems, [])
})

test('storage that throws or is unavailable is reported and does not break the page', async () => {
  const quota = await visit('index.html', {
    init: () => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError')
      }
    },
  })
  assert.match(await quota.textContent('#saved'), /^Unsaved/)
  const denied = await visit('index.html', {
    init: () =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('denied', 'SecurityError')
        },
      }),
  })
  assert.match(await denied.textContent('#saved'), /^Unsaved/)
  await press(denied, 'units')
  assert.deepEqual([...quota.problems, ...denied.problems], [])
  const page = await visit('index.html', {
    init: () => Object.defineProperty(window, 'indexedDB', { value: undefined }),
  })
  await press(page, 'versions')
  await page.waitForFunction(() => document.getElementById('projectMessage').textContent)
  assert.match(await page.textContent('#projectMessage'), /Snapshots .*Export/)
  assert.deepEqual(page.problems, [])
})

test('a second tab does not stop the first from saving, and a real conflict is flagged', async () => {
  const context = await browser.newContext({ viewport: desktop })
  const first = await visit('index.html', { context })
  await first.waitForFunction((k) => localStorage.getItem(k), autosave)
  const second = await visit('index.html', { context })
  const stored = () =>
    first.evaluate((k) => JSON.parse(localStorage.getItem(k)).workspace.name, autosave)
  const rename = async (page, name) => {
    await page.fill('#projectName', name)
    await page.evaluate(() => dispatchEvent(new Event('pagehide')))
  }
  await rename(first, 'First tab')
  assert.equal(await first.textContent('#saved'), 'Saved locally')
  assert.equal(await stored(), 'First tab')
  await rename(second, 'Second tab')
  assert.match(await second.textContent('#saved'), /^Unsaved/)
  assert.equal(await stored(), 'First tab', 'the stale tab does not overwrite newer work')
  await rename(first, 'First tab again')
  assert.equal(await stored(), 'First tab again')
})

test('snapshots save, survive a reload and restore the saved state', async () => {
  const page = await visit('index.html#cad')
  await page.waitForFunction(() => document.querySelectorAll('#nodes > div').length > 0)
  await page.fill('#projectName', 'Snapshot A')
  const saved = await project(page)
  await press(page, 'versions')
  await page.fill('#revisionName', 'first')
  await press(page, 'saveRevision')
  await page.waitForFunction(() => document.querySelector('#revisions .sysbar strong'))
  await press(page, 'closeHub')
  await page.fill('#projectName', 'Later work')
  await page.evaluate(() => dispatchEvent(new Event('pagehide')))
  await page.reload()
  await page.waitForFunction(() => /Saved/.test(document.getElementById('saved').textContent))
  assert.equal(await page.inputValue('#projectName'), 'Later work')
  await press(page, 'versions')
  await page.waitForFunction(() => document.querySelector('#revisions .sysbar strong'))
  const restore = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('#revisions .sysbar')]
        .find((r) => r.querySelector('strong').textContent === 'first')
        .querySelectorAll('button')[1]
        .click()
    )
  // A failure part way through must be reported and keep the dialog and history usable.
  await page.evaluate(() => {
    window.restoreWorking = restoreProject
    window.restoreProject = () => {
      throw Error('Injected restore fault')
    }
  })
  await restore()
  await page.waitForFunction(() => document.getElementById('projectMessage').textContent)
  assert.equal(await page.textContent('#projectMessage'), 'Injected restore fault')
  assert.equal(await page.evaluate(() => document.getElementById('projectHub').open), true)
  await page.evaluate(() => (window.restoreProject = window.restoreWorking))
  await page.waitForFunction(() =>
    [...document.querySelectorAll('#revisions strong')].some((s) =>
      s.textContent.startsWith('Before restore')
    )
  )
  await restore()
  await closed(page, 'projectHub')
  assert.equal(await project(page), saved)
  assert.deepEqual(page.problems, [])
})
test('multiple board revisions, unfinished drafts and mounted geometry follow the project', async () => {
  const page = await visit('index.html#cad')
  await page.waitForSelector('#nodes button')
  const before = JSON.parse(await project(page)).workspace.design.parts
  await page.click('#pcOpen')
  await page.fill('#boardName', 'Panel lights')
  await page.selectOption('#boardPolicy', 'manual')
  await page.fill('#boardWatts', '6')
  await page.click('#boardReturn')
  await page.waitForSelector('#editBoard')
  let state = JSON.parse(await project(page)).workspace
  assert.deepEqual(state.design.parts.slice(0, -1), before)
  assert.equal(state.design.parts.at(-1).boardId, 1)
  await page.fill('#pospos0', '0.21')
  await page.locator('#pospos0').press('Tab')
  await page.click('#editBoard')
  await page.click('#boardReturn')
  await page.waitForSelector('#editBoard')
  state = JSON.parse(await project(page)).workspace
  assert.equal(state.design.parts.length, before.length + 1)
  assert.equal(state.design.parts.at(-1).pos[0], 0.21)
  await page.click('#editBoard')
  await page.click('#newBoard')
  await page.fill('#boardName', 'Sensor filter')
  await page.fill('#pcNet', 'V1 in 0 5\nR1 in 0 1k')
  await page.click('#boardElectrical')
  await page.fill('#harness', '120')
  assert.equal(await page.evaluate(() => power.data[0].boards_w), 6)
  assert.ok(await page.evaluate(() => power.data[0].harness_loss_w > 0))
  const saved = await project(page)
  await page.reload()
  await page.waitForSelector('#boardRows button')
  await page.locator('#boardRows button').last().click()
  assert.equal(await page.inputValue('#boardName'), 'Sensor filter')
  assert.equal(await page.inputValue('#pcNet'), 'V1 in 0 5\nR1 in 0 1k')
  assert.ok(await page.isDisabled('#pcKi'))
  await page.selectOption('#boardPolicy', 'pulse')
  await page.click('#boardElectrical')
  assert.ok(await page.isDisabled('#powerCSV'))
  await page.click('#toBoard')
  await page.click('#pcRun')
  await page.click('#boardElectrical')
  assert.ok(Math.abs((await page.evaluate(() => power.data[0].boards_w)) - 6.0125) < 1e-7)
  assert.equal(await importText(page, saved), null)
  assert.equal(await project(page), saved)
  const bad = JSON.parse(saved)
  bad.workspace.boards.items[1].built.net = 'nonsense'
  assert.ok(await importText(page, JSON.stringify(bad)))
  assert.equal(await project(page), saved)
  assert.deepEqual(page.problems, [])
})
test('multilayer pin entry protects components and keyboard shortcuts', async () => {
  const page = await visit('index.html?desk=layout#electrical')
  await page.fill('#mlFilter', 'stm32')
  assert.equal(await page.locator('#mlParts button:visible').count(), 1)
  await page.click('#mlParts button:visible')
  await page.click('#mlProps summary')
  const field = page.locator('#mlProps textarea')
  await field.fill('12 GND')
  await field.press('Home')
  await field.press('Delete')
  assert.equal(await field.inputValue(), '2 GND')
  await field.press('r')
  assert.equal(await page.locator('#mlParts button').count(), 34)
  assert.ok(!JSON.parse(await project(page)).workspace.multilayer)
  await page.click('#mlPinsTab')
  assert.match(await page.innerText('#mlResults'), /PC13/)
  await page.click('#mlPinsTab')
  assert.ok(await page.isHidden('#mlResults'))
  assert.deepEqual(page.problems, [])
})

test('multilayer phone actions stay reachable and panels return to board', async () => {
  const page = await visit('index.html?desk=layout#electrical', { viewport: phone })
  for(const id of ['mlCad','mlExport','mlClose']){
    assert.ok(await page.locator('#'+id).evaluate(el=>{
      const r=el.getBoundingClientRect()
      return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===el
    }))
  }
  await page.click('[data-panel="File"]')
  await page.click('#mlNew')
  await page.click('[data-panel="Parts"]')
  await page.click('#mlPlace')
  await page.click('#mlCanvas')
  await page.click('[data-panel="Inspector"]')
  assert.equal(await page.locator('#mlProps input[list]').count(),64)
  await page.click('[data-panel="Board"]')
  assert.ok(await page.locator('#mlDesk').evaluate(el=>el.scrollHeight<=el.clientHeight+1))
  assert.deepEqual(page.problems, [])
})

test('multilayer placement, routing, CAD and reload', async () => {
  const page = await visit('index.html?desk=layout#electrical')
  assert.equal(await page.locator('#mlParts button').count(), 34)
  assert.ok(!JSON.parse(await project(page)).workspace.multilayer)
  await page.click('#mlNew')
  await page.selectOption('#mlLayers','6')
  await page.selectOption('#mlLayer','In2.Cu')
  await page.click('#mlFill')
  await page.selectOption('#mlLayer','F.Cu')
  await page.click('#mlPlace')
  await page.click('#mlCanvas')
  assert.equal(await page.locator('#mlProps input[list]').count(),64)
  await page.click('#mlProps summary')
  await page.fill('#mlProps textarea','12 GND\n13 3V3')
  await page.click('#mlProps details button')
  assert.equal(await page.evaluate(()=>LayoutDesk.save().parts[0].nets[12]),'GND')
  await page.click('#mlRotate')
  await page.click('[data-mode="route"]')
  await page.click('#mlCanvas',{position:{x:340,y:180}})
  await page.mouse.move(...await page.locator('#mlCanvas').evaluate(c=>[c.getBoundingClientRect().left+340,c.getBoundingClientRect().top+220]))
  await page.keyboard.press('v')
  const raw=JSON.parse(await project(page)).workspace.multilayer
  assert.equal(raw.parts[0].r,1)
  assert.equal(raw.routes.length,1)
  assert.equal(raw.vias.length,1)
  assert.equal(raw.zones[0].layer,'In2.Cu')
  await page.click('#mlUndo')
  assert.equal(JSON.parse(await project(page)).workspace.multilayer.routes.length,0)
  await page.click('#mlRedo')
  await page.click('#mlCad')
  await page.waitForSelector('#designer')
  assert.equal(await page.evaluate(()=>Designer.save().parts.filter(d=>d.layoutLink).length),1)
  await page.evaluate(()=>window.flushWorkspace())
  await page.reload()
  await page.waitForFunction(()=>LayoutDesk.save()?.layers===6,{},{timeout:5000})
  assert.deepEqual(JSON.parse(await project(page)).workspace.multilayer,raw)
  assert.deepEqual(page.problems,[])
  await page.context().close()
})

test('board review persists assembly annotations and blocks the review archive on violations',async()=>{
  const page=await visit('index.html?desk=schematic#electrical')
  await page.click('#seReview')
  await page.fill('#ar_copper','0.36')
  assert.ok(await page.isDisabled('#arPack'))
  await page.fill('#ar_copper','0.35')
  await page.fill('[aria-label="R1 MPN"]','TEST123')
  await page.check('[aria-label="Fitted R1"]')
  await page.evaluate(()=>window.flushWorkspace())
  await page.reload()
  await page.click('#seReview')
  assert.equal(await page.inputValue('#ar_copper'),'0.35')
  assert.equal(await page.inputValue('[aria-label="R1 MPN"]'),'TEST123')
  assert.ok(await page.isChecked('[aria-label="Fitted R1"]'))
  await page.click('#arClose')
  await page.click('#sePCB')
  await page.click('#pcCheckBoard')
  assert.ok(await page.isEnabled('#arPack'))
  assert.deepEqual(page.problems,[])
})
test('schematic wires a blank board, isolates incomplete edits and restores linked CAD', async () => {
  const page = await visit('index.html#electrical')
  await page.click('#sheetOpen')
  await page.click('#seNew')
  for (const [kind,x] of [['V',210],['R',480]]) {
    await page.click('[data-create="'+kind+'"]')
    await page.click('#seGraphic',{position:{x,y:225}})
  }
  for(const pin of ['a','b'])for(const ref of ['V1','R1'])
    await page.click('[data-ref="'+ref+'"] [data-pin="'+pin+'"]')
  assert.match(await page.innerText('#seStatus'),/CAD mounted/)
  const state=()=>page.evaluate(()=>ProjectBoards.save().items.at(-1))
  const net=(await state()).built.net
  assert.match(net,/R1 N1 0 1k/)
  await page.fill('#se_b','')
  await page.press('#se_b','Tab')
  assert.ok(await page.isDisabled('#sePCB'))
  assert.equal((await state()).built.net,net)
  await page.click('#seUndo')
  await page.fill('#se_value','470')
  await page.press('#se_value','Tab')
  await page.evaluate(()=>window.flushWorkspace())
  await page.reload()
  await page.click('#sheetOpen')
  assert.match(await page.innerText('#seList'),/R1\s+470/)
  assert.equal(await page.evaluate(()=>Designer.save().parts.filter(x=>x.boardId===2).length),1)
  await page.click('#seExample')
  await page.click('#seHeat')
  assert.match(await page.innerText('#seResults'),/Board total/)
  await page.click('#sePCB')
  assert.match(await page.inputValue('#pcNet'),/V2 V12 0 12/)
  await page.click('#sheetPCB')
  assert.equal(await page.locator('#sePages button').count(),2)
  assert.deepEqual(page.problems,[])
})
test('electrical probes and cable study follow the recorded operating point', async () => {
  const page = await visit('index.html#electrical')
  await page.click('#dcMin')
  await page.click('#dcNext')
  assert.equal(await page.innerText('#dcTime'), '13.20 s')
  await page.click('#dc_bus_v')
  assert.equal(await page.inputValue('#busSignal'), 'bus_v')
  assert.equal(await page.textContent('#dc_bus_v'), await page.evaluate(() =>
    power.data[Number(document.getElementById('dcIndex').value)].bus_v.toFixed(3) + ' V'))
  await page.click('#dcCompare')
  await page.fill('#dcGauge','31')
  assert.ok(await page.isDisabled('#dcApply'))
  await page.fill('#dcGauge','20')
  assert.match(await page.innerText('#dcComparison'), /143\.233/)
  assert.equal(await page.inputValue('#harness'), '0')
  await page.click('#dcApply')
  assert.equal(await page.inputValue('#harness'), '143.23307')
  assert.equal(await page.evaluate(() => power.data.filter(r=>r.values.warning).length),231)
  await page.click('#dcLedger')
  assert.match(await page.innerText('#dcReport'), /0\.25000/)
  await page.click('#dcFirmware')
  await page.fill('#firmware','x = 1')
  await page.click('#build')
  assert.ok(await page.isDisabled('#powerCSV'))
  assert.equal(await page.innerText('#dcPoint'),'')
  await page.click('#defaultMonitor')
  assert.ok(await page.isEnabled('#powerCSV'))
  assert.deepEqual(page.problems, [])
})
test('browser navigation closes the PCB overlay and restores a draft', async () => {
  const page = await visit('index.html#electrical')
  await page.click('#toBoard')
  await page.fill('#pcNet', 'draft text')
  await page.goBack()
  await closed(page, 'pcb')
  assert.ok(await page.isVisible('#powerDesk'))
  await page.goForward()
  await page.waitForSelector('#pcb[open]')
  assert.equal(await page.inputValue('#pcNet'), 'draft text')
  await page.click('#pcClose')
  await page.waitForURL('**#electrical')
  assert.deepEqual(page.problems, [])
})
test('mounted mass reaches Flight only after applying the CAD revision', async () => {
  const page = await visit('index.html#pcb')
  await page.click('#boardReturn')
  const field = page.locator('#properties label').filter({ hasText: 'Mass · kg' }).locator('input')
  await field.fill('0.125')
  await field.press('Tab')
  const n = await page.evaluate(() => rows.length)
  await page.click('#flyTab')
  assert.equal(await page.evaluate(() => rows.length), n)
  await page.waitForSelector('#useDraft')
  await page.evaluate(() => {
    window.confirm = () => true
  })
  await page.click('#useDraft')
  assert.ok(Math.abs((await page.evaluate(() => p.mass)) - 930.125) < 1e-6)
  assert.equal(await page.evaluate(() => p.assembly.filter((a) => a.boardId).length), 1)
  assert.equal(await page.innerText('#flightRevision'), 'Flight uses current CAD')
  assert.deepEqual(page.problems, [])
})
test('CAD test flight records the edited wing and preserves the previous trajectory', async () => {
  const page = await visit('index.html#cad')
  await page.locator('#nodes button').filter({ hasText: 'Wing' }).first().click()
  const span = page.locator('#properties label').filter({ hasText: 'Span · m' }).locator('input')
  await span.fill('13')
  const before = JSON.parse(await project(page))
  await page.click('#send')
  await page.waitForURL('**#flight')
  await page.waitForFunction(() => running && rows.length >= 3)
  await page.click('#play')
  const saved = JSON.parse(await project(page))
  assert.equal(saved.p.geometry.span, 13)
  assert.ok(Math.abs(saved.p.geometry.area - 19.0632) < 1e-6)
  assert.deepEqual(saved.p.assembly, saved.workspace.design.parts)
  assert.ok(saved.rows.at(-1).t > 0)
  assert.deepEqual(saved.pin.rows, before.rows)
  assert.equal(await page.innerText('#flightRevision'), 'Flight uses current CAD')
  await page.click('#modelTab')
  await page.click('#send') // The default dialog handler cancels replacing a second recording.
  assert.match(page.alerts.at(-1), /Start a new run/)
  assert.deepEqual(JSON.parse(await project(page)).rows, saved.rows)
  assert.deepEqual(page.problems, [])
})
test('CAD flight reports an unfinished sketch and missing wing without replacing the run', async () => {
  const page = await visit('index.html#cad')
  await page.waitForSelector('#nodes button')
  const before = JSON.parse(await project(page))
  await page.click('#blank')
  await page.click('#sketch')
  await page.click('#send')
  assert.match(await page.innerText('#cadFlightReason'), /open sketch/)
  await page.click('#cadFlightIssue button')
  await page.click('#cancelDraw')
  await page.click('#send')
  assert.match(await page.innerText('#cadFlightReason'), /wing/i)
  const after = JSON.parse(await project(page))
  assert.deepEqual(after.p, before.p)
  assert.deepEqual(after.rows, before.rows)
  assert.equal(after.pin, before.pin)
  assert.deepEqual(page.problems, [])
})
test('editing CAD while terrain loads cancels the stale test flight', async () => {
  const page = await visit('index.html#cad')
  await page.waitForSelector('#nodes button')
  const before = JSON.parse(await project(page))
  await page.evaluate(() => {
    Scenery.detailed = () => false
    Scenery.detail = () => new Promise((resolve) => (window.finishTerrain = resolve))
  })
  await page.click('#send')
  assert.ok(await page.isDisabled('#send'))
  await page.click('#blank')
  await page.evaluate(() => window.finishTerrain())
  await page.waitForSelector('#send:enabled')
  assert.match(await page.innerText('#cadMessage'), /cancelled/)
  const after = JSON.parse(await project(page))
  assert.equal(after.workspace.design.parts.length, 0)
  assert.deepEqual(after.rows, before.rows)
  assert.equal(after.pin, before.pin)
  assert.deepEqual(page.problems, [])
})
test('mobile CAD flight starts recording and exposes pause', async () => {
  const page = await visit('index.html#cad', { viewport: phone })
  await page.waitForSelector('#nodes button')
  const button = await page.locator('#send').boundingBox()
  assert.ok(button && button.x >= 0 && button.x + button.width <= phone.width)
  await page.click('#send')
  await page.waitForURL('**#flight')
  await page.waitForFunction(() => running && rows.length >= 2)
  assert.match(await page.innerText('#play'), /Pause/)
  await page.click('#play')
  assert.equal(await page.evaluate(() => running), false)
  assert.deepEqual(page.problems, [])
})
test('revolve from canvas supports undo, draft restore, axis checks and rebuild', async () => {
  const page = await visit('index.html#cad')
  await page.click('#blank')
  await page.click('#revolve')
  await page.click('[data-mode="Box"]')
  const r = await page.locator('#scene').boundingBox()
  for (const d of [-60, 60]) await page.mouse.click(r.x + r.width / 2 + d, r.y + r.height / 2 + d)
  await page.click('#skBack')
  assert.equal(await page.innerText('#skState'), '0 points')
  await page.click('#skForward')
  await page.fill('#skLine', '0')
  await page.click('#extrude')
  assert.match(await page.innerText('#skHelp'), /crosses/)
  await page.fill('#skLine', '')
  await page.fill('#skAngle', '240')
  await page.waitForSelector('#skPreview')
  await page.evaluate(() => flushWorkspace())
  await page.reload()
  await page.waitForSelector('#skPreview')
  assert.equal(await page.inputValue('#skAngle'), '240')
  await page.click('#extrude')
  const one = JSON.parse(await project(page)).workspace.design.parts[0]
  assert.equal(one.profile.feature, 'revolve')
  await page.getByText('Edit sketch / depth', {exact:true}).click()
  await page.selectOption('#skAxis', '0')
  await page.fill('#skAngle', '-360')
  await page.click('#extrude')
  const parts = JSON.parse(await project(page)).workspace.design.parts
  assert.equal(parts.length, 1)
  assert.equal(parts[0].uid, one.uid)
  assert.equal(parts[0].profile.angle, -360)
  assert.equal(parts[0].profile.axis, 0)
  assert.deepEqual(page.problems, [])
})
test('sketch draft survives reload, extrudes a hole and updates the same component', async () => {
  const page = await visit('index.html#cad')
  await page.waitForSelector('#nodes button')
  await page.click('#blank')
  await page.click('#sketch')
  await page.click('#skRect')
  await page.click('#addCut')
  await page.fill('#skWidth', '20')
  await page.click('#skCircle')
  for (const [button, name] of [
    ['#skFree', 'FlightTrace.FCMacro'],
    ['#skEdge', 'outline.kicad_pcb'],
  ]) {
    const [d] = await Promise.all([page.waitForEvent('download'), page.click(button)])
    assert.equal(d.suggestedFilename(), name)
  }
  await page.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem('swort.flighttrace.autosave.1')).workspace.design?.drawing
        ?.loops?.length === 2
  )
  await page.reload()
  await page.waitForSelector('#extrude')
  await page.click('#extrude')
  await page.waitForSelector('#nodes button')
  const one = JSON.parse(await project(page)).workspace.design.parts[0]
  assert.equal(one.profile.loops[1].length, 64)
  await page.getByText('Edit sketch / depth', { exact: true }).click()
  await page.fill('#ftDepth', '40')
  await page.click('#extrude')
  const next = JSON.parse(await project(page)).workspace.design.parts
  assert.equal(next.length, 1)
  assert.equal(next[0].uid, one.uid)
  assert.equal(next[0].profile.depth, 40)
  // Deleting the part under an open sketch must not rebuild onto its neighbour.
  await page.click('#duplicate')
  await page.getByText('Edit sketch / depth', { exact: true }).click()
  await page.fill('#ftDepth', '55')
  await page.click('#extrude')
  await page.locator('#nodes button').first().click()
  await page.getByText('Edit sketch / depth', { exact: true }).click()
  // The button is covered by the sketch tools. The context menu reaches the same handler.
  await page.evaluate(() => document.getElementById('deleteCAD').click())
  await page.click('#extrude')
  const kept = JSON.parse(await project(page)).workspace.design.parts
  assert.equal(kept.length, 1)
  assert.equal(kept[0].profile.depth, 55)
  await page.keyboard.press('Escape')
  await page.locator('#nodes button').first().click()
  await page.click('#sketch')
  await page.fill('#skOffset', '10')
  await page.click('#skSlice')
  assert.match(await page.innerText('#skHelp'), /Extracted 2 loops/)
  await page.keyboard.press('Backspace')
  assert.equal(JSON.parse(await project(page)).workspace.design.parts.length, 1)
  await page.click('#cancelDraw')
  await page.click('#studiesOpen')
  await page.selectOption('#sKind', 'external')
  assert.match(await page.innerText('#sResults'), /triangles/)
  const file = page.waitForEvent('download')
  await page.click('#sFoam')
  assert.equal((await file).suggestedFilename(), 'part-openfoam.zip')
  const log = [
    'Time = 12',
    ...['p', 'Ux', 'Uy', 'Uz'].map(
      (k) => 'Solving for ' + k + ', Initial residual = 1e-5, Final residual = 0'
    ),
  ].join('\n')
  await page.setInputFiles('#foamLog', {
    name: 'case.log',
    mimeType: 'text/plain',
    buffer: Buffer.from(log),
  })
  await page.waitForFunction(() => $('residuals').textContent.includes('1 samples'))
  // A turbulence intensity switches the package to k-omega SST, and force.dat reads as drag.
  await page.fill('#sFields [name=intensity]', '2')
  await page.waitForFunction(() => $('sResults').textContent.includes('k-omega SST'))
  await page.setInputFiles('#foamLog', {
    name: 'force.dat',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      '# Force\n# Time total_x total_y total_z pressure_x pressure_y pressure_z viscous_x viscous_y viscous_z\n' +
        '100 0.5 0 0 0.45 0 0 0.05 0 0\n200 0.49 0 0 0.44 0 0 0.05 0 0\n'
    ),
  })
  await page.waitForFunction(() => /Drag 0\.4900 N[^]*Drag area/.test($('residuals').textContent))
  assert.match(await page.innerText('#residuals'), /Changed 2\.0% since the previous saved time/)
  assert.deepEqual(page.problems, [])
})
test('fillet rebuild survives reload and mounted board follows valid edits only', async () => {
  const page = await visit('index.html#cad')
  await page.click('#blank')
  await page.click('#sketch')
  await page.click('#skRect')
  await page.selectOption('#skEdgeMode', 'fillet')
  await page.fill('#skRadius', '5')
  await page.click('#extrude')
  await page.waitForSelector('#nodes button')
  const get = async () => JSON.parse(await project(page)).workspace.design.parts
  const part = (await get())[0]
  assert.equal(part.profile.edge, 'fillet')
  assert.ok(part.shape.points.length > 100)
  await page.click('#pcOpen')
  await page.click('#boardReturn')
  await page.waitForSelector('#editBoard')
  await page.fill('#pospos0', '0.13')
  await page.locator('#pospos0').press('Tab')
  const initial = (await get()).at(-1)
  await page.click('#editBoard')
  await page.click('#liveTab')
  await page.locator('#livePlot .partHit').nth(1).click()
  assert.match(await page.textContent('#pcInspect'), /R1/)
  await page.fill('#pcValue', '2k')
  await page.click('#pcChange')
  assert.match(await page.inputValue('#pcNet'), /2k/)
  const rect = await page.locator('#livePlot .partHit').nth(1).boundingBox()
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + rect.width * 0.12, y, { steps: 5 })
  await page.mouse.up()
  const dragged = (await get()).at(-1)
  assert.notEqual(dragged.boardStamp, initial.boardStamp)
  assert.match(await page.textContent('#pcState'), /CAD synced/)
  await page.click('#liveSheet')
  assert.equal(await page.locator('#livePlot .partHit').count(), 4)
  await page.click('#pcTabs button:nth-child(2)')
  await page.click('#pcRotate')
  const changed = (await get()).at(-1)
  assert.notEqual(initial.boardStamp, changed.boardStamp)
  assert.equal(initial.uid, changed.uid)
  assert.equal(changed.pos[0], 0.13)
  await page.fill('#pcNet', 'V1 in 0 5\nR1 in 0 1')
  await page.click('#pcRun')
  assert.deepEqual((await get()).at(-1), changed)
  await page.waitForFunction(() =>
    JSON.parse(
      localStorage.getItem('swort.flighttrace.autosave.1')
    )?.workspace.boards?.items[0].built?.net.endsWith('in 0 1')
  )
  await page.reload()
  await page.waitForFunction(() =>
    /Saved|Unsaved/.test(document.getElementById('saved').textContent)
  )
  assert.deepEqual(page.alerts, [])
  assert.deepEqual((await get())[0].shape, part.shape)
  assert.deepEqual((await get()).at(-1), changed)
  assert.deepEqual(page.problems, [])
})
test('drawing opens by default, selects a component, measures projections and opens matching CAD properties', async () => {
  const page = await visit('index.html')
  await page.waitForSelector('#drDrawing')
  assert.ok(await page.isHidden('#sim'))
  assert.equal(await page.locator('#drRows tr').count(), 6)
  await page.click('#drNodes [data-index="2"]')
  assert.match(await page.innerText('#drProperties'), /Wing/)
  await page.click('#drMeasure')
  await page.click('#drDrawing', { position: { x: 90, y: 90 } })
  await page.click('#drDrawing', { position: { x: 175, y: 120 } })
  assert.match(await page.innerText('#drReading'), /Projected.+mm/)
  await page.click('#drIssues')
  assert.match(await page.innerText('#drRows'), /Recorded run/)
  await page.click('#drEdit')
  await page.waitForFunction(() => Designer.save().selected === 2)
  await page.click('#drawingTab')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#drCsv')])
  assert.equal(download.suggestedFilename(), 'assembly-parts.csv')
  assert.deepEqual(page.problems, [])
})
test('release53 field worker and inner pair commit',async()=>{
 const page=await visit('index.html#layout')
 await page.click('#mlPlanner')
 await page.click('#mlCoupon')
 await page.click('#mlSolve')
 await page.click('#mlFieldFit')
 await page.waitForSelector('#mlField:visible')
 assert.equal(await page.inputValue('#mlTraceW'),'0.2065')
 await page.selectOption('#mlRouteLayer','In1.Cu')
 await page.click('#mlFieldRun')
 await page.waitForFunction(()=>document.querySelector('#mlFieldStatus').textContent.includes('4.200'))
 await page.click('#mlPreview')
 await page.click('#mlAccept')
 assert.equal(await page.evaluate(()=>LayoutDesk.save().vias.length),4)
 assert.deepEqual(page.problems,[])
})
test('release53 mobile vehicle playback finishes on the last sample',async()=>{
 const page=await visit('index.html#world',{viewport:phone})
 await page.waitForFunction(()=>document.getElementById('worldRead').textContent.includes('TAS'))
 await page.selectOption('#vehicle','9')
 await page.selectOption('#wRate','100')
 await page.click('#worldPause')
 await page.waitForFunction(()=>document.getElementById('runTime').textContent==='43.0 s')
 assert.equal(await page.innerText('#runCount'),'216 samples')
 assert.equal(await page.innerText('#runPhase'),'Complete')
 await page.click('#runStages button:has-text("Apogee")')
 await page.waitForFunction(()=>document.querySelector('#airRead').textContent.includes('10.0 s'))
 assert.equal(await page.innerText('#runPhase'),'Apogee')
 await page.click('#runLive')
 await page.waitForFunction(()=>document.querySelector('#airRead').textContent.includes('43.0 s'))
 await page.click('#wScope')
 await page.waitForFunction(()=>document.querySelector('#scopeStats').textContent.includes('128 samples'))
 await page.selectOption('#scopeView','Spectrum')
 await page.waitForFunction(()=>document.querySelector('#scopePosition').textContent.includes('Hz'))
 await page.selectOption('#scopeView','Time')
 await page.fill('#scopeScrub','50')
 await page.click('#scopeGo')
 assert.equal(await page.innerText('#runTime'),'10.0 s')
 assert.deepEqual(page.problems,[])
})
test('computer simulation runs commands, holds data while detached and exports',async()=>{
 const page=await visit('index.html#console')
 await page.waitForSelector('#controlRoom[open]')
 const enter=async text=>{await page.fill('#fcInput',text);await page.press('#fcInput','Enter')}
 await enter('set altitude 3180')
 await enter('run 60')
 await page.waitForFunction(()=>document.querySelector('#fcClock').innerText.includes('3000 ticks'))
 const [popup]=await Promise.all([page.waitForEvent('popup'),page.click('#fcDesk [data-key="detach"]')])
 await popup.click('#fcDesk [data-key="step"]')
 await popup.waitForFunction(()=>document.querySelector('#fcClock').innerText.includes('3001 ticks'))
 await popup.click('#fcDesk [data-key="detach"]')
 await page.waitForSelector('#controlRoom[open]')
 const [dl]=await Promise.all([page.waitForEvent('download'),page.click('#fcDesk [data-key="export"]')])
 assert.equal(fs.readFileSync(await dl.path(),'utf8').trim().split('\n').length,3003)
 await page.click('#fcDesk [data-key="scope"]')
 await page.waitForFunction(()=>document.querySelector('#scopeStats')?.textContent.includes('RMS'))
 assert.deepEqual(page.problems,[])
})
test('computer phone controls and terminal stay within the screen',async()=>{
 const page=await visit('index.html#console',{viewport:phone})
 await page.click('#fcDesk [data-key="demo"]')
 await page.waitForFunction(()=>document.querySelector('#fcClock').innerText.includes('3000 ticks'))
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await page.click('#fcDesk [data-key="close"]')
 assert.deepEqual(page.problems,[])
})
test('station CAD docks retain widths and collapse without hiding the viewport',async()=>{
 const page=await visit('index.html#cad')
 const btn='#viewport .dockSwitch.left'
 await page.click(btn)
 assert.equal(await page.getAttribute(btn,'aria-expanded'),'false')
 await page.reload()
 await page.waitForSelector(btn)
 assert.equal(await page.getAttribute(btn,'aria-expanded'),'false')
 await page.click(btn)
 assert.equal(await page.getAttribute(btn,'aria-expanded'),'true')
 assert.deepEqual(page.problems,[])
})
test('station PCB bill of materials selects a component from a filtered table',async()=>{
 const page=await visit('index.html#layout')
 await page.click('#solidBOM')
 await page.fill('.station input[type=search]','U2')
 await page.locator('.stationTable').getByText('U2',{exact:true}).first().click()
 assert.equal(await page.locator('.station[open]').count(),0)
 assert.deepEqual(page.problems,[])
})
test('planner phone preview, solve, apply, undo and reload',async()=>{
 const page=await visit('index.html#layout',{viewport:phone})
 await page.click('#mlPlanner')
 await page.click('#mlCoupon')
 await page.click('#mlSolve')
 assert.equal(await page.inputValue('#mlTraceW'),'0.1873')
 await page.click('#mlPreview')
 assert.match(await page.innerText('#mlLengths'),/Δ 0.000 mm/)
 assert.equal(await page.evaluate(()=>LayoutDesk.save().routes.length),0)
 await page.click('#mlAccept')
 assert.equal(await page.evaluate(()=>LayoutDesk.save().routes.length),2)
 await page.click('#mlUndo')
 assert.equal(await page.evaluate(()=>LayoutDesk.save().routes.length),0)
 await page.click('#mlRedo')
 await page.evaluate(()=>flushWorkspace())
 await page.reload()
 await page.waitForSelector('#mlCanvas')
 assert.equal(await page.inputValue('#mlTraceW'),'0.1873')
 assert.deepEqual(page.problems,[])
})
test('planner output copy pauses when an external writer modifies its contents',async()=>{
 const page=await visit('index.html#layout',{init:()=>{
   window.copyText=''
   window.showSaveFilePicker=async()=>({
     getFile:async()=>new File([copyText],'copy.kicad_pcb',{lastModified:42}),
     createWritable:async()=>{let buffer;return {write:async t=>buffer=t,close:async()=>window.copyText=buffer}}
   })
 }})
 await page.click('#mlPlanner')
 await page.click('#mlCoupon')
 await page.click('#mlSavePCB')
 await page.check('#mlMirror')
 await page.click('#mlPreview')
 await page.click('#mlAccept')
 await page.waitForFunction(()=>copyText.includes('(segment '))
 await page.evaluate(()=>window.copyText='foreign edits')
 await page.click('#mlUndo')
 await page.waitForFunction(()=>document.getElementById('mlMirror').disabled)
 assert.equal(await page.evaluate(()=>window.copyText),'foreign edits')
 assert.deepEqual(page.problems,[])
})
test('linked electronics pinch while placing never adds a stray part on mobile',async()=>{
 const context=await browser.newContext({viewport:phone,hasTouch:true})
 const page=await visit('index.html#layout',{context})
 await page.tap('[data-panel="Parts"]')
 await page.tap('#mlPlace')
 const cdp=await context.newCDPSession(page)
 const touch=(type,xs)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:xs.map((x,id)=>({x,y:420,id}))})
 await touch('touchStart',[130,240])
 await touch('touchMove',[80,290])
 await touch('touchEnd',[])
 assert.equal(await page.locator('#mlParts button').count(),34)
 await page.tap('[data-panel="File"]')
 await page.tap('#mlNew')
 await page.tap('[data-panel="Parts"]')
 await page.tap('#mlPlace')
 await page.tap('#mlCanvas')
 assert.equal(await page.locator('#mlParts button').count(),1)
 await page.tap('[data-panel="Inspector"]')
 await page.click('#mlProps details summary:text("Open pin intent")')
 await page.locator("#mlProps details select").first().selectOption("NC")
 assert.equal(await page.evaluate(()=>LayoutDesk.save().parts[0].openPins[1]),'NC')
 assert.deepEqual(page.problems,[])
})
test('linked electronics migrates a single saved analog sheet without replacing an existing layout',async()=>{
 const page=await visit('index.html#wiring')
 const old=await page.evaluate(()=>{
  const project=JSON.parse(saveProject())
  project.workspace.boards.items[0].sheet=ProjectBoards.sheetState().sheet
  return project
 })
 assert.equal(old.workspace.boards.items.length,1)
 await page.evaluate(raw=>restoreRun(raw),old)
 assert.ok(await page.evaluate(()=>LayoutDesk.link()?.ids.length))
 const id=await page.evaluate(()=>LayoutDesk.save().parts[0].uid)
 await page.evaluate(()=>restoreRun(JSON.parse(saveProject())))
 assert.equal(await page.evaluate(()=>LayoutDesk.save().parts[0].uid),id)
 assert.deepEqual(page.problems,[])
})
test('linked electronics watches compatible KiCad changes and stops on conflicting edits',async()=>{
 const page=await visit('index.html#layout')
 page.removeAllListeners('dialog')
 page.on('dialog',d=>d.accept())
 await page.evaluate(()=>{
  window.pcbText=Layout.files(Layout.example())['controller.kicad_pcb']
  window.showOpenFilePicker=async()=>[{getFile:async()=>new File([pcbText],'controller.kicad_pcb')}]
 })
 await page.click('#mlWatch')
 await page.waitForSelector('#mlMessage:text("KiCad refreshed")')
 await page.evaluate(()=>window.pcbText=pcbText.replace('(at 17 29 ','(at 17.25 29 '))
 await page.waitForFunction(()=>LayoutDesk.save().parts[1].x===17.25)
 await page.click('#mlParts button:has-text("U2")')
 const field=page.locator('#mlProps label').filter({hasText:'value'}).locator('input')
 await field.fill('Local')
 await field.press('Tab')
 await page.evaluate(()=>window.pcbText=pcbText.replace('(at 17.25 29 ','(at 17.5 29 '))
 await page.waitForSelector('#mlMessage:text("Sync stopped")')
 assert.equal(await page.evaluate(()=>LayoutDesk.save().parts[1].value),'Local')
 assert.deepEqual(page.problems,[])
})
test('linked electronics analog values travel both ways and keep the same PCB',async()=>{
 const page=await visit('index.html#wiring')
 await page.click('#seBind')
 await page.waitForSelector('#mlPaper')
 await page.click('#mlPaper [data-ref=R1] .handle')
 const input=page.locator('#mlProps label').filter({hasText:'value'}).locator('input')
 await input.fill('470')
 await input.press('Tab')
 assert.match(await page.evaluate(()=>ProjectBoards.sheetState().net),/R1 in out 470/)
 const uid=await page.evaluate(()=>LayoutDesk.save().parts.find(d=>d.ref==='R1').uid)
 await page.click('#mlAnalog')
 await page.locator('#seList button').filter({hasText:'R1'}).click()
 await page.fill('#se_value','680')
 await page.press('#se_value','Tab')
 assert.equal(await page.evaluate(()=>LayoutDesk.save().parts.find(d=>d.ref==='R1').value),'680')
 assert.equal(await page.evaluate(()=>LayoutDesk.save().parts.find(d=>d.ref==='R1').uid),uid)
 await page.evaluate(()=>window.flushWorkspace())
 await page.reload()
 await page.waitForFunction(()=>LayoutDesk.link()?.id===1)
 assert.deepEqual(page.problems,[])
})
test('linked electronics two pin wire creates physical airwire',async()=>{
 const page=await visit('index.html#circuit')
 await page.click('#mlNew')
 await page.selectOption('#mlLibrary','R 0603')
 for(const y of [120,270]){
  await page.click('#mlPlace')
  await page.click('#mlPaper svg',{position:{x:200,y}})
 }
 await page.click('#mlWire')
 for(const ref of ['R1','R2'])await page.click('#mlPaper [data-ref='+ref+'] [data-pin="1"] circle')
 assert.equal(await page.evaluate(()=>LayoutDesk.diagnostics().air),1)
 await page.click('#mlBoardView')
 assert.equal(await page.inputValue('#mlProbe'),'N1')
 assert.deepEqual(page.problems,[])
})
test('linked electronics cross-probe, CAD placement, netlist and persistent revision',async()=>{
 const page=await visit('index.html#circuit')
 await page.click('#mlPaper [data-ref=U2] [data-pin="5"] circle')
 assert.equal(await page.inputValue('#mlProbe'),'IMU_CS')
 assert.equal(await page.locator('#mlEnds button').count(),2)
 await page.click('#mlBoardView')
 assert.equal(await page.innerText('#mlHeading'),'U2')
 await page.click('#mlDelta')
 await page.removeAllListeners('dialog')
 page.on('dialog',d=>d.accept(d.type()==='prompt'?'Rev A':undefined))
 await page.click('#mlPaper button:text("Set baseline")')
 await page.click('#mlSchematic')
 const field=page.locator('#mlProps [data-port="5"]')
 await field.fill('TEST_CS')
 await field.press('Tab')
 assert.equal(await page.evaluate(()=>LayoutDesk.save().parts[1].nets['5']),'TEST_CS')
 await page.click('#mlNetlist')
 await page.selectOption('#mlProbe','TEST_CS')
 assert.match(await page.innerText('#mlPaper'),/TEST_CS/)
 await page.click('#mlCad')
 const x=page.locator('#cadBoardParts input').nth(1)
 await x.fill('18.25')
 await x.press('Tab')
 assert.equal(await page.evaluate(()=>LayoutDesk.save().parts[1].x),18.25)
 await page.click('#cadBoardParts button:text("Schematic")')
 assert.equal(await page.innerText('#mlHeading'),'U2')
 await page.click('#mlDelta')
 assert.match(await page.innerText('#mlPaper'),/Pin 5/)
 await page.evaluate(()=>window.flushWorkspace())
 await page.reload()
 await page.click('#mlDelta')
 assert.match(await page.innerText('#mlPaper'),/18.25/)
 await page.click('#mlPaper button:text("Restore")')
 assert.equal(await page.evaluate(()=>LayoutDesk.save().parts[1].nets['5']),'IMU_CS')
 assert.deepEqual(page.problems,[])
})
test('workspace documents retain routing, undo history and monitor code across navigation',async()=>{
  const page=await visit('index.html#layout')
  await page.click('#mlNew')
  await page.selectOption('#mlLayer','In2.Cu')
  await page.click('#mlFill')
  const go=async (id)=>page.click('dialog[open] .docRail [data-doc="'+id+'"]')
  await go('circuitTab')
  await page.waitForSelector('#mlDesk[data-view=sheet]')
  await go('monitorTab')
  await page.waitForSelector('#firmware')
  const script=(await page.inputValue('#firmware'))+'\n'
  await page.fill('#firmware',script)
  await page.click('#layoutTab')
  assert.equal(await page.inputValue('#mlLayer'),'In2.Cu')
  assert.equal(await page.evaluate(()=>LayoutDesk.save().zones.length),1)
  await page.click('#mlUndo')
  assert.equal(await page.evaluate(()=>LayoutDesk.save().zones.length),0)
  await go('modelTab')
  await page.waitForSelector('#designer')
  await page.goBack()
  await page.waitForSelector('#mlDesk[open]')
  await go('monitorTab')
  assert.equal(await page.inputValue('#firmware'),script)
  await page.click('#treeTab')
  await page.fill('#docFind','multilayer pcb')
  await page.press('#docFind','Enter')
  await page.waitForSelector('#mlDesk[open]')
  assert.deepEqual(page.problems,[])
})
test('workspace explorer opens board components through net search',async()=>{
  const page=await visit('index.html#layout')
  await page.click('#mlCad')
  await page.click('#treeTab')
  await page.fill('#docFind','IMU_CS')
  const hits=page.locator('#docList button:visible')
  assert.equal(await hits.count(),2)
  await hits.last().click()
  assert.equal(await page.innerText('#mlHeading'),'U2')
  assert.equal(await page.locator('#mlProps input[list]').count(),16)
  await page.click('#mlDesk [data-doc="treeTab"]')
  await page.fill('#docFind','Unassigned pins')
  await page.press('#docFind','Enter')
  await page.waitForSelector('#mlResults')
  assert.equal(await page.isVisible('#docTree'),false)
  await page.click('#mlDesk [data-doc="flyTab"]')
  await page.waitForSelector('#sim')
  assert.deepEqual(page.problems,[])
})

test('workspace rail, CAD menus and project board preview share navigation', async () => {
  const page = await visit('index.html#cad')
  assert.equal(await page.locator('nav.suite > #modelTab').count(), 1)
  await page.click('[popovertarget=cadExports]')
  await page.waitForSelector('#stlOut')
  await page.keyboard.press('Escape')
  await page.click('[popovertarget=cadPresets]')
  await page.waitForSelector('#fleetOpen')
  await page.keyboard.press('Escape')
  await page.click('#toolMenu')
  await page.waitForSelector('#browserPCB')
  await page.keyboard.press('Escape')
  await page.click('#mainBoard')
  await page.waitForSelector('#blList button')
  assert.match(await page.innerText('#blNotice'), /Project PCB/)
  assert.equal(await page.evaluate(() => Designer.linkedPCB() == null), true)
  await page.click('#dtBack')
  await page.click('#flyTab')
  await page.waitForSelector('#demoRun')
  assert.deepEqual(page.problems, [])
})
test('project PCB follows a rebuilt resistor without downloading, retaining model, fit and thermal settings', async () => {
  const page = await visit('index.html?desk=board#cad')
  await page.click('#brLive')
  await page.selectOption('#brModel', '610')
  assert.match(await page.innerText('#brPanel'), /19.00 mm/)
  await page.locator('#brPanel').getByRole('button', { name: 'Fit', exact: true }).click()
  await page.check('#brAlign')
  await page.fill('#br_targetX', '7')
  await page.locator('#br_targetX').press('Tab')
  await page.click('button:text("Align model to target")')
  assert.match(await page.innerText('#brPanel'), /0.000 mm/)
  await page.getByRole('button', { name: 'Thermal', exact: true }).click()
  await page.fill('#br_power', '1')
  await page.locator('#br_power').press('Tab')
  assert.match(await page.innerText('#brPanel'), /105.00/)
  await page.click('#blApply')
  await page.reload()
  await page.click('#pcOpen')
  await page.fill('#pcNet', 'V1 in 0 5\nR1 in out 2k\nC1 out 0 1u\nR2 out 0 10k')
  await page.click('#pcRun')
  await page.click('#pcLink')
  await page.waitForSelector('#blList button')
  assert.match(await page.innerText('#blList'), /2 k/)
  assert.equal(await page.inputValue('#brModel'), '610')
  assert.deepEqual(page.problems, [])
})
test('native links require explicit consent and never carry over with imported geometry', async () => {
  const ctx = await browser.newContext({viewport:desktop})
  let requests = 0
  await ctx.route('https://freecad.virtastic.app/**',route=>{
    requests++
    return route.abort()
  })
  const page = await visit('index.html#cad',{
    context:ctx,
    init:()=>{
      // Exercise the editor consent gate without loading an external workbench.
      Object.defineProperty(window,'crossOriginIsolated',{value:true})
      if(!WebAssembly.Suspending) WebAssembly.Suspending=function(){}
    },
  })
  const id = '9c6b80fc-d041-4b60-a052-037e47b23f21'
  await page.evaluate(id=>{
    BrowserDesk.restore({id,plane:'XY',favorites:['symbols/one']})
    window.flushWorkspace()
    document.getElementById('dtFree').click()
  },id)
  await page.locator('#dtInfo',{hasText:'freecad.virtastic.app'}).waitFor()
  assert.match(await page.innerText('#dtRetry'),/Allow/)
  assert.equal(requests,0)
  assert.equal(await page.evaluate(()=>JSON.parse(saveProject()).workspace.browser?.id),undefined)
  await page.click('#dtBack')
  const restored = await page.evaluate(id=>{
    const copy=JSON.parse(saveProject())
    copy.workspace.browser.id=id
    restoreRun(copy)
    return BrowserDesk.save()
  },id)
  assert.equal(restored.id,'')
  assert.deepEqual(restored.favorites,['symbols/one'])
  assert.equal(requests,0)
  assert.deepEqual(page.problems,[])
})
test('GitHub watches are previews and only a pinned commit can mount a snapshot', async () => {
  const page = await visit('index.html?desk=board#cad')
  page.removeAllListeners('dialog')
  let ref = 'main', rev = 0
  page.on('dialog', (d) => d.accept('https://github.com/example/design/blob/' + ref + '/a.kicad_pcb'))
  await page.route('https://raw.githubusercontent.com/example/design/*/a.kicad_pcb', (r) =>
    r.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      body:
        '(kicad_pcb (general(thickness 1.6))(gr_rect (start 0 0)(end ' +
        ++rev * 10 +
        ' 20)(layer "Edge.Cuts")))',
    })
  )
  await page.click('#brRemote')
  await page.locator('#blApply', {hasText:'Link commit'}).waitFor()
  await page.waitForFunction(
    () => document.getElementById('blStats').innerText.startsWith('20 ×'),
    null,
    { timeout: 10000 }
  )
  assert.equal(await page.evaluate(() => Designer.linkedPCB()), undefined)
  ref = 'a'.repeat(40)
  await page.click('#blApply')
  await page.locator('#blApply', {hasText:'Mount in CAD'}).waitFor()
  await page.click('#blApply')
  const saved = await page.evaluate(() => Designer.linkedPCB().source)
  assert.equal(saved.commit,ref)
  assert.match(saved.digest,/^[a-f0-9]{64}$/)
  assert.deepEqual(page.problems, [])
})
test('watched KiCad updates require approval and preserve the last mounted board on errors', async () => {
  const page = await visit('index.html?desk=board#cad', {
    init: () => {
      window.revision = 1
      window.showOpenFilePicker = async () => [
        {
          name: 'fixture.kicad_pcb',
          getFile: async () =>
            new File(
              [
                window.revision === 3
                  ? '('
                  : '(kicad_pcb (general (thickness 1.6))(gr_rect (start 0 0)(end ' +
                    window.revision * 10 +
                    ' 20)(layer "Edge.Cuts")))',
              ],
              'fixture.kicad_pcb',
              { lastModified: window.revision }
            ),
        },
      ]
    },
  })
  await page.click('#blWatch')
  await page.click('#blApply')
  await page.click('#linkedInspect')
  await page.evaluate(() => {
    window.revision = 2
  })
  await page.waitForFunction(
    () => document.getElementById('blStats').innerText.startsWith('20 ×'),
    null,
    { timeout: 9000 }
  )
  assert.equal(await page.evaluate(() => Designer.linkedPCB().w),10)
  assert.match(await page.innerText('#blChanges'), /10 × 20 × 1.6 mm → 20 × 20 × 1.6 mm/)
  await page.click('#blApply')
  await page.click('#linkedInspect')
  assert.equal(await page.evaluate(() => Designer.linkedPCB().w),20)
  const backup = await page.evaluate(async () => {
    const rows = await Revisions.store('readonly', s=>s.getAll())
    return rows.find(v=>v.name.startsWith('Before PCB update'))
  })
  assert.equal(JSON.parse(backup.json).workspace.design.parts.find(p=>p.linkedPCB).linkedPCB.w,10)
  await page.evaluate(() => {
    window.revision = 3
  })
  await page.waitForFunction(
    () => document.getElementById('blNotice').innerText.includes('paused'),
    null,
    { timeout: 9000 }
  )
  assert.match(await page.innerText('#blStats'), /^20 ×/)
  await page.click('#dtBack')
  assert.equal((await page.innerText('#nodes')).split('KiCad').length, 2)
  await page.evaluate(json => restoreRun(JSON.parse(json)), backup.json)
  assert.equal(await page.evaluate(() => Designer.linkedPCB().w),10)
  assert.deepEqual(page.problems, [])
})
test('KiCad project preview, mounting and reopen preserve the same assembly part', async () => {
  const page = await visit('index.html?desk=board#cad')
  await page.click('#blDemo')
  await page.waitForSelector('#blList button')
  assert.match(await page.innerText('#blStats'), /50.8 × 38.1 × 1.6/)
  assert.match(await page.innerText('#blDetails'), /J1/)
  await page.click('#blApply')
  await page.waitForSelector('#nodes button')
  assert.match(await page.innerText('#nodes'), /KiCad/)
  await page.reload()
  await page.click('#partsIndex')
  await page.click('#dtLink')
  await page.waitForSelector('#blList button')
  assert.match(await page.innerText('#blDetails'), /J1/)
  await page.click('#blApply')
  assert.equal((await page.innerText('#nodes')).split('KiCad').length, 2)
  assert.deepEqual(page.problems, [])
})
test('browser library search and saved references follow the project', async () => {
  const page = await visit('index.html#cad')
  await page.click('#partsIndex')
  await page.fill('#dtSearch', 'STM32H743VITx')
  await page.waitForSelector('#dtDetails table')
  assert.match(await page.innerText('#dtDetails'), /100 pin records/)
  await page.locator('#dtDetails button').first().click()
  await page.selectOption('#dtKind', 'footprints')
  await page.fill('#dtSearch', 'Resistor_SMD:R_0603_1608Metric')
  await page.waitForSelector('#dtDetails canvas')
  assert.match(await page.innerText('#dtDetails'), /2 pads/)
  await page.click('#dtBack')
  await page.reload()
  await page.waitForFunction(() => /Saved/.test(document.getElementById('saved').textContent))
  await page.click('#partsIndex')
  assert.match(await page.innerText('#dtFavorites'), /STM32H743VITx/)
  assert.deepEqual(page.problems, [])
})
test('CAD branch length changes supply losses, backup switches on the requested frame', async () => {
  const page = await visit('index.html#pcb')
  await page.click('#feed summary')
  await page.selectOption('#boardPolicy', 'manual')
  await page.fill('#boardWatts', '6')
  await page.selectOption('#feed_route', 'cad')
  await page.click('#boardReturn')
  const first = await page.evaluate(() => ProjectBoards.loads().branch_loss_w)
  await page.fill('#pospos0', '2')
  await page.locator('#pospos0').press('Tab')
  await page.click('#powerTab')
  assert.ok((await page.evaluate(() => power.data[0].branch_loss_w)) > first)
  await page.click('#standby summary')
  await page.check('#backupEnable')
  assert.match(await page.innerText('#wiringDrop'), /Backup from 30.00 s/)
  await page.click('#toBoard')
  await page.fill('#feed_limit', '1')
  await page.locator('#feed_limit').press('Tab')
  await page.click('#boardElectrical')
  assert.equal(await page.evaluate(() => power.data[0].unserved_w), 6)
  assert.match(await page.innerText('#boardRows'), /Overcurrent trip/)
  assert.deepEqual(page.problems, [])
})
test('mobile hub explains the base bus and links to a coupled study without data entry', async () => {
  const page = await visit('hub.html#home', { viewport: phone })
  await page.locator('#run', { hasText: '601 samples' }).waitFor()
  await page.locator('#examples button').first().click()
  assert.match(await page.innerText('#advice'), /199 outside limits/)
  await page.locator('#examples button').nth(1).click()
  assert.match(await page.getAttribute('#advice a', 'href'), /study=joint#bench/)
  for (const section of ['home', 'projects', 'plans', 'process', 'fabricate', 'app']) {
    await page.evaluate((name) => { location.hash = name }, section)
    await page.waitForSelector('#' + section)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.ok(await page.evaluate(() =>
      Array.from(document.querySelectorAll('nav a')).every(a => a.scrollWidth <= a.clientWidth + 1)))
  }
  assert.deepEqual(page.problems, [])
})
test('a process revision restores in Studio and can send its flight into validation', async () => {
  const page = await visit('hub.html#process')
  await page.waitForSelector('#balance dd')
  await page.fill('#feed9', '48')
  await page.click('#attach')
  await page.click('#versions .row button')
  await page.waitForURL('**/index.html')
  await page.waitForFunction(() => document.querySelector('#saved').textContent.includes('Saved'))
  assert.equal(JSON.parse(await project(page)).workspace.processInputs[9], 48)
  await page.evaluate(() => document.getElementById('validateRun').click())
  await page.waitForURL('**/validate.html*')
  assert.match(page.url(), /#run$/)
  assert.deepEqual(page.alerts, [])
  assert.deepEqual(page.problems, [])
})
test('hosted account copies stay isolated across cloud restore, sign-out and owner change', async () => {
  // Fulfil every request locally. This test never needs a live account or a running Worker.
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: desktop })
  const host = 'http://127.0.0.1:8787/'
  const sample = JSON.parse(fs.readFileSync(path.join(root, 'teton-project.json'), 'utf8'))
  sample.workspace.name = 'Private airframe'
  sample.workspace.browser = { id: '26be35a0-70fe-4fe6-9728-5f0b60687313', favorites: [] }
  const r = { name: sample.workspace.name, revision: 1, updated: Date.now(), bytes: 140000 }
  let owner = '29'
  const errors = []
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin + '/' !== host) return route.abort()
    const pathname = url.pathname.slice(1)
    if (!pathname.startsWith('api/')) {
      const file = path.resolve(root, pathname || 'index.html')
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file))
        return route.fulfill({ status: 404, body: '' })
      return route.fulfill({ path: file })
    }
    const csrf = 'test-token-' + owner
    if (pathname === 'api/session')
      return route.fulfill({
        json: {
          user: owner ? { id: owner, login: 'operator' + owner, plan: 'free' } : null,
          csrf: owner ? csrf : null,
          limits: { projects: 3 },
          configured: true,
          github: true,
        },
      })
    if (!owner || route.request().headers()['x-csrf-token'] !== csrf)
      return route.fulfill({ status: 403, json: { error: 'Mismatched session' } })
    if (pathname === 'api/logout') {
      owner = null
      return route.fulfill({ json: { user: null } })
    }
    if (pathname === 'api/projects')
      return route.fulfill({ json: { projects: owner === '29' ? [{ ...r, id: 'first' }] : [] } })
    if (pathname === 'api/projects/first/revisions')
      return route.fulfill({ json: { revisions: [r] } })
    if (pathname === 'api/projects/first/revisions/1')
      return route.fulfill({ json: { project: sample } })
    if (pathname === 'api/progress')
      return route.fulfill({ json: { progress: { solved: { privateLesson: true }, misses: {} } } })
    return route.fulfill({ status: 404, json: { error: 'Unknown action' } })
  })
  async function openAccount() {
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', (d) => d.accept())
    await page.goto(host + 'hub.html#projects', { waitUntil: 'commit' })
    await page.locator('#account[data-signed]').waitFor()
    return page
  }
  const first = await openAccount()
  await first.evaluate(() =>
    localStorage.setItem('swort.academy.v1', JSON.stringify({ solved: { guest: true } }))
  )
  const other = await openAccount()
  await other.click('#sync')
  await other.locator('#notice', { hasText: 'merged' }).waitFor()
  await first.getByRole('button', { name: 'History', exact: true }).click()
  await first.getByRole('button', { name: 'Keep encrypted copy' }).click()
  for (const input of await first.locator('#remote input[type=password]').all())
    await input.fill('test backup secret phrase')
  await first.getByRole('button', { name: 'Encrypt and keep' }).click()
  await first.getByRole('button', { name: 'Unlock copy' }).waitFor()
  await first.getByRole('button', { name: 'History', exact: true }).click()
  await first.getByRole('button', { name: 'Open in tab' }).click()
  await first.waitForURL('**/index.html')
  await first.waitForFunction(
    () => document.querySelector('#saved')?.textContent === 'Saved in this tab'
  )
  assert.equal(await first.inputValue('#projectName'), sample.workspace.name)
  assert.equal(
    await first.evaluate(() => JSON.parse(saveProject()).workspace.browser?.id),
    undefined
  )
  assert.doesNotMatch(
    await first.evaluate(() => JSON.stringify(localStorage)),
    /Private airframe|privateLesson|test backup secret/
  )
  await other.click('#logout')
  for (const tab of [first, other]) {
    await tab.waitForURL('**/hub.html#start')
    await tab.waitForFunction(
      () => window.DeviceProfile && !DeviceProfile.cloud && !DeviceProfile.locked
    )
    assert.doesNotMatch(
      await tab.evaluate(() => JSON.stringify(sessionStorage)),
      /Private airframe|privateLesson|swort.private/
    )
  }
  owner = 'pk_' + 'a'.repeat(32)
  const later = await openAccount()
  assert.equal(await later.evaluate(() => DeviceProfile.owner), owner)
  assert.equal(await later.evaluate(() => DeviceProfile.storage().getItem(Revisions.key)), null)
  assert.equal(
    await later.evaluate(() =>
      DeviceProfile.storage().getItem(DeviceProfile.scope('swort.academy.v1'))
    ),
    null
  )
  assert.match(await later.evaluate(() => localStorage.getItem('swort.academy.v1')), /guest/)
  assert.equal(await later.getByRole('button', { name: 'Unlock copy' }).count(), 0)
  assert.deepEqual(errors, [])
})
test('local sign-in separates progress, checks passphrases and resumes a profile on mobile', async () => {
  const page = await visit('hub.html', { viewport: phone })
  await page.waitForSelector('#launchStudio')
  await page.evaluate(()=>localStorage.setItem('swort.academy.v1',JSON.stringify({solved:{guest:true}})))
  await page.click('#account')
  if (!(await page.textContent('#enterLocal')).includes('Create')) await page.click('#switchMode')
  const log = async (phrase) => {
    await page.fill('#alias','operator')
    await page.fill('#pass',phrase)
    await page.click('#enterLocal')
  }
  await log('sample in-memory phrase')
  await page.waitForSelector('#account[data-signed]')
  await page.waitForSelector('#start')
  assert.match(await page.textContent('#launchFlag'),/operator/)
  await page.click('#launchLearn')
  await page.waitForURL('**/learn.html')
  const key = await page.evaluate(()=>{
    const k=DeviceProfile.scope('swort.academy.v1')
    localStorage.setItem(k,JSON.stringify({solved:{local1:true,local2:true}}))
    return k
  })
  assert.notEqual(key,'swort.academy.v1')
  await page.goto(base+'hub.html')
  await page.locator('#startLearn',{hasText:'2 / 18'}).waitFor()
  await page.click('#account')
  await page.click('#exitLocal')
  await page.waitForSelector('#account:not([data-signed])')
  await page.locator('#startLearn',{hasText:'1 / 18'}).waitFor()
  await page.click('#account')
  await log('incorrect passphrase')
  await page.locator('#accessError',{hasText:'Check your profile name'}).waitFor()
  await log('sample in-memory phrase')
  await page.waitForSelector('#account[data-signed]')
  await page.locator('#startLearn',{hasText:'2 / 18'}).waitFor()
  await page.click('#launchStudio')
  await page.waitForSelector('#saved')
  await page.waitForFunction(()=>document.querySelector('#saved').textContent.includes('Saved'))
  assert.equal(JSON.parse(await project(page)).workspace.name,'Teton - Bus margin')
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),autosave),null)
  assert.deepEqual(page.problems, [])
  assert.deepEqual(page.alerts, [])
})
test('project overview shares review limits, scrub time and synchronized measurement inputs', async () => {
  const page = await visit('hub.html', { viewport: phone })
  await page.selectOption('#previewModel', '7')
  assert.match(await page.getAttribute('#aircraft', 'aria-label'), /Quadcopter/)
  await page.click('#findTool')
  await page.fill('#toolQuery', 'overview')
  await page.press('#toolQuery', 'Enter')
  await page.locator('#run', { hasText: '601 samples' }).waitFor()
  assert.equal(await page.textContent('#badFrames'), '199 / 601')
  await page.click('#firstFailure')
  await page.locator('#sampleReadout', { hasText: '13.20 s' }).waitFor()
  await page.click('[data-channel=bus_v]')
  assert.match(await page.textContent('#sampleReadout'), /13.20 s.*V.*High current/)
  await page.click('#evidenceRoute')
  await page.waitForURL('**/validate.html#project')
  await page.getByText(/Reviewed bus · [0-9a-f]{10}/).first().waitFor()
  assert.deepEqual(page.problems, [])
})
test('Studio tool search provides a direct path from assembly to saved design review', async () => {
  const page = await visit('index.html#cad')
  await page.click('#ftSteps')
  await page.fill('#ftFind', 'PCB layout')
  assert.equal(await page.locator('.ftActions > :visible').count(), 1)
  await page.click('#ftReturn')
  await page.click('#toolMenu')
  await page.click('#toolPanel a[href="hub.html#review"]')
  await page.waitForURL('**/hub.html#review')
  await page.waitForSelector('#reviewBoard .pr-intro')
  assert.deepEqual(page.problems, [])
})
test('launch, review worker, discovery and quote form share the mobile workspace', async()=>{
  const page=await visit('hub.html',{viewport:{width:320,height:800}})
  await page.click('[data-pose="top"]')
  await page.click('#wire')
  assert.equal(await page.getAttribute('#wire','aria-pressed'),'true')
  await page.click('.startHub')
  await page.getByRole('button',{name:'What should I fix?'}).click()
  await page.locator('#advice',{hasText:'199 of 601'}).waitFor()
  await page.getByRole('button',{name:'Safe to share?'}).click()
  await page.locator('#advice',{hasText:'do not encrypt'}).waitFor()
  for(const id of ['review','explore','fabricate','process']){
    await page.evaluate(id=>location.hash=id,id)
    await page.waitForSelector('#'+id)
    if(id==='review')await page.locator('#reviewBoard',{hasText:'199 of 601'}).waitFor()
    if(id==='explore')await page.locator('#discoverPanel',{hasText:'GitHub search'}).waitFor()
    if(id==='fabricate')await page.locator('#quotePanel',{hasText:'Quantity'}).waitFor()
    if(id==='process'){
      await page.selectOption('#presetFeed','water')
      assert.match(await page.innerText('#balance'),/25.000 °C/)
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),id)
  }
  assert.deepEqual(page.problems, [])
})
;(async () => {
  let server
  if (process.argv[2]) base = process.argv[2].replace(/\/?$/, '/')
  else {
    server = await serve()
    base = 'http://127.0.0.1:' + server.address().port + '/'
  }
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH})
  let failed = 0
  for (const [name, fn] of tests) {
    const before = browser.contexts()
    try {
      await fn()
      console.log('ok   ' + name)
    } catch (e) {
      failed++
      console.log(
        'FAIL ' + name + '\n     ' + String(e.message).split('\n').slice(0, 6).join('\n     ')
      )
    }
    for (const ctx of browser.contexts()) if (!before.includes(ctx)) await ctx.close()
  }
  await browser.close()
  server?.close()
  console.log(tests.length - failed + ' of ' + tests.length + ' browser checks passed')
  process.exit(failed ? 1 : 0)
})()
