"""Continue one checked FlightTrace SST case from saved fields on the same mesh.

Use only a trusted, locally generated OpenFOAM v1912 study. This script never changes
the parent case. A new case must still meet all original residual and force criteria.

python3 continue_sst.py block-run/actual 650 NEW_DIRECTORY
"""
from pathlib import Path
import json,shutil,subprocess,sys
from block_sst import fingerprint,manifest,report
FIELDS=('U','p','k','omega','nut','phi')
MESH=('boundary','faces','owner','neighbour','points')

def mesh_identity(root):
    return {file:fingerprint(root/'constant/polyMesh'/file)for file in MESH}

def prepare(source,target,step):
    if target.exists() or target.resolve().is_relative_to(source.resolve()):
        raise ValueError('Use a new sibling directory')
    if 'Mesh OK.' not in (source/'check.log').read_text():
        raise ValueError('Require a successful checkMesh in the parent case')
    meta=json.loads((source/'FlightTrace.json').read_text())
    if meta['conditions']['model']!='kOmegaSST' or step<=0:
        raise ValueError('Require an SST case and a positive checkpoint')
    for name,want in meta['files'].items():
        file=source/name
        if not file.resolve().is_relative_to(source.resolve()) or fingerprint(file)!=want:
            raise ValueError('Parent input mismatch')
    control=(source/'system/controlDict').read_text()
    fv=(source/'system/fvSolution').read_text()
    if not all(s in fv for s in ('p 0.2;','U 0.5;','"(k|omega)" 0.5;',
        'residualControl { p 1e-5; U 1e-6; "(k|omega)" 1e-5; }')):
        raise ValueError('Expected the revised SST export and original residual limits')
    if 'writeInterval 50;' not in control or 'endTime 1000;'not in control:
        raise ValueError('Expected default fine-grid output interval and end time')
    stamp=source/str(step)
    if not all((stamp/f).is_file() for f in FIELDS):
        raise ValueError('Choose an existing full checkpoint with U, p, k, omega, nut and phi')
    target.mkdir(parents=True)
    for name in ('constant','system'):shutil.copytree(source/name,target/name)
    (target/'0').mkdir()
    # Only the directory label changes. Preserve all field values and boundary types.
    hashes={}
    for name in FIELDS:
        old=stamp/name
        hashes[name]=fingerprint(old)
        (target/'0'/name).write_bytes(old.read_bytes().replace(f'"{step}";'.encode(),b'"0";',1))
    fv=fv.replace('p 0.2;', 'p 0.25;').replace('U 0.5;', 'U 0.35;')
    (target/'system/fvSolution').write_text(fv)
    control=control.replace('endTime 1000;', 'endTime 800;').replace('writeInterval 50;', 'writeInterval 50; writeFormat binary;')
    (target/'system/controlDict').write_text(control)
    provenance=dict(sourceStep=step,method='Direct saved fields',sourceHashes=hashes)
    (target/'initialization.json').write_text(json.dumps(provenance,indent=2))
    meta['files'].update({'0/phi':'','initialization.json':''})
    manifest(target,meta)
    if mesh_identity(source)!=mesh_identity(target):
        raise ValueError('Mesh changed')
    return target

def solve(source,target):
    for label,cmd in [('check',['checkMesh']),('solve',['simpleFoam']),
                      ('yplus',['simpleFoam','-postProcess','-func','yPlus','-latestTime']),
                      ('force',['simpleFoam','-postProcess','-dict','system/forces'])]:
        with (target/(label+'.log')).open('w')as log:
            subprocess.run(cmd,cwd=target,stdout=log,stderr=subprocess.STDOUT,check=True)
        if label=='check' and 'Mesh OK.' not in (target/'check.log').read_text():
            raise ValueError('Mesh failed')
    if mesh_identity(source)!=mesh_identity(target):raise ValueError('Mesh changed')
    result=report(target)
    (target/'stats.json').write_text(json.dumps(result,indent=2))
    print(json.dumps(result,indent=2))
    if not result['accepted']:
        raise SystemExit('HOLD. Inspect solver residuals, mesh and force trend.')

if __name__=='__main__':
    if not __debug__:raise RuntimeError('Run with assertions enabled')
    source,step,target=Path(sys.argv[1]),int(sys.argv[2]),Path(sys.argv[3])
    solve(source,prepare(source,target,step))
