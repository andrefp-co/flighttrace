"""Check whether a native solver stop persists for 100 more SIMPLE updates."""
from pathlib import Path as P
import shutil,re,sys,json,subprocess
from continue_sst import mesh_identity,report
def confirm(source,out):
    if out.exists() or out.resolve().is_relative_to(source.resolve()):raise ValueError('Use a new sibling directory')
    previous=report(source)
    if not previous['accepted']:raise ValueError('A verified native solver stop is required')
    step=int(previous['steps'])
    out.mkdir()
    for name in ['constant','system']:shutil.copytree(source/name,out/name)
    (out/'0').mkdir()
    for f in ['U','p','k','omega','nut','phi']:
        (out/'0'/f).write_bytes((source/str(step)/f).read_bytes().replace(f'"{step}";'.encode(),b'"0";',1))
    p=out/'system/controlDict';s=p.read_text()
    s=re.sub(r'endTime \d+;', 'endTime 100;',s)
    p.write_text(re.sub(r'writeInterval \d+;', 'writeInterval 10;',s))
    p=out/'system/fvSolution'
    s=p.read_text();std='p 1e-5; U 1e-6; "(k|omega)" 1e-5;'
    if std not in s:raise ValueError('Unexpected original residual targets')
    p.write_text(s.replace(std,'p 1e-7; U 1e-8; "(k|omega)" 1e-7;'))
    if mesh_identity(source)!=mesh_identity(out):raise ValueError('Mesh identity mismatch')

def run(out):
    for label,cmd in [('solve',['simpleFoam']),('force',['simpleFoam','-postProcess','-dict','system/forces']),
                      ('yplus',['simpleFoam','-postProcess','-func','yPlus','-latestTime'])]:
        with (out/(label+'.log')).open('w')as f:subprocess.run(cmd,cwd=out,stdout=f,stderr=subprocess.STDOUT,check=True)
    solve=(out/'solve.log').read_text()
    limits=dict(Ux=1e-6,Uy=1e-6,Uz=1e-6,p=1e-5,k=1e-5,omega=1e-5)
    rows=[]
    for block in re.split(r'^Time = ',solve,flags=re.M)[1:]:
        result={}
        for key,x in re.findall(r'Solving for (\w+), Initial residual = ([^,]+)',block):
            result[key]=max(float(x),result.get(key,0))
        rows.append(all(k in result and 0<=result[k]<=lim for k,lim in limits.items()))
    evidence=dict(iterations=len(rows),withinOriginalLimits=sum(rows),stricterProbeStop='SIMPLE solution converged' in solve)
    print(json.dumps(evidence))
    if len(rows)!=100 or not all(rows):raise SystemExit('Review the supplemental residual history.')
if __name__=='__main__':
    if not __debug__:raise RuntimeError('Run with assertions enabled')
    source,out=map(P,sys.argv[1:])
    confirm(source,out)
    run(out)
