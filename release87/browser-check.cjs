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
    await page.addInitScript({path:path.join(root,'revision87.js')})
    await page.addInitScript({path:path.join(__dirname,'study87.js')})
    // Only this disposable browser sees the instrumented copy. No deployed
    // resource is written. Limit hooks to the observed solver build.
    await page.route('https://swort.org/r14-properties.js*', async route=>{
      const response=await route.fetch({maxRedirects:0})
      let code=await response.text()
      const digest=require('node:crypto').createHash('sha256').update(code).digest('hex')
      const markers=[['O','integrate'],['Q','strips'],['B','project']]
      log(width,'solver revision',digest,markers.map(([k])=>code.split('function '+k+'(').length-1))
      for (const [id,kind] of markers) {
        const signature='function '+id+'('
        if(code.split(signature).length!==2)continue
        code=code.replace(signature,'function '+id+'(...args){return globalThis.FTStudy87.kernel("'+kind+'",ft87'+id+',args)}function ft87'+id+'(')
      }
      await route.fulfill({response,body:code})
    })
    const response=await page.goto('https://swort.org/',{waitUntil:'domcontentloaded',timeout:60000})
    log(width,'hosted Home HTTP',response.status())
    assert.ok(response.ok())
    await page.locator('#openXR83').click()
    await page.waitForFunction(()=>globalThis.XR75?.evidence?.()?.model?.parts?.length===96,null,{timeout:20000})
    const status=await page.evaluate(()=>({
      count:XR75.evidence().model.parts.length,mass:XR75.evidence().model.massKg,
      holds:XR75.meshFindings()?.length,review87:!!document.getElementById('xrRev87'),
      mesh:!!globalThis.R14Mesh,properties:!!globalThis.R14Properties
    }))
    log(width,'hosted sample',JSON.stringify(status))
    assert.equal(status.count,96)
    assert.ok(Math.abs(status.mass-2.617567623355686)<1e-9,'Unexpected initial XR revision')
    const cuts=await page.evaluate(async()=>{
      const M=globalThis.R14Mesh, S=globalThis.FTSection87
      const src=await M.load(),d=XR75.design(),parts=M.build(src,d.edits),index=S.create()
      let cases=0,reused=0,coordinates=0,fast=0,full=0,fixed=0,study
      const pinned=S.create()
      function eq(a,b) {
        if (Object.is(a,b))return true
        return !!a && !!b && typeof a==='object' && typeof b==='object' &&
          Array.isArray(a)===Array.isArray(b) && Object.keys(a).length===Object.keys(b).length &&
          Object.keys(a).every(k=>Object.hasOwn(b,k)&&eq(a[k],b[k]))
      }
      function compare(list) {
        const start=performance.now(),a=index.update(list),middle=performance.now(),b=S.full(list)
        fast+=middle-start;full+=performance.now()-middle
        const delta=list===parts?[]:list.filter((p,i)=>p!==parts[i])
        const t=performance.now()
        const c=study?study.variant(delta):(study=pinned.prepare(parts))
        fixed+=performance.now()-t
        if (!eq(c.section,b)) throw Error('Independent variant mismatch '+cases)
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
      return {cases,reused,coordinates,fast,full,fixed,triangles:parts.reduce((n,p)=>n+p.pos.length/9,0)}
    })
    log(width,'candidate cut on hosted XR',JSON.stringify(cuts))
    assert.equal(cuts.cases,199)
    assert.equal(cuts.reused,93)
    assert.equal(cuts.triangles,520842)
    const study=await page.evaluate(async()=>{
      const M=R14Mesh,P=R14Properties,D=R14Dynamics,L=XRLink
      const src=await M.load(),d=XR75.design()
      const start=performance.now(),session=FTStudy87.create(src)
      const setup=performance.now()-start
      let prev, parts, plan
      function baseline(input,full) {
        const q=M.parse(input,src)
        const list=full||!prev?M.build(src,q.edits):src.map((p,i)=>
          JSON.stringify(q.edits[p.id])===JSON.stringify(prev.edits[p.id])?parts[i]:M.apply(p,q.edits[p.id]||{}))
        const model=P.compute(list,q.equipment,q)
        const dense=P.denseStations(model.wingStations),flight=D.properties(model)
        const next=L.plan(q,model,full?undefined:plan).calculate()
        if(!full){parts=list;prev=q;plan=next}
        return {model,dense,flight,linked:next.report}
      }
      const labels=['base','P23','P24','P32','P33','P34','P35','restore']
      const rows=[]
      let exact=0
      for(const [i,id] of labels.entries()) {
        const q=structuredClone(d)
        if(id.startsWith('P'))q.edits[id]={...q.edits[id],move:[0,0,1]}
        const input=M.stringify(q,src)
        let a,b,fast,old
        function candidate(){const t=performance.now(); a=session.run(input);fast=performance.now()-t}
        function current(){const t=performance.now(); b=baseline(input,false);old=performance.now()-t}
        if(i%2){candidate();current()}else{current();candidate()}
        const ref=baseline(input,true)
        exact+=FTRevision87.compare(a.data,ref).numbers
        FTRevision87.compare(b,ref)
        rows.push({id,old,fast,hits:a.hits,rebuilt:a.rebuilt})
        a.data.model.cgMm[0]=-1234
      }
      return {setup,exact,rows}
    })
    log(width,'shared comparison',JSON.stringify(study))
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
