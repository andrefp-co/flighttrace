"""Reproduce a FlightTrace block grid study plus a separate thickness edit.

Export the default 200 x 200 x 100 mm block at n=10, 18 m/s and default
properties from the Flow SST panel. Use your own local export as input.
Run python3 block_sst.py FlightTrace-SST.zip NEW_DIRECTORY with v1912.
"""
from pathlib import Path
from zipfile import ZipFile
import subprocess,json,re,sys,hashlib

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
    if name in ('cad6','modified'):
        edit('system/blockMeshDict','101 50 45','61 30 27')
        edit('system/controlDict','writeInterval 50','writeInterval 25')
        edit('system/controlDict','endTime 500','endTime 250')
        meta['conditions']['n']=6
    if name=='modified':
        part=case/'constant/triSurface/part.stl'
        part.write_text(re.sub(r'^(vertex .*?) 0\.1$',r'\1 0.08',part.read_text(),flags=re.M))
        edit('system/blockMeshDict','0.5 0.5)','0.5 0.48)')
        edit('system/forces','0.05','0.04')
    if name=='cad8':
        edit('system/blockMeshDict','101 50 45','81 40 36')
        meta['conditions']['n']=8
    manifest(case,meta)
def manifest(case,meta):
    meta['files']={k:fingerprint(case/k) for k in meta['files']}
    (case/'FlightTrace.json').write_text(json.dumps(meta,indent=2))
def run(archive,base):
    rows=[]
    with ZipFile(archive) as z:
        for name in ['cad6','modified','cad8','actual']:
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
    coarse,edited,medium,fine=rows
    assert coarse['geometry']==medium['geometry']==fine['geometry']!=edited['geometry']
    return json.dumps(dict(solver='OpenFOAM 1912.200626 simpleFoam kOmegaSST',axis='+X',
      speed_mps=18,rho_kgm3=1.225,nu_m2s=1.5e-5,intensity=.01,
      scope='200 x 200 x 100 mm block, separate 80 mm height edit. No airframe qualification.',
      wallMetric='yPlus gives minimum, maximum and mean on the part patch',
      stopMetric='SIMPLE residualControl satisfied. A stable force by itself is insufficient.',
      coarseDeltaCdA_m2=edited['dragArea_m2']-coarse['dragArea_m2'],
      lastGridChangePct=100*(fine['Fx_N']/medium['Fx_N']-1),
      gridStudyConverged=all(r['stop'] and r['meshOK'] for r in rows),
      rows=rows),indent=2)+'\n'
def report(case):
    mesh=(case/'check.log').read_text()
    solve=(case/'solve.log').read_text()
    if 'End' not in solve or 'kOmegaSST' not in solve:raise ValueError('Incomplete solve')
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
    return dict(tag=case.name,geometry=fingerprint(case/'constant/triSurface/part.stl'),
      cells=int(re.search(r'cells:\s+(\d+)',mesh)[1]),meshOK='Mesh OK.' in mesh,
      stop='SIMPLE solution converged' in solve,steps=rows[-1][0],Fx_N=drag,
      finalIterationInitialResiduals=residuals,
      pressure_N=rows[-1][4],viscous_N=rows[-1][7],dragArea_m2=drag/(.5*1.225*18**2),
      yPlus=[float(x) for x in re.search(r'patch part y\+ : min = ([\d.Ee+-]+), max = ([\d.Ee+-]+), average = ([\d.Ee+-]+)',(case/'yplus.log').read_text()).groups()],
      sampledForces_N=[[r[0],r[1]] for r in rows if r[0]>0])
if __name__=='__main__':run(Path(sys.argv[1]),Path(sys.argv[2]))
