"""Measure XR display work on a local engineering build with Playwright and Chromium.
Run python3 tools/check-display91.py path/to/FlightTrace-90 path/to/FlightTrace-91
A simulated Mac platform hint and mocked thermal categories are used. No uploads. Tests compare actual browser draw requests. No power or thermometry claims.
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

def load_core(c,p,origin,root):
    # Isolate the actual XR model, solver, battery, CAD and flight renderers
    # from unrelated workspaces on memory-constrained CI hosts.
    scripts=['r14-parametric.js','r14-mesh.js','r14-properties.js','continuum-trace.js',
             'data/r14-site76.js','r14-environment.js','r14-dynamics.js','r14-cadview.js',
             'r14-world.js','linked.js','r14-pilot.js']
    if (root/'replay91.js').exists(): scripts.append('replay91.js')
    if (root/'power89.js').exists(): scripts.append('power89.js')
    html="""<!doctype html><html><head><meta charset="utf-8">
      <meta name="local-engine" content="1">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <link rel="stylesheet" href="r14-pilot.css"><style>
        :root{--suite-sans:sans-serif;--suite-mono:monospace}
        body{margin:0} #xrPilot,#model{width:100vw;height:100vh}
        #xrCanvas{width:100%;height:100%}#xrFly{position:absolute;z-index:1;left:5px;top:5px}
      </style></head><body><div id="model"><button id="xrFly">Fly</button>
      <canvas id="xrCanvas"></canvas></div><div id="xrPilot" hidden></div>
    """ + ''.join('<script src="'+s+'"></script>' for s in scripts) + '</body></html>'
    c.route(origin+'/',lambda r:r.fulfill(body=html,content_type='text/html'))
    p.goto(origin+'/',wait_until='domcontentloaded')
    parts=p.evaluate("""async()=>{
      const sources=await R14Mesh.load()
      if (R14Mesh.isIndexed89 && !R14Mesh.isIndexed89(sources)) throw Error('Indexed source not used')
      const recipe={edits:R14Mesh.repairedEdits(sources),equipment:R14Properties.defaults(),name:'XR-AHE-1'}
      const parts=R14Mesh.build(sources,recipe.edits)
      const model=R14Properties.compute(parts,recipe.equipment,recipe)
      const cad=R14CadView.create(document.querySelector('#xrCanvas'))
      cad.set(parts)
      document.querySelector('#xrFly').onclick=()=>{
        document.querySelector('#model').hidden=true
        const host=document.querySelector('#xrPilot')
        host.hidden=false
        window.flight=R14Pilot.create(host,{
          parts,model,powerPack:XRLink.defaults(),revision:'XR',
          batteryMassG:recipe.equipment.find(e=>e.id==='battery')?.massG
        })
      }
      return model.parts.length
    }""")
    assert parts==96,parts

def test(browser,root,width=1440,diagnose=False,core=False):
    with local(root) as origin:
        c=browser.new_context(viewport={'width':width,'height':844 if width<600 else 900},
                              is_mobile=width<600,has_touch=width<600,device_scale_factor=2,service_workers='block')
        c.route('**/*',lambda r:r.continue_() if r.request.url.startswith((origin+'/','data:','blob:')) else r.abort())
        c.add_init_script(BOOT)
        c.add_init_script("Object.defineProperty(navigator,'platform',{value:'MacIntel'})")
        p=c.new_page()
        p.set_default_timeout(90000)
        errors=[]
        p.on('pageerror',lambda e: errors.append(str(e)))
        if diagnose:
            p.on('console',lambda msg:print(msg.type,msg.text[:120],flush=True) if msg.type in ('error','warning') else None)
            p.on('crash',lambda *args:print('Renderer crash',root,width,flush=True))
        try:
            if core: load_core(c,p,origin,root)
            else:
                p.goto(origin+"/#xr14",wait_until="domcontentloaded")
                p.wait_for_function('()=>globalThis.XR75?.evidence()?.model?.parts?.length===96',polling=300)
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
            adaptive=bool(p.locator('#xpPower89').count())
            if modern:
                assert not idle['callbacks'].get('loop') and not paused['callbacks'].get('loop')
                assert p.locator('#xpDisplay88').input_value()==('auto' if adaptive else '30')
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
            assert metrics['err']==0 and metrics['steps']==200 and metrics['frames']==(30 if (root/'replay91.js').exists() else 40 if adaptive else 60 if modern else 120)
            assert idle['cad']==paused['scene']==0
            samples=p.evaluate('m88.samples')
            out={'viewport':width,'xrOnly':core,'idle':idle,'paused':paused,'animation':metrics}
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
            if adaptive:
                # Inspect the real local route before the fixture intercepts pressure.
                probe=p.evaluate("""async()=>{
                  const response=await fetch('/engine/thermal89')
                  if (!response.ok) throw Error('Probe '+response.status)
                  return response.json()
                }""")
                assert probe['level'] in ['unknown','nominal','fair','serious','critical'],probe
                p.evaluate('''()=>{
                   const now=performance.now.bind(performance)
                   let offset=0
                   window.advanceProbe=async()=>{
                     offset+=5100
                     return await FTPower89.refresh()
                   }
                   performance.now=()=>now()+offset
                   document.querySelector('#xpPlay').click()
                }''')
                signal={'level':'serious','lowPower':False}
                c.route('**/engine/thermal89',lambda r:r.fulfill(json=signal))
                held=p.evaluate('advanceProbe()')
                assert held['held'] and held['fps']==0,held
                assert p.locator('#xpPlay').is_disabled()
                assert p.locator('#xpStep').is_disabled()
                assert p.evaluate('''()=>{try{m88.tick(4000)}catch(e){return e.message.includes('found 0')}}''')
                signal['level']='nominal'
                for hold in (True,True,False):
                    assert p.evaluate('advanceProbe()')['held']==hold
                assert p.locator('#xpState').inner_text()=='Paused'
                assert not p.locator('#xpPlay').is_disabled()
                out['thermalFixture']={'paused':True,'manualRestartRequired':True}
            if modern:
                p.evaluate("""()=>{
                  document.querySelector('#xpReset').click()
                  m88.samples=[]
                  document.querySelector('#xpBaseline').click()
                }""")
                p.wait_for_function('()=>m88.samples.length>=1200')
                assert p.evaluate('m88.samples.slice(0,200)')==samples
                out['trimSteps']=p.evaluate('m88.samples.length')
                assert out['trimSteps']==1200
                # Retain all trim state values for exact comparison between builds.
                trim=p.evaluate('''()=>JSON.stringify(m88.samples,(_,v)=>{
                  if(typeof v==='number' && !Number.isFinite(v))throw Error('Non-finite state')
                  return Object.is(v,-0)?'__negative_zero__':v
                })''')
                samples=(samples,trim)
            out['mode']='automatic' if adaptive else 'balanced' if modern else 'legacy'
            out['parts']=96
            out['source']=src
            assert not errors,errors
            return out,samples
        except Exception:
            print('Errors',errors)
            raise
        finally:
            c.close()

if __name__=='__main__':
    cmd=argparse.ArgumentParser()
    cmd.add_argument('paths',type=Path,nargs='+')
    cmd.add_argument('--width',type=int,default=1440)
    cmd.add_argument('--browser',default='/usr/bin/chromium')
    cmd.add_argument('--diagnose',action='store_true')
    cmd.add_argument('--core',action='store_true',help='Run the 96-part XR alone without unrelated workspaces')
    args=cmd.parse_args()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=args.browser,args=['--no-zygote','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage','--num-raster-threads=1','--renderer-process-limit=2'])
        results=[]
        for i,path in enumerate(args.paths):
            output,samples=test(browser,path.resolve(),args.width,diagnose=args.diagnose,core=args.core)
            if i==0:base=samples
            else:
                assert samples==base
                assert output['animation']['pausedPixels']==results[0]['animation']['pausedPixels']
            results.append(output)
        print(json.dumps(results,indent=2))
        browser.close()
