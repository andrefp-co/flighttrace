"""Measure XR display work on a local engineering build with Playwright and Chromium.
Run python3 tools/check-display88.py path/to/FlightTrace-87 path/to/FlightTrace-88
No uploads. Tests compare actual browser draw requests. No power or thermometry claims.
"""
import argparse
from contextlib import contextmanager
import subprocess
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

@contextmanager
def local(folder):
    script = """
      const server = require('./api/studio.cjs').create({offline:true})
      server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port))
    """
    process=subprocess.Popen(['node','-e',script],cwd=str(folder),stdout=subprocess.PIPE,text=True)
    try:
        yield process.stdout.readline().strip()
    finally:
        process.terminate()
        process.wait(timeout=5)

BOOT = """
  const measure = window.m88 = { raw: 0, scene: 0, pixels: 0, hud: 0, cad: 0, cadPixels: 0, callbacks: {}, samples: [] }
  const gl=WebGL2RenderingContext.prototype
  const old=gl.viewport
  gl.viewport=function(x,y,w,h){
    if(this.canvas.id==='xpWorld'){
      measure.scene++; measure.pixels+=w*h
    }
    if(this.canvas.id==='xrCanvas'){
      measure.cad++; measure.cadPixels+=w*h
    }
    return old.call(this,x,y,w,h)
  }
  const clear=CanvasRenderingContext2D.prototype.clearRect
  CanvasRenderingContext2D.prototype.clearRect=function(...args){
    if(this.canvas.id==='xpInstruments')measure.hud+=this.canvas.width*this.canvas.height
    return clear.apply(this,args)
  }
  const request=window.requestAnimationFrame
  const cancel=window.cancelAnimationFrame
  let tId=-100, ticks=new Map()
  window.requestAnimationFrame=function(fn){
    if(measure.override && fn.name==='tick'){ticks.set(--tId,fn);return tId}
    return request.call(this,time=>{
      measure.raw++; measure.callbacks[fn.name]=(measure.callbacks[fn.name]||0)+1
      return fn(time)
    })
  }
  window.cancelAnimationFrame=function(id){
    if(ticks.delete(id))return
    return cancel.call(this,id)
  }
  measure.tick=t=>{
    if(ticks.size!==1)throw Error('expected exactly one flight callback, found '+ticks.size)
    const jobs=Array.from(ticks.values())
    ticks.clear()
    jobs.forEach(f=>f(t))
  }
  measure.clear=()=>{
    for(const k of ['raw','scene','pixels','hud','cad','cadPixels'])measure[k]=0
    measure.callbacks={}
  }
"""

