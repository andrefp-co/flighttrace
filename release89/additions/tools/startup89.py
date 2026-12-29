"""Compare complete Chromium navigation to the first XR review in fresh contexts.
No prefetch, screenshots, taps, downloads or peer checks in the timed section.
"""
import argparse,statistics
from review89 import root,script,subprocess,flags,sync_playwright,json
from time import monotonic
def trial(b,origin,fast,width):
 c=b.new_context(viewport={'width':width,'height':844},has_touch=width<500,is_mobile=width<500,service_workers='block')
 try:
  p=c.new_page()
  p.set_default_timeout(100000)
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)[:140]))
  p.add_init_script("""
  performance.setResourceTimingBufferSize(4000)
  Object.defineProperty(navigator,'platform',{get:()=> 'MacIntel'})
  window.SWORT_CONTINUUM={enabled: FAST}
  let entered=false
  const scan=setInterval(()=>{
    if(!entered && document.querySelector('#xrReview75') && globalThis.XR75?.evidence()?.model?.parts?.length===96){
      entered=true
      window.ready89=performance.now()
      document.querySelector('#xrReview75').click()
    }
    if(entered && document.querySelector('#xrGeometry88[data-status=pass]')){
      window.end89=performance.now()
      clearInterval(scan)
    }
  },10)
  """.replace('FAST',json.dumps(fast)))
  p.goto(origin+'/#xr14',wait_until='domcontentloaded')
  p.wait_for_function('()=>!!window.end89')
  data=p.evaluate('''()=>({ready:ready89,review:end89,fast:SWORT_CONTINUUM.enabled,
    seed:R14Properties.cold88().staged,
    massKg:XR75.evidence().model.massKg,
    indexed:!!performance.getEntriesByType("resource").find(r=>r.name.includes("xr89.bin"))})''')
  assert data['fast']==fast and data['indexed']==fast and data['seed']==(105 if fast else 0),data
  assert abs(data['massKg']-2.617567623355686)<1e-9
  p.evaluate("document.getElementById('xrCheck87').click()")
  p.wait_for_selector('#xrAudit87[data-status="match"]')
  assert '11,320' in p.locator('#xrAudit87').inner_text()
  assert not errors,errors
  return data
 finally:c.close()
if __name__=='__main__':
 cmd=argparse.ArgumentParser()
 cmd.add_argument('--chromium')
 cmd.add_argument('--width',type=int,default=1440)
 cmd.add_argument('--rounds',type=int,default=6)
 opt=cmd.parse_args()
 assert 2<=opt.rounds<=24
 proc=subprocess.Popen(['node','-e',script],cwd=root,stdout=subprocess.PIPE,text=True)
 try:
  origin=proc.stdout.readline().strip()
  with sync_playwright() as pw:
   observations=[]
   for i in range(opt.rounds):
    for fast in ([False,True] if i%2==0 else [True,False]):
     # New browser process, new guest profile. OS file cache can remain warm.
     b=pw.chromium.launch(executable_path=opt.chromium,headless=True,args=flags)
     try:
      v=trial(b,origin,fast,opt.width)
      v['round']=i+1
      observations.append(v)
      print(v,file=__import__('sys').stderr,flush=True)
     finally:b.close()
  stats={}
  for name in ['ready','review']:
   direct,fast=([r[name] for r in observations if r['fast']==v] for v in [False,True])
   a,b=statistics.median(direct),statistics.median(fast)
   stats[name]={'directMs':a,'fastMs':b,'ratio':a/b,'wins':sum(x>y for x,y in zip(direct,fast))}
  print(json.dumps({'width':opt.width,'stats':stats,'samples':observations},indent=2))
 finally:proc.terminate();proc.wait()
