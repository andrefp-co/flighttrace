"""Run the full local Studio XR integration review on two Chromium viewport sizes."""
import argparse,json,subprocess,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
script="""const app=require('./api/studio.cjs').create({offline:true})
app.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+app.address().port))"""
flags=['--no-sandbox','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--renderer-process-limit=2','--num-raster-threads=1','--disable-gpu-rasterization','--disable-background-networking']
def test(b,w,origin,opt):
 with tempfile.TemporaryDirectory() as folder:
  ctx=b.new_context(viewport={'width':w,'height':844},has_touch=w<500,is_mobile=w<500,device_scale_factor=1,service_workers='block')
  p=ctx.new_page()
  errors=[];external=[]
  p.set_default_timeout(95000)
  p.on('pageerror',lambda e:errors.append(str(e)[:200]))
  p.on('request',lambda r: external.append(r.url[:128]) if r.url.startswith('http') and not r.url.startswith(origin+'/') else None)
  p.on('crash',lambda _:print('Renderer exited',flush=True))
  if opt.mac:
   p.add_init_script("Object.defineProperty(navigator,'platform',{get:()=> 'MacIntel'})")
  try:
   p.goto(origin+'/#xr14',wait_until='domcontentloaded')
   p.wait_for_function('()=>globalThis.XR75?.evidence()?.model?.parts?.length===96')
   print('Loaded',w,p.title(),p.evaluate('R14Properties.cold88()'),flush=True)
   def mass():return p.evaluate("XR75.evidence().model.massKg")
   assert abs(mass()-2.617567623355686)<1e-9
   assert p.evaluate('R14Properties.cold88().staged')==105
   def result(kind='pass'):
    p.wait_for_selector('#xrStatus89[data-status="'+kind+'"],#xrStatus89[data-status="hold"]')
    status=p.locator('#xrStatus89')
    print(w,status.inner_text(),flush=True)
    assert status.get_attribute('data-status')==kind
    return status.inner_text()
   def review(kind):
    p.click('#xrReview75')
    p.wait_for_selector('#xrCheck87')
    assert 'XR-AHE-1' in p.title(), p.title()
    receipt=p.locator('#xrGeometry88')
    assert receipt.get_attribute('data-status')=='pass'
    n=int(receipt.get_attribute('data-rescanned')); reused=int(receipt.get_attribute('data-reused'))
    assert n+reused==520842 and n=={'baseline':520842,'mass':0,'geometry':19038}[kind]
    if kind=='geometry':
     assert 'P26' in receipt.inner_text() and receipt.get_attribute('data-section-changed')=='true'
    assert p.locator('#xrRoute90').count()==1
    p.click('#xrCheck87')
    p.wait_for_selector('#xrAudit87[data-status="match"]')
    print(w,kind,p.locator('#xrAudit87').inner_text(),flush=True)
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    p.click('#xrBound92')
    interval=result()
    assert 'Mean downward displacement 0.356384 to 0.469424 mm' in interval
    assert '2 × 2 mm pad' in interval and 'Stress and flight remain on hold' in interval
    assert p.locator('#xrHistory91').is_hidden()
    assert p.evaluate('''()=>{
      const panel=document.querySelector('.ftReview .ftControls')
      const controls=[...panel.querySelectorAll('.ftButtons button:not([hidden])')]
      const box=panel.getBoundingClientRect()
      return document.documentElement.scrollWidth<=innerWidth+1 &&
        controls.length===6 && [...controls,panel.querySelector('output')].every(el=>{
          const rect=el.getBoundingClientRect()
          return rect.left>=box.left-1&&rect.right<=box.right+1&&el.scrollWidth<=el.clientWidth+1&&
            el.scrollHeight<=el.clientHeight+1&&rect.width>0&&rect.height>0
        })
    }''')
    if kind=='baseline' and opt.shots:
     p.locator('#xrStatus89').scroll_into_view_if_needed()
     p.screenshot(path=str(opt.shots/f'bound-{w}.png'))
    if kind!='mass':
     if kind=='baseline':
      p.click('#xrVolume89')
      p.click('#xrStop89')
      assert 'Cancel' in result('hold')
     p.click('#xrVolume89')
     text=result()
     assert ('446,328 reused' if kind=='geometry' else '458,856 tetrahedra') in text
     p.click('#xrBar90')
     assert 'conforming tetrahedra' in result()
     p.click('#xrSurvey90')
     assert '32 stations' in result()
     p.click('#xrSurvey90')
     assert 'Verified survey reused' in result()
     if kind=='baseline' and opt.shots:
      p.screenshot(path=str(opt.shots/f'review-{w}.png'))
     p.click('#xrMesh91')
     assert 'Last change 0.340%' in result()
     assert p.locator('#xrHistory91 tr').count()==5
     assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
     p.click('#xrMesh91')
     assert 'Reused verified mesh' in result()
     if opt.shots and kind=='baseline':
      p.locator('#xrHistory91').scroll_into_view_if_needed()
      p.screenshot(path=str(opt.shots/f'mesh-{w}.png'))
     if opt.section:
      p.click('#xrAdapt89')
      assert ('3648 vertices' if kind=='geometry' else '3650 vertices') in result()
     with p.expect_download() as action:
      p.click('#xrSend89')
     file=Path(folder)/'receipt.json'
     action.value.save_as(str(file))
     raw=file.read_text()
     assert len(raw)<512
     p.set_input_files('#xrInput89',str(file))
     p.wait_for_function("()=>document.querySelector('#xrStatus89').textContent.includes('reproduced') || document.querySelector('#xrStatus89').dataset.status==='hold'")
     assert 'Matches this design' in result()
     original=mass()
     file.write_text(raw.replace('"proof":"','"proof":"0'))
     p.set_input_files('#xrInput89',str(file))
     result('hold')
     assert mass()==original
    p.click('#xrDesign75')
   review('baseline')
   if not p.locator('#xrEquip75').is_visible():p.click('#xrInspector75')
   p.click('#xrEquip75');p.click('#xrCargo75 [data-item="2"]');p.fill('#xrWeight75','130');p.click('#xrSetMass75')
   assert abs(mass()-2.637567623355686)<1e-9
   review('mass')
   p.locator('#xrUndo75:visible, #xrMobileUndo:visible').first.click()
   assert abs(mass()-2.617567623355686)<1e-9
   if not p.locator('#xrPart75').is_visible():p.click('#xrInspector75')
   p.click('#xrPart75');p.select_option('#xrSelect','P26');p.fill('#xrMove2','1');p.click('#xrApply')
   review('geometry')
   p.click('#xrFly')
   p.wait_for_selector('#xpDisplay88',state='attached')
   assert p.locator('#xpDisplay88').input_value()=='auto'
   print(w,p.locator('#xpPower89').text_content(),flush=True)
   if not p.locator('#xpBaseline').is_visible():p.click('#xpPanel')
   p.click('#xpBaseline')
   p.wait_for_function("()=>+document.querySelector('#xpSeek').max===1200 && !document.querySelector('#xpStep').disabled")
   base=p.evaluate('JSON.stringify(XR75.evidence().run)')
   assert json.loads(base)['samples']==1201
   p.evaluate("()=>{const s=document.querySelector('#xpSeek');s.value=829;s.dispatchEvent(new Event('input',{bubbles:true}))}")
   p.click('#xpFork91')
   assert '29 rechecked' in p.inner_text('#xpHint91')
   p.evaluate("()=>{const s=document.querySelector('#xpLever');s.value=14;s.dispatchEvent(new Event('input',{bubbles:true}))}")
   p.click('#xpStep')
   assert p.evaluate('XR75.evidence().run.samples')==840
   if opt.shots:p.screenshot(path=str(opt.shots/f'pilot-{w}.png'))
   p.click('#xpUndo91')
   assert p.evaluate('JSON.stringify(XR75.evidence().run)')==base
   print(w,'P26 revision. Fork at 829, 29 bridge steps, throttle change, 839, 1201 original samples restored',flush=True)
   p.click('#xrDesign75')
   assert not errors and not external,(errors,external)
   print('PASS',w,flush=True)
  finally:
   if errors:print(errors,flush=True)
   ctx.close()
if __name__=='__main__':
 cmd=argparse.ArgumentParser()
 cmd.add_argument('--chromium');cmd.add_argument('--mac',action='store_true')
 cmd.add_argument('--shots',type=Path)
 cmd.add_argument('--section',action='store_true')
 cmd.add_argument('--width',type=int,nargs='+',default=[1440,390])
 opt=cmd.parse_args()
 proc=subprocess.Popen(['node','-e',script],cwd=root,stdout=subprocess.PIPE,text=True)
 try:
  origin=proc.stdout.readline().strip()
  with sync_playwright() as pw:
   for w in opt.width:
    b=pw.chromium.launch(executable_path=opt.chromium,headless=True,args=flags)
    try:test(b,w,origin,opt)
    finally:b.close()
 finally:proc.terminate();proc.wait()
