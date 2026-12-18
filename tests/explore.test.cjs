const { test } = require('node:test')
const assert = require('node:assert/strict')
const {
  filter,
  searchURL,
  cleanRepos,
  difference,
  inspect,
  sources,
  studies,
} = require('../explore')
const project = require('../teton-project.json')
test('Explorer combines category and local keywords without contacting GitHub', () => {
  assert.equal(filter(sources, 'Electrical', 'kicad').length, 1)
  assert.equal(filter(sources, 'Controls', 'kicad').length, 0)
  assert.equal(filter(studies, '', 'bus teton')[0][3], 'teton-project.json')
  assert.equal(filter(sources, '', '').length, sources.length)
  assert.deepEqual(filter(studies, '', '<script>'), [])
})
test('Public search limits terms, scopes to repositories, and encodes query text safely', () => {
  const url = new URL(searchURL('sensor C++'))
  assert.equal(url.origin, 'https://api.github.com')
  assert.equal(url.pathname, '/search/repositories')
  assert.equal(url.searchParams.get('q'), 'sensor C++ is:public archived:false')
  assert.equal(url.searchParams.get('sort'), 'stars')
  for (const input of ['', 'x', 'x'.repeat(81), 'private:true', 'foo&per_page=555', 'owner/name'])
    assert.throws(() => searchURL(input))
})
test('No external link target or arbitrary path is accepted from GitHub', () => {
  const publicRow = {
    full_name: 'project/design',
    private: false,
    stargazers_count: 30,
    description: 'Example',
    html_url: 'https://another.invalid',
  }
  const unsafe = [
    'example/.',
    'example/..',
    'acct/repo/../..',
    'user/repo?redirect',
    'acct/%2e%2e',
    'javascript:undefined',
    'bad/evil/extra',
    '<img onerror>/test',
    'project/bad url',
  ]
  const rows = cleanRepos({
    items: [
      publicRow,
      { ...publicRow, private: true },
      ...unsafe.map((full_name) => ({ ...publicRow, full_name })),
      null,
    ],
  })
  assert.deepEqual(rows, [['30 stars', 'project/design', 'Example']])
  assert.throws(() => cleanRepos({}))
})
test('Peer review preserves project content and reports changes by workspace', () => {
  const copy = structuredClone(project)
  assert.deepEqual(difference(project, copy), [])
  copy.p = Object.fromEntries(Object.entries(copy.p).reverse())
  assert.deepEqual(difference(project, copy), [])
  copy.workspace.bus.volts = 100
  copy.workspace.scripts[0] = 'test'
  copy.rows[0].v = 500
  copy.workspace.processInputs = [1]
  copy.workspace.design = { parts: [] }
  copy.workspace.multilayer = { parts: [] }
  copy.workspace.additional = true
  assert.deepEqual(difference(project, copy), [
    'Mechanical',
    'PCB and schematic',
    'Power',
    'Firmware and code',
    'Process',
    'Recorded run',
    'Project details',
  ])
  assert.equal(project.workspace.bus.volts, 24)
  assert.equal(inspect(project), project)
  for (const value of [
    null,
    {},
    { ...project, version: 'other' },
    { ...project, rows: [] },
    { ...project, rows: [null] },
  ])
    assert.throws(() => inspect(value))
})
test('Parameter comparison keeps units and suppresses missing or malformed inputs', () => {
  const { changedNumbers } = require('../explore')
  const fresh = structuredClone(project)
  fresh.p.mass = 915
  fresh.workspace.bus.volts = 18
  fresh.workspace.bus.ah = '30'
  fresh.workspace.processInputs = [1]
  assert.deepEqual(changedNumbers(project, fresh), [
    ['Full pack (V)', 24, 18],
    ['Flight mass (kg)', 930, 915],
  ])
})
