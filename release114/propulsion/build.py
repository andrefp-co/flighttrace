from pathlib import Path
def generate(folder,target):
    folder=Path(folder)
    vehicle=target/'xr/r23'
    base=(vehicle/'trial-power113.js').read_text()
    pitch='const pitchAim=clip(gammaCmd+interp(\'alpha\')+.68*err+.55*(gammaCmd-gam),-3,12.5)'
    if pitch not in base:raise ValueError('Unknown XR113 control schedule')
    base=base.replace(pitch,pitch.replace(',-3,12.5)',", -3,phase==='Climb'?Math.min(18,13.3+gam):12.5)"),1)
    # Add climb-path error feedback smoothly as the trim angle approaches 13.1 degrees.
    cmd="const cmdV=interp('command')+.105*err+.032*integral"
    if cmd not in base:raise ValueError('Unknown speed feedback')
    base=base.replace(cmd,cmd+"+(phase==='Climb'?.09*clip((fly.alpha-12.9)/.2,0,1)*clip(gammaCmd-gam,-.25,2):0)",1)
    # Generate the two thermal profiles from the same pinned reference dynamics.
    def swap(old,new,n=1):
        nonlocal base
        if base.count(old)<n:raise ValueError('Missing 113 kernel hook '+old[:60])
        base=base.replace(old,new,n)
    # Match landing trim and dynamic forces at the brake location.
    swap('gearD*((gearZ+m.wing[2])*cos(a)-m.wing[0]*sin(a))','(gearD*((gearZ+m.wing[2])*cos(a)-m.wing[0]*sin(a))+q*(b.brakeMomentX||0)*sin(a))')
    swap('const beginning=trim(b,speed,climb,5)','const area116=0.004, brakeZ116=(30-b.a.cgMm[2])/1000, brakeX116=(b.a.cgMm[0]-685)/1000\n const landing116={...b,gearA:b.gearA+area116,gearZ:(b.gearA*b.gearZ+area116*brakeZ116)/(b.gearA+area116),brakeMomentX:area116*brakeX116}\n const beginning=trim(b,speed,climb,5)')
    swap('final=trim(b,speed,-approach,5)','final=trim(landing116,speed,-approach,5)')
    swap('trim(fixed?feed:b,approachV,0,altitude)','trim(fixed?feed:landing116,approachV,0,altitude)')
    swap('trim(fixed?feed:b,approachV,-approach,5)','trim(fixed?feed:landing116,approachV,-approach,5)')
    swap('const extra=.5*rho(H,m.airC107)*A*A*b.gearA','const deflect116=events.Prep108?clip((t+stage-events.Prep108.t_s)/0.9,0,1):0\n  const q116=.5*rho(H,m.airC107)*A*A, gearD116=q116*b.gearA,brakeD116=q116*area116*deflect116*deflect116*(3-2*deflect116)\n  const extra=gearD116+brakeD116')
    swap('extra*b.gearZ*cos(fm.alpha)','gearD116*b.gearZ*cos(fm.alpha)+brakeD116*(brakeZ116*cos(fm.alpha)+brakeX116*sin(fm.alpha))')
    swap("phase==='Climb'?Math.min(18,13.3+gam):12.5","phase==='Climb'?Math.min(18,13.54+gam):(hold109>0&&phase==='Level'&&!events.Prep108)?Math.min(18,13.69+gam):12.5")
    swap("phase==='Climb'?.09*clip((fly.alpha-12.9)/.2,0,1)*clip(gammaCmd-gam,-.25,2):0","phase==='Climb'?clip((fly.alpha-12.9)/.2,0,1)*(0.09*clip(gammaCmd-gam,-.25,2)+0*clip(err,-.05,.55)):0")
    swap("const __heat107=(function evaporator(opt){","let rhStudy=0, observation=null, __heat107\nfunction createThermalStudy(opt){")
    swap('})({"capacity":','}\nconst studyPack={"capacity":')
    swap('"conditioned":true});','"conditioned":true}\n__heat107=createThermalStudy(studyPack)')
    rho='1.225*288.15/(273.15+airC)*(1-.0065*h/288.15)**5.25588'
    swap(rho,rho+'*(1-.378*rhStudy*15746/101265)',2)
    swap('__heat107.start(b.pack.ambient)','(b.ground?.preC??__heat107.start(b.pack.ambient))',3)
    swap('b.initialUsed,startTemp_C,...__heat107.init(startTemp_C,b.pack.ambient),0,0','b.initialUsed,startTemp_C,b.ground?.preWall??b.pack.ambient,0,0,0,0')
    # Preserve 400 Hz on departure, approach, landing and all short flights.
    swap('const {dt=.0025,speed=16','const {dt:baseDt=.0025,speed=16')
    swap('const b=options.model||build(options), {a,m,wheels,gear,supply}=b','let dt=baseDt;const b=options.model||build(options), {a,m,wheels,gear,supply}=b')
    swap('for(;i<=Math.round(peakTime/dt);i++){\n  t=i*dt',
        'for(;i<=Math.round(peakTime/baseDt);){\n  t=i*baseDt\n  const mult=phase==="Level"&&t-ta>=10&&t-ta<hold109-2?8:1\n  dt=baseDt*mult')
    swap('  prior=phase\n  if(end)break','  if(observation)observation(t,phase,dt,d,end,events);i+=mult\n  prior=phase\n  if(end)break')
    extra=(folder/'worker.js').read_text()
    import json
    deltas=json.loads((target/'survey-xr113.json').read_text())['cfg']['deltas']
    if len(deltas)!=286:raise ValueError('Expected XR113 native mass ledger')
    extra=extra.replace('__DELTAS__',json.dumps(deltas,separators=(',',':')))
    for marker,src in [('__CURVE__','curve.json')]:
        if extra.count(marker)!=1:raise ValueError(marker)
        extra=extra.replace(marker,(folder/src).read_text())
    (vehicle/'twin115.js').write_text(base+'\n'+extra)
