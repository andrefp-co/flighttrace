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
    hasTouch: touch, isMobile: touch, serviceWorkers: 'block'
  })
  try {
    const page = await ctx.newPage()
    page.setDefaultTimeout(25000)
    const errors = []
    page.on('pageerror', e => errors.push(e.name))
    await page.route('**/*', route => {
      const req = route.request(), url = new URL(req.url())
      if (!['http:', 'https:'].includes(url.protocol)) return route.continue()
      if (url.origin === 'https://swort.org' && ['GET','HEAD'].includes(req.method())) return route.continue()
      return route.abort()
    })
    await page.goto(pathToFileURL(path.join(root,'section-review.html')).href)
    for(const id of ['reset','tip','skin','tip','sensor','tip','skin','tip','sensor','reset']) {
      await page.locator('#'+id).click()
      await page.locator('#verify').click()
      assert.match(await page.locator('#proof').innerText(),/Exact match/)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
    }
    log(width,'10 offline example comparisons passed')
    await page.addInitScript({path:path.join(root,'section87.js')})
    const response=await page.goto('https://swort.org/',{waitUntil:'domcontentloaded',timeout:60000})
    log(width,'hosted Home HTTP',response.status())
    assert.ok(response.ok())
    await page.locator('#openXR83').click()
    await page.waitForTimeout(3200)
    log(width,'example',JSON.stringify(await page.evaluate(()=>({
      path:location.pathname,hash:location.hash,title:document.title,text:document.body.innerText.trim().replace(/\s+/g,' ').slice(0,280),
      sample:Object.keys(globalThis.XR75||{}),mesh:Object.keys(globalThis.R14Mesh||{}),props:Object.keys(globalThis.R14Properties||{}),
      scripts:[...document.scripts].map(e=>e.src?new URL(e.src).pathname:'inline').slice(-12),
      choices:[...document.querySelectorAll('a,button')].filter(e=>e.getClientRects().length && /guest|incognito|XR|aircraft|studio|without|sample|repair|example|continue/i.test(e.textContent)).slice(0,14).map(e=>[e.id,e.innerText.trim().slice(0,38)])
    }))),errors)
    await page.waitForFunction(()=>globalThis.XR75?.evidence?.()?.model?.parts?.length===96,null,{timeout:20000})
    const status=await page.evaluate(()=>({
      count:XR75.evidence().model.parts.length,mass:XR75.evidence().model.massKg,
      holds:XR75.meshFindings()?.length,review87:!!document.getElementById('xrRev87'),
      mesh:!!globalThis.R14Mesh,properties:!!globalThis.R14Properties
    }))
    log(width,'hosted sample',JSON.stringify(status))
    assert.equal(status.count,96)
    assert.ok(Math.abs(status.mass-2.617567623355686)<1e-9,'Unexpected initial XR revision')
    log(width,'design fields',await page.evaluate(()=>Object.keys(XR75.design()).join(', ')))
    log(width,'baseline API', JSON.stringify(await page.evaluate(async()=>{
      const M=R14Mesh,P=R14Properties,d=XR75.design(),src=await M.load(),ps=M.build(src,d.edits)
      const part=ps[23]
      const fields=(x)=>Object.keys(x).slice(0,30)
      const output={props:fields(P), dynamics:fields(globalThis.R14Dynamics||{}),link:fields(globalThis.XRLink||{}),
        sample:fields(XR75.evidence()),source:fields(src[23]),part:fields(part),id:part.id,
        currentTab:location.hash,
        apis:['strips','integrate','project','compute'].map(k=>[k,P[k].name,P[k].length,P[k].toString().length]),
        navigation:[...document.querySelectorAll('a,button')].filter(e=>e.getClientRects().length&&/^(flight|verify|review|design|impact|fly|run)$/i.test(e.innerText.trim())).map(e=>[e.id,e.innerText,e.dataset?.view])}
      try{const v=P.strips(part,1);output.strips=fields(v);output.projection=fields(P.project([v]))}catch(e){output.error=e.message.slice(0,80)}
      return output
    })))
    const cuts=await page.evaluate(async()=>{
      const M=globalThis.R14Mesh, S=globalThis.FTSection87
      const src=await M.load(),d=XR75.design(),parts=M.build(src,d.edits),index=S.create()
      let cases=0,reused=0,coordinates=0,fast=0,full=0
      function eq(a,b) {
        if (Object.is(a,b))return true
        return !!a && !!b && typeof a==='object' && typeof b==='object' &&
          Array.isArray(a)===Array.isArray(b) && Object.keys(a).length===Object.keys(b).length &&
          Object.keys(a).every(k=>Object.hasOwn(b,k)&&eq(a[k],b[k]))
      }
      function compare(list) {
        const start=performance.now(),a=index.update(list),middle=performance.now(),b=S.full(list)
        fast+=middle-start;full+=performance.now()-middle
        if (!eq(a.section,b)) throw Error('Section mismatch '+cases)
        cases++; coordinates+=4*b.segments.length
        return a.reused
      }
      compare(parts)
      for(const [i,p] of src.entries()) {
        const edit=parts.slice()
        edit[i]=M.apply(p,{...d.edits[p.id],move:[0,0,1]})
        if(compare(edit))reused++
        compare(parts)
      }
      for(const id of ['P51','P30','P33']) {
        const i=src.findIndex(p=>p.id===id),p=src[i],edit=parts.slice()
        edit[i]=M.apply(p,{...d.edits[id],move:[0,350.5-(p.minMm[1]+p.maxMm[1])/2,0]})
        if(compare(edit))throw Error('Missed new intersection')
        compare(parts)
      }
      return {cases,reused,coordinates,fast,full,triangles:parts.reduce((n,p)=>n+p.pos.length/9,0)}
    })
    log(width,'candidate cut on hosted XR',JSON.stringify(cuts))
    assert.equal(cuts.cases,199)
    assert.equal(cuts.reused,93)
    assert.equal(cuts.triangles,520842)
    if(!(await page.locator('#xrEquip75').isVisible()))await page.locator('#xrInspector75').click()
    await page.locator('#xrEquip75').click()
    await page.locator('#xrCargo75 [data-item="2"]').click()
    assert.equal(Number(await page.inputValue('#xrWeight75')),110)
    await page.fill('#xrWeight75','130')
    await page.locator('#xrSetMass75').click()
    assert.ok(await page.evaluate(()=>Math.abs(XR75.evidence().model.massKg-2.637567623355686)<1e-9))
    const undo=page.locator('#xrUndo75:visible, #xrMobileUndo:visible').first()
    await undo.click()
    assert.equal(await page.evaluate(()=>XR75.evidence().model.massKg),status.mass)
    for(const view of ['review','flight','design']){
      await page.evaluate(view=>XR75.go(view),view)
      await page.waitForTimeout(600)
      log(width,view,await page.evaluate(()=>[location.hash,document.title,document.documentElement.scrollWidth,innerWidth,document.body.innerText.replace(/\s+/g,' ').slice(0,180)]))
    }
    log(width,'guest mass edit and undo passed. JS errors',errors.length)
    assert.deepEqual(errors,[])
  } finally { await ctx.close() }
}
async function main() {
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  let failures=0
  try {
    for(const width of [1440,390]){
      try{ await check(browser,width) }
      catch(e){log(width,'FAILED',e.message.split('\n')[0].slice(0,150));failures++}
    }
    assert.equal(failures,0)
  }finally{await browser.close()}
}
main().catch(e=>{console.error('FT87 browser test failed',e.message.split('\n')[0]);process.exitCode=1})
