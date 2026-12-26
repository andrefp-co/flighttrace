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
      const markers = [
        ['B', 'project'],
      ]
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
      if (width===1440 && code[start+1639]==='}') {
        const func=require('acorn').parse(code.slice(start,start+1640),{ecmaVersion:2024}).body[0]
        const outline=stmt=>{
          const reads=new Set(), calls=new Set()
          function visit(node){
            if (!node || typeof node!=='object') return
            if(node.type==='MemberExpression' && !node.computed)reads.add(node.property.name)
            if(node.type==='CallExpression'&&node.callee.name)calls.add(node.callee.name)
            for(const v of Object.values(node))visit(v)
          }
          visit(stmt)
          return [stmt.type,stmt.start,stmt.end,stmt.declarations?.map(q=>q.id.name),[...reads],[...calls]]
        }
        const nodes=[]
        function deps(ast,depth){
          if(!ast||typeof ast!=='object')return
          if(['VariableDeclarator','AssignmentExpression','CallExpression','ReturnStatement','ArrowFunctionExpression'].includes(ast.type)){
            const terms=new Set(),members=new Set()
            function collect(n){
              if(!n||typeof n!=='object')return
              if(n.type==='Identifier')terms.add(n.name)
              if(n.type==='MemberExpression'&&!n.computed)members.add(n.property.name)
              for(const v of Object.values(n))collect(v)
            }
            collect(ast)
            nodes.push([ast.type.slice(0,3),ast.start,ast.end,ast.id?.name||ast.callee?.name||'',ast.init?.start,[...terms]])
          }
          for(const v of Object.values(ast))deps(v,depth+1)
        }
        for(const symbol of ['i','o']){
          const begin=code.lastIndexOf('function '+symbol+'(',start)
          const f=require('acorn').parseExpressionAt(code.slice(begin,begin+7000),0,{ecmaVersion:2024})
          nodes.length=0
          deps(f.body.body,0)
          const operators=[]
          function classify(n){
            if(!n||typeof n!=='object')return
            if(n.operator)operators.push([n.start,n.operator,n.end])
            for(const v of Object.values(n))classify(v)
          }
          classify(f.body)
          log(width,'solver profile',symbol,JSON.stringify([f.end,f.params.map(q=>q.name||q.left?.name),f.body.body.map(outline),nodes,operators]))
        }
      }
      const body = code.slice(0, start) +
        'function g(...a){return globalThis.FTStudy87.kernel("lattice",ft87Wing,a)}function ft87Wing(' +
        code.slice(start + 'function g('.length)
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
    const inputs=await page.evaluate(async()=>{
      const src=await R14Mesh.load(),d=XR75.design(),record=[]
      for (const id of ['base','P23','P24','P32','P33','P34','P35']) {
        const q=structuredClone(d)
        if(id!=='base')q.edits[id]={...q.edits[id],move:[0,0,1]}
        const m=R14Properties.compute(R14Mesh.build(src,q.edits),q.equipment,q)
        record.push([id,m.cgMm,m.spanM,m.chordM,m.areaM2])
      }
      return record
    })
    log(width,'operating points',JSON.stringify(inputs))
  } finally {await ctx.close()}
}
async function main(){
  const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  try {await check(b,1440)}finally{await b.close()}
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
