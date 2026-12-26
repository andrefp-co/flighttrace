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
    const response=await page.goto('https://swort.org/studio#xr14',{waitUntil:'domcontentloaded',timeout:60000})
    log(width,'hosted Studio HTTP',response.status())
    assert.ok(response.ok())
    await page.waitForTimeout(3000)
    const detail=()=>page.evaluate(()=>({
      path:location.pathname,title:document.title,text:document.body.innerText.trim().replace(/\s+/g,' ').slice(0,380),
      sample:Object.keys(globalThis.XR75||{}),mesh:!!globalThis.R14Mesh,props:Object.keys(globalThis.R14Properties||{}),
      choices:[...document.querySelectorAll('a,button')].filter(e=>e.getClientRects().length && /guest|incognito|XR|aircraft|studio|without|sample/i.test(e.textContent)).slice(0,14).map(e=>[e.id,e.innerText.trim().slice(0,38)])
    }))
    const before=await detail()
    log(width,'guest page',JSON.stringify(before),errors)
    if(!before.mesh && !before.sample.length){
      const nav=()=>page.evaluate(()=>({
        title:document.title,
        links:[...new Set([...document.links].map(e=>e.getAttribute("href")?.split('?')[0]).filter(n=>n&&n.length<100&&!n.startsWith('mailto:')))].slice(0,65),
        scripts:[...document.scripts].map(e=>e.src?new URL(e.src).pathname:'inline').slice(-45),
        sample:[...document.querySelectorAll("a,button")].filter(e=>/\bxr|ahe-1|sample project|example|demo/i.test(e.innerText)).slice(0,14).map(e=>[e.id,e.innerText.trim().slice(0,35)]),
        version:document.body.innerText.match(/\b(8[0-9]|7[0-9])\.\d+\b/g)?.slice(0,5)
      }))
      log(width,'studio links',JSON.stringify(await nav()))
      await page.goto('https://swort.org/#xr14',{waitUntil:'domcontentloaded'})
      await page.waitForTimeout(2400)
      log(width,'home links',JSON.stringify(await nav()))
      log(width,'home',JSON.stringify(await detail()))
    }
    const guest=page.locator('a:visible, button:visible').filter({hasText:/^\s*(continue as guest|continue without signing in|use as guest|try as guest|open as guest|incognito|continue in incognito)/i}).first()
    if(await guest.isVisible()){await guest.click();await page.waitForTimeout(1500);log(width,'after guest',JSON.stringify(await detail()))}
    await page.waitForFunction(()=>globalThis.XR75?.evidence()?.model?.parts?.length===96,null,{timeout:12000})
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
      let cases=0,reused=0,coordinates=0
      function eq(a,b) {
        if (Object.is(a,b))return true
        return !!a && !!b && typeof a==='object' && typeof b==='object' &&
          Array.isArray(a)===Array.isArray(b) && Object.keys(a).length===Object.keys(b).length &&
          Object.keys(a).every(k=>Object.hasOwn(b,k)&&eq(a[k],b[k]))
      }
      function compare(list) {
        const a=index.update(list),b=S.full(list)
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
      return {cases,reused,coordinates,triangles:parts.reduce((n,p)=>n+p.pos.length/9,0)}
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