def test(browser,root,width=1440,diagnose=False):
    with local(root) as origin:
        c=browser.new_context(viewport={'width':width,'height':844 if width<600 else 900},
                              is_mobile=width<600,has_touch=width<600,device_scale_factor=2,service_workers='block')
        c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((origin+'/','data:','blob:')) else r.abort())
        c.add_init_script(BOOT)
        p=c.new_page()
        p.set_default_timeout(90000)
        errors=[]
        p.on('pageerror',lambda e: errors.append(str(e)))
        try:
            p.goto(origin+'/#xr14')
            p.wait_for_function('()=>globalThis.XR75?.evidence()?.model?.parts?.length===96')
            p.wait_for_selector('#xrCanvas')
            src=p.evaluate('R14Mesh.sourceHash')
            assert src=='67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f'
            p.wait_for_timeout(950)
            p.evaluate("m88.clear()")
            p.wait_for_timeout(1800)
            idle=p.evaluate("({callbacks:m88.callbacks,cad:m88.cad})")
            if diagnose:
                print('Idle',root,idle,flush=True)
            p.evaluate("""()=>{
              const orig=R14Dynamics.create
              globalThis.R14Dynamics={...R14Dynamics,create(...args){
                const sim=orig(...args)
                const step=sim.step
                sim.step=(...args)=>{
                  const result=step(...args)
                  m88.samples.push(result)
                  return result
                }
                return sim
              }}
            }""")
            p.locator('#xrFly').click()
            p.wait_for_selector('#xpPlay')
            p.wait_for_timeout(1100)
            assert p.locator('#xpState').inner_text()=='Ready',p.locator('#xpAlert').inner_text()
            assert p.evaluate("m88.scene>0"),'No WebGL scene'
            p.evaluate("m88.clear()")
            p.wait_for_timeout(1100)
            paused=p.evaluate("({callbacks:m88.callbacks,scene:m88.scene})")
            if diagnose: print('Paused',root,paused,flush=True)
            modern=bool(p.locator('#xpDisplay88').count())
            if modern:
                assert not idle['callbacks'].get('loop') and not paused['callbacks'].get('loop')
                assert p.locator('#xpDisplay88').input_value()=='30'
                assert not p.evaluate("!![...document.querySelectorAll('.xpAside,.xpBlock,.xpScroll')].find(e=>e.clientWidth && e.scrollWidth-e.clientWidth>2)")
            animate="""()=>{
              m88.override=true
              m88.clear()
              m88.samples=[]
              document.querySelector('#xpPlay').click()
              const t=performance.now()
              for(let i=0;i<=120;++i)m88.tick(1000+1000*i/60)
              const gl=document.querySelector('#xpWorld').getContext('webgl2')
              gl.finish()
              const row = {frames:m88.scene,bufferPixels:m88.pixels,hudPixels:m88.hud,
                steps:m88.samples.length, elapsedMs:performance.now()-t, err:gl.getError()}
              document.querySelector('#xpPlay').click()
              row.pausedPixels=gl.canvas.width*gl.canvas.height
              return row
            }"""
            metrics=p.evaluate(animate)
            if diagnose:print('Animation',root,metrics,flush=True)
            assert metrics['err']==0 and metrics['steps']==200 and metrics['frames']==(60 if modern else 120)
            assert idle['cad']==paused['scene']==0
            samples=p.evaluate('m88.samples')
            out={'viewport':width,'idle':idle,'paused':paused,'animation':metrics}
            if modern:
                p.evaluate("document.querySelector('#xpReset').click()")
                p.locator('#xpDisplay88').select_option('20',force=True)
                low=p.evaluate(animate)
                if diagnose:print('Low',root,low,flush=True)
                assert low['frames']==40 and low['err']==0 and low['pausedPixels']==metrics['pausedPixels']
                assert p.evaluate('m88.samples')==samples
                out['lowPower']=low
                # Trigger visibility handlers with an active playback callback.
                hidden=p.evaluate("""()=>{
                  const el=document.querySelector('#xpPlay')
                  el.click()
                  m88.clear()
                  Object.defineProperty(document,'hidden',{configurable:true,value:true})
                  document.dispatchEvent(new Event('visibilitychange'))
                  let cancelled=false
                  try{m88.tick(4000)}catch(e){cancelled=e.message.includes('found 0')}
                  const status=document.querySelector('#xpState').textContent
                  const hiddenFrames=m88.scene
                  delete document.hidden
                  document.dispatchEvent(new Event('visibilitychange'))
                  return {status,cancelled,hiddenFrames}
                }""")
                assert hidden=={'status':'Paused','cancelled':True,'hiddenFrames':0},hidden
                out['hidden']=hidden
            assert not errors,errors
            return out,samples
        except Exception:
            print(p.title(),p.evaluate('document.body.innerText.slice(0,300)'), errors)
            raise
        finally:
            c.close()

if __name__=='__main__':
    cmd=argparse.ArgumentParser()
    cmd.add_argument('paths',type=Path,nargs='+')
    cmd.add_argument('--width',type=int,default=1440)
    cmd.add_argument('--browser',default='/usr/bin/chromium')
    cmd.add_argument('--diagnose',action='store_true')
    args=cmd.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.browser,args=['--enable-unsafe-swiftshader','--no-sandbox'])
        results=[]
        for i,path in enumerate(args.paths):
            output,samples=test(browser,path.resolve(),args.width,diagnose=args.diagnose)
            if i==0:base=samples
            else:
                assert samples==base
                assert output['animation']['pausedPixels']==results[0]['animation']['pausedPixels']
            results.append(output)
        print(json.dumps(results,indent=2))
        browser.close()
