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
    extra=(folder/'worker.js').read_text()
    import json
    deltas=json.loads((target/'survey-xr113.json').read_text())['cfg']['deltas']
    if len(deltas)!=286:raise ValueError('Expected XR113 native mass ledger')
    extra=extra.replace('__DELTAS__',json.dumps(deltas,separators=(',',':')))
    for marker,src in [('__CURVE__','curve.json')]:
        if extra.count(marker)!=1:raise ValueError(marker)
        extra=extra.replace(marker,(folder/src).read_text())
    (vehicle/'twin115.js').write_text(base+'\n'+extra)
