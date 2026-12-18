'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { plan } = require('../engineering-guide')
const C = require('../compute')

const project = {
  workspace: {
    lab: { mass: 1.2, spring: 10 },
    bus: { ...C.defaults },
    monitor: 'not valid firmware',
    design: { parts: [{ mass: 1 }, { mass: 0.7, hidden: true }, { mass: 0 }] },
    processInputs: require('../process-lab').defaults,
    multilayer: { layers: 4, parts: [{}, {}] },
  },
  rows: [
    { t: 0, bank: 0, v: 12 },
    { t: 1, bank: 65, v: 22 },
  ],
}

test('deterministic saved-project guidance uses measured inputs without running imported software', async () => {
  const before = JSON.stringify(project)
  const power = await plan('What is my bus margin?', project)
  assert.equal(power.url, 'index.html?coach=best#electrical')
  assert.match(power.reason, /3\.2045 A, minimum 23\.744 V/)
  assert.match(power.reason, /Base accessories only/)
  const changed = structuredClone(project)
  changed.workspace.bus.limit = 2.5
  assert.match((await plan('check power', changed)).reason, /1 outside limits/)
  changed.workspace.bus.initialPct = 0
  const offline = await plan('voltage?', changed)
  assert.match(offline.reason, /No online samples.*Offline samples 2/)
  assert.doesNotMatch(offline.reason, /Infinity|NaN/)
  const geometry = await plan('Does CAD mass match my slide?', project)
  assert.equal(geometry.url, 'index.html#cad')
  assert.match(
    geometry.reason,
    /1\.7 kg including hidden parts.*CAD minus Bench 0\.5 kg.*1 zero-mass entry/
  )
  assert.match((await plan('mixer heat duty', project)).reason, /11\.78 kW/)
  assert.match((await plan('flight deck', project)).reason, /12 to 22 m\/s/)
  assert.match((await plan('fabricate my PCB', project)).reason, /2 placed components on 4 layers/)
  assert.equal(JSON.stringify(project), before)
})

test('plans always return an explicit local destination even with no project', async () => {
  const routes = {
    'Optimize my spring, resistor and controller together':
      'index.html?coach=best&study=joint#bench',
    'Measured vs simulated signals': 'validate.html',
    'Compare uncertainty': 'validate.html',
    'Balance two streams': 'hub.html#process',
    'Order a PCB': 'hub.html#fabricate',
    'Teach me aerospace': 'learn.html',
    'Fly above a city': 'deck.html',
    'Open the flight log': 'analyzer.html',
    'View PCB routing': 'index.html#layout',
    'Inspect the schematic': 'index.html#circuit',
    'Restore a revision': 'hub.html#projects',
    'Log in': 'hub.html#projects',
    'Compare plans': 'hub.html#plans',
    'Install the app': 'hub.html#app',
  }
  for (const [prompt, route] of Object.entries(routes)) {
    const r = await plan(prompt, null)
    assert.equal(r.url, route)
    assert.equal(r.source, 'Local guidance')
    assert.ok(Object.values(r).every((x) => typeof x === 'string' && x.length))
  }
  const broken = {
    workspace: { design: { parts: [null] }, bus: {}, processInputs: [null] },
    rows: [null],
  }
  for (const q of ['CAD mass', 'voltage', 'chemistry', 'airspeed', 'uncertainty']) {
    const r = await plan(q, broken)
    assert.equal(r.source, 'Local guidance')
    assert.doesNotMatch(r.reason, /Infinity|NaN|undefined/)
  }
})

test('optional local classifier cannot supply links, execute edits, read project contents or trigger model downloads', async (t) => {
  const before = globalThis.LanguageModel
  t.after(() => {
    if (before === undefined) delete globalThis.LanguageModel
    else globalThis.LanguageModel = before
  })
  let created = 0,
    closed = 0,
    query,
    answer = 'geometry',
    available = 'available'
  globalThis.LanguageModel = {
    availability: async () => available,
    create: async () => {
      created++
      return {
        prompt: async (q) => {
          query = q
          return answer
        },
        destroy() {
          closed++
        },
      }
    },
  }
  const ask = 'Can you look into this?'
  await plan(ask, project)
  await plan('CAD mass', project, true)
  available = 'downloadable'
  await plan(ask, project, true)
  assert.equal(created, 0)
  available = 'available'
  const r = await plan(ask, project, true)
  assert.equal(r.url, 'index.html#cad')
  assert.match(r.source, /On-device/)
  assert.doesNotMatch(query, /not valid firmware|1\.2|0\.7/)
  for (answer of [
    'https://example.com',
    'javascript:alert(1)',
    '__proto__',
    'constructor',
    'power\nhttps://example.com',
  ]) {
    const safe = await plan(ask, project, true)
    assert.equal(safe.url, 'learn.html')
    assert.ok(!JSON.stringify(safe).includes(answer))
  }
  assert.equal(created, closed)
})

test('review and component prompts lead to their matching tools without exposing code', async () => {
  assert.equal((await plan('What should I fix?', project)).url, 'hub.html#review')
  assert.equal((await plan('Explore other projects', project)).url, 'hub.html#explore')
  assert.match((await plan('Choose an STM32F405 chip', project)).reason, /footprint and pins/)
  const privacy = await plan('Is my project safe to share?', project)
  assert.match(privacy.reason, /assembly geometry, PCB data, code/)
  assert.doesNotMatch(privacy.reason, /not valid firmware/)
})
