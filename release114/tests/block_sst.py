"""Reproduce a three-level, paired-height FlightTrace grid study.

Export the default 200 x 200 x 100 mm block at n=10, 18 m/s and default
properties from the Flow SST panel. Use only your own trusted local export.
Run python3 block_sst.py FlightTrace-SST.zip NEW_DIRECTORY with v1912.
"""
from pathlib import Path
from zipfile import ZipFile
import subprocess,json,re,sys,hashlib

names = ('cad6','modified','cad8','actual')
extended = ('cad6','modified','cad8','edited8','actual','edited10')
def fingerprint(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def prepare(case,z,name):
    # The block study adjusts the mesh and solution write interval explicitly.
    meta=json.loads(z.read('FlightTrace.json'))
    assert meta['conditions']==dict(axis='+X',speed=18,rho=1.225,nu=.000015,intensity=.01,model='kOmegaSST',n=10)
    assert meta['files']['constant/triSurface/part.stl']=='53d7d0ba573ac2f9811e72f44924f44d2d92109ba9bd26a14950d62d19349ae7'
    case.mkdir(parents=True,exist_ok=False)
    for file,expected in meta['files'].items():
        dest=case/file
        if not dest.resolve().is_relative_to(case.resolve()):raise ValueError('Input path leaves study directory')
        dest.parent.mkdir(parents=True,exist_ok=True)
        dest.write_bytes(z.read(file))
        assert fingerprint(dest)==expected
    def edit(file,old,new):
        dest=case/file;s=dest.read_text()
        assert old in s
        dest.write_text(s.replace(old,new))
    # Use exactly the revised SST settings. Preserve the original SIMPLE targets.
    if 'endTime 1000;' not in (case/'system/controlDict').read_text():
        raise ValueError('Export with the revised SST solver settings')
    fv=(case/'system/fvSolution').read_text()
    for token in ['fields { p 0.2; }','equations { U 0.5; "(k|omega)" 0.5; }',
                  'residualControl { p 1e-5; U 1e-6; "(k|omega)" 1e-5; }']:
        if token not in fv:raise ValueError('Unexpected solver settings')
    if name in ('cad6','modified'):
        edit('system/blockMeshDict','101 50 45','61 30 27')
        edit('system/controlDict','writeInterval 50','writeInterval 25')
        meta['conditions']['n']=6
    if name in ('modified','edited8','edited10'):
        part=case/'constant/triSurface/part.stl'
        part.write_text(re.sub(r'^(vertex .*?) 0\.1$',r'\1 0.08',part.read_text(),flags=re.M))
        # Preserve the complete far field across shape edits. Only the wall and moment center move.
        edit('system/forces','0.05','0.04')
    if name in ('cad8','edited8'):
        edit('system/blockMeshDict','101 50 45','81 40 36')
        meta['conditions']['n']=8
    manifest(case,meta)
    if name in ('modified','edited8','edited10'):
        peer=case.parent / {'modified':'cad6','edited8':'cad8','edited10':'actual'}[name]
        for file in ('system/blockMeshDict','system/snappyHexMeshDict','system/controlDict','system/fvSolution','system/fvSchemes'):
            if fingerprint(peer/file)!=fingerprint(case/file):
                raise ValueError('Mismatched baseline controls for '+name+' in '+file)
def manifest(case,meta):
    meta['files']={k:fingerprint(case/k) for k in meta['files']}
    (case/'FlightTrace.json').write_text(json.dumps(meta,indent=2))
def run(archive,base,selected=names):
    rows=[]
    with ZipFile(archive) as z:
        for name in selected:
            case=base/name
            prepare(case,z,name)
            for step,args in [('mesh',['blockMesh']),('snap',['snappyHexMesh','-overwrite']),
                              ('check',['checkMesh']),('solve',['simpleFoam']),
                              ('force',['simpleFoam','-postProcess','-dict','system/forces']),
                              ('yplus',['simpleFoam','-postProcess','-func','yPlus','-latestTime'])]:
                with (case/(step+'.log')).open('w') as out:
                    subprocess.run(args,cwd=case,stdout=out,stderr=subprocess.STDOUT,check=True)
                if step=='check' and 'Mesh OK.' not in (case/'check.log').read_text():
                    raise ValueError('Review mesh quality before solving')
            rows.append(report(case))
            print(name,rows[-1],flush=True)
    (base/'block_sst.json').write_text(summary(rows))
def summary(rows):
    byTag={r['tag']:r for r in rows}
    assert tuple(byTag) in (names,extended)
    baseline=[byTag[k]for k in ('cad6','cad8','actual')]
    edited=[byTag[k]for k in ('modified','edited8','edited10')if k in byTag]
    assert len({r['geometry']for r in baseline})==len({r['geometry']for r in edited})==1
    assert baseline[0]['geometry']!=edited[0]['geometry']
    pairs=[]
    for n,base,edit in zip((6,8,10),baseline,edited):
        delta=edit['dragArea_m2']-base['dragArea_m2']
        valid=base['accepted'] and edit['accepted']
        pairs.append(dict(n=n,baseline=base['tag'],edited=edit['tag'],
          accepted=valid,deltaCdA_m2=delta if valid else None))
    def change(items):
        if len(items)<2 or not all(items):return None
        return [100*(b/a-1) for a,b in zip(items,items[1:])]
    return json.dumps(dict(solver='OpenFOAM 1912.200626 simpleFoam kOmegaSST',axis='+X',
      speed_mps=18,rho_kgm3=1.225,nu_m2s=1.5e-5,intensity=.01,
      scope='200 x 200 mm block, 100 and 80 mm heights. No airframe qualification.',
      wallMetric='Minimum, maximum and mean yPlus on the part patch',
      stopMetric='SIMPLE stop, initial residuals at target, successful mesh check, three final force samples within 1 percent',
      allIterativelyConverged=all(r['accepted'] for r in rows),
      matchedOuterDomain=True,spatialConvergenceEstablished=False,physicalValidation=False,
      changesPct=dict(baseline=change([r['Fx_N'] if r['accepted'] else None for r in baseline]),
                      edited=change([r['Fx_N'] if r['accepted'] else None for r in edited]),
                      signedDelta=change([r['deltaCdA_m2'] for r in pairs])),
      pairs=pairs,rows=rows),indent=2)+'\n'
def report(case,checkpoint=None):
    mesh=(case/'check.log').read_text()
    solve=(case/'solve.log').read_text()
    if 'kOmegaSST' not in solve or (checkpoint is None and 'End' not in solve):
        raise ValueError('Incomplete solve')
    if checkpoint is not None:
        # Retain a held checkpoint for diagnostics without inventing a solver stop.
        if f'Time = {checkpoint}\n' not in solve:raise ValueError('Missing checkpoint')
        solve=solve.split(f'Time = {checkpoint+1}\n')[0]
    lastStep=int(re.findall(r'^Time = (\d+)',solve,re.M)[-1])
    for force in sorted((case/'postProcessing/forces/0').glob('force*.dat')):
        rows=[list(map(float,re.sub('[()]','',s).split())) for s in force.read_text().splitlines() if s.strip() and not s.startswith('#')]
        if rows and rows[-1][0]==lastStep:break
    else:raise ValueError('No force report for final solve step')
    last=solve.split('Time = '+str(lastStep)+'\n')[-1]
    residuals={}
    for var,value in re.findall(r'Solving for (\w+), Initial residual = ([^,]+)',last):
        residuals.setdefault(var,[]).append(float(value))
    drag=rows[-1][1]
    assert abs(rows[-1][4]+rows[-1][7]-drag)<1e-8
    limits=dict(Ux=1e-6,Uy=1e-6,Uz=1e-6,p=1e-5,k=1e-5,omega=1e-5)
    passed=all(key in residuals and max(residuals[key])<=lim for key,lim in limits.items())
    samples=[r[1] for r in rows if r[0]>0][-3:]
    spread=100*(max(samples)-min(samples))/drag if len(samples)==3 and drag>0 else None
    stop=checkpoint is None and f'SIMPLE solution converged in {lastStep} iterations' in solve
    accepted=stop and 'Mesh OK.' in mesh and passed and spread is not None and spread<=1
    return dict(tag=case.name,checkpointOnly=checkpoint is not None,accepted=accepted,residualCheck=passed,spreadPct=spread,geometry=fingerprint(case/'constant/triSurface/part.stl'),
      cells=int(re.search(r'cells:\s+(\d+)',mesh)[1]),meshOK='Mesh OK.' in mesh,
      stop=stop,steps=rows[-1][0],Fx_N=drag,
      finalIterationInitialResiduals=residuals,
      pressure_N=rows[-1][4],viscous_N=rows[-1][7],dragArea_m2=drag/(.5*1.225*18**2),
      yPlus=[float(x) for x in re.search(r'patch part y\+ : min = ([\d.Ee+-]+), max = ([\d.Ee+-]+), average = ([\d.Ee+-]+)',(case/'yplus.log').read_text()).groups()],
      sampledForces_N=[[r[0],r[1]] for r in rows if r[0]>0])
if __name__=='__main__':
    if not __debug__:raise RuntimeError('Run with assertions enabled')
    run(Path(sys.argv[1]),Path(sys.argv[2]),extended if '--extended' in sys.argv else names)
