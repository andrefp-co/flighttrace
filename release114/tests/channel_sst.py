"""OpenFOAM 1912 channel benchmark, transverse plane and area-normalized friction."""
from pathlib import Path
import json,re,math,subprocess,shutil,sys,hashlib,bisect
def create(dest,cells,steps=5000):
    dest.mkdir(parents=True,exist_ok=False)
    def put(file,body,cls="dictionary"):
        p=dest/file;p.parent.mkdir(parents=True,exist_ok=True)
        p.write_text('FoamFile\n{version 2.0; format ascii; class '+cls+'; object '+p.name+';}\n'+body+'\n')
    put('system/blockMeshDict','''scale 1;
vertices ((0 0 0)(0.2 0 0)(0.2 1 0)(0 1 0)(0 0 0.1)(0.2 0 0.1)(0.2 1 0.1)(0 1 0.1));
blocks (hex (0 1 2 3 4 5 6 7) (4 %d 1) simpleGrading (1 1 1));
edges ();
boundary (
 left { type cyclic; neighbourPatch right; faces ((0 4 7 3)); }
 right { type cyclic; neighbourPatch left; faces ((1 2 6 5)); }
 frontAndBack { type empty; faces ((0 3 2 1)(4 5 6 7)); }
 center { type symmetryPlane; faces ((3 7 6 2)); }
 part { type wall; faces ((0 1 5 4)); }
);
mergePatchPairs ();'''%cells)
    put('system/controlDict','''application simpleFoam;
startFrom startTime; startTime 0; stopAt endTime; endTime %d; deltaT 1;
writeControl timeStep; writeInterval 500; purgeWrite 2; writePrecision 12;
runTimeModifiable false;
functions {
 forces { type forces; libs ("libforces.so"); patches (part); rho rhoInf; rhoInf 1; CofR (0 0 0);
 writeControl timeStep; writeInterval 50; log false; }
}'''%steps)
    put('system/fvSchemes','''ddtSchemes { default steadyState; }
gradSchemes { default Gauss linear; }
divSchemes { default none; div(phi,U) bounded Gauss upwind; div(phi,k) bounded Gauss upwind;
 div(phi,omega) bounded Gauss upwind; div((nuEff*dev2(T(grad(U))))) Gauss linear; }
laplacianSchemes { default Gauss linear corrected; }
interpolationSchemes { default linear; }
snGradSchemes { default corrected; }
wallDist { method meshWave; }''')
    put('system/fvSolution','''solvers {
 p { solver PCG; preconditioner DIC; tolerance 1e-12; relTol .05; }
 U { solver smoothSolver; smoother symGaussSeidel; tolerance 1e-12; relTol .01; }
 "(k|omega)" { solver smoothSolver; smoother symGaussSeidel; tolerance 1e-12; relTol .01; }
}
SIMPLE { nNonOrthogonalCorrectors 0; pRefCell 0; pRefValue 0; }
relaxationFactors { fields { p .3; } equations { U .9; "(k|omega)" .8; } }''')
    put('constant/transportProperties','transportModel Newtonian; nu [0 2 -1 0 0 0 0] 8e-6;')
    put('constant/turbulenceProperties','simulationType RAS; RAS { RASModel kOmegaSST; turbulence on; printCoeffs off; }')
    put('constant/fvOptions','drive { type meanVelocityForce; active yes; meanVelocityForceCoeffs { selectionMode all; fields (U); Ubar (1 0 0); } }')
    for key,dim,ini,bc in [('U','0 1 -1','(1 0 0)','noSlip'),('p','0 2 -2','0','zeroGradient'),('k','0 2 -2','.003','kqRWallFunction'),('omega','0 0 -1','10','omegaWallFunction'),('nut','0 2 -1','.0003','nutkWallFunction')]:
        put('0/'+key,'''dimensions [%s 0 0 0 0];
 internalField uniform %s;
 boundaryField {
 left { type cyclic; } right { type cyclic; }
 frontAndBack { type empty; } center { type symmetryPlane; }
 part { type %s; value uniform %s; }
 }'''%(dim,ini,bc,ini),'volVectorField' if key=='U' else 'volScalarField')

# Reference mean flow and u_tau from Lee & Moser, J. Fluid Mech. 774 (2015),
# pp. 395–415, doi:10.1017/jfm.2015.268. Do not distribute their field data.
# Download the UTF-8 data file separately, then supply it as argument 2.
URL = 'https://turbulence.oden.utexas.edu/channel2015/data/LM_Channel_5200_mean_prof.dat'
DNS_SHA = '995320b059db668a5559e83057ae82d14a526d3253567bd8ffe097a0a1b99c96'
UTAUREF = .0414872
NU = 8e-6
CFREF = 2*UTAUREF**2
def dnscurve(path):
    if hashlib.sha256(path.read_bytes()).hexdigest()!=DNS_SHA:
        raise ValueError('Expected Lee and Moser 2015 unmodified Re=5200 mean profile '+URL)
    xy = [tuple(float(token) for token in line.split()[:3]) for line in path.read_text().splitlines()
          if line.strip() and not line.lstrip().startswith('%')]
    assert len(xy)==768
    xx = [t[0] for t in xy]
    def sample(y):
        j=bisect.bisect(xx,y)
        if j==0 or j>=len(xy):raise ValueError('Outside reference profile')
        a,_,v=xy[j-1]
        b,_,w=xy[j]
        return UTAUREF*(v+(w-v)*(y-a)/(b-a))
    return sample

def assess(case, ny, reference):
    if 'Mesh OK.' not in (case/'check.log').read_text():raise ValueError('Inspect mesh quality')
    log=(case/'solve.log').read_text()
    assert 'End' in log and 'kOmegaSST' in log
    tail=log.split('Time = 5000\n')[-1]
    last={var:float(value) for var,value in re.findall(r'Solving for (\w+), Initial residual = ([^,]+)',tail)}
    local=float(re.findall(r'sum local = ([^,]+)',tail)[-1])
    drive=float(re.findall(r'pressure gradient = (\S+)',tail)[-1])
    forces=case/'postProcessing/forces/0/force.dat'
    rows=[list(map(float,line.replace('(',' ').replace(')',' ').split())) for line in forces.read_text().splitlines() if not line.startswith('#') and line.strip()]
    assert rows[-1][0]==5000 and len(rows[-1])==10
    fx=rows[-1][1]
    hist=next(row[1] for row in rows if row[0]==4500)
    change=100*abs(fx-hist)/fx
    # 0.2 m x 0.1 m patch, rho = 1 kg/m^3, U_bulk = 1 m/s, delta = 1 m.
    tau=fx/.02
    cf=tau/.5
    utau=math.sqrt(tau)
    raw=(case/'5000/U').read_text().split('internalField')[1].split(';')[0]
    vectors=[list(map(float,t.split())) for t in re.findall(r'\(([^()]+)\)',raw) if len(t.split())==3]
    assert len(vectors)==ny*4
    profile=[sum(q[0] for q in vectors[i:i+4])/4 for i in range(0,len(vectors),4)]
    bulk=sum(profile)/ny
    errors=[100*(v-reference((i+.5)/ny)) for i,v in enumerate(profile)]
    rms=math.sqrt(sum(e*e for e in errors)/ny)
    transverse=max(abs(v[1]) for v in vectors)
    balance=abs(tau-drive)/drive
    # Evolution residuals and absolute continuity/velocity tests. Uy and p
    # have exact spatially uniform solutions and near-zero normalizers.
    # Preserve all normalized residuals, including the poorly scaled ones.
    valid=bool(abs(bulk-1)<1e-7 and balance<1e-5 and change<.01 and local<1e-9
               and transverse<1e-9 and max(last[key] for key in ('Ux','k','omega'))<1e-7)
    return dict(nY=ny,steps=5000,bulk_mps=bulk,wallFx_N=fx,forceAt4500_N=hist,forceChangePct=change,
                cf=cf,cfErrorPct=100*(cf/CFREF-1),uTau=utau,firstYPlus=.5*utau/(ny*NU),
                rmsPercentBulk=rms,maxAbsPercentBulk=max(map(abs,errors)),localContinuity=local,
                maxAbsUy_mps=transverse,relativeMomentumImbalance=balance,
                normalizedResiduals=last,steadyChecks=valid)
def run(base,dns):
    reference=dnscurve(dns)
    rows=[]
    for ny in [16,32,48,64]:
        case=base/('N'+str(ny))
        create(case,ny)
        for job,args in [('mesh',['blockMesh']),('check',['checkMesh']),
                         ('solve',['simpleFoam','-noFunctionObjects']),
                         ('post',['simpleFoam','-postProcess','-dict','system/controlDict'])]:
            with (case/(job+'.log')).open('w') as log:
                subprocess.run(args,cwd=case,stdout=log,stderr=subprocess.STDOUT,check=True)
        row=assess(case,ny,reference);rows.append(row)
        print('nY',ny,'Cf',row['cf'],'RMS percent of bulk',row['rmsPercentBulk'],flush=True)
    result=dict(solver='OpenFOAM v1912 simpleFoam, kOmegaSST, wall functions',
      reference='Lee & Moser 2015, JFM 774, 395–415, doi:10.1017/jfm.2015.268',url=URL,dnsSHA256=DNS_SHA,
      referenceFrictionSpeed=UTAUREF,referenceCf=CFREF,delta_m=1,nu_m2s=NU,Ubulk_mps=1,rho_kgm3=1,
      forcing='Periodic channel with meanVelocityForce. Imposed bulk velocity. Compare wall force and profile.',
      nX=4,nZ=1,uniformY=True,wallArea_m2=.02,rows=rows,
      lastGridChangePct=100*abs(rows[-1]['cf']/rows[-2]['cf']-1),
      scope='Steady, fully developed half-channel only. No uncertainty bound or XR validation. The grid trend includes wall function sensitivity.')
    (base/'channel_sst.json').write_text(json.dumps(result,indent=2)+'\n')
    if not all(a['steadyChecks'] for a in rows):raise ValueError('No stable solution on one or more grids')
if __name__=='__main__':
    if len(sys.argv)!=3:sys.exit('Usage: python3 channel_sst.py NEW_DIRECTORY LM_Channel_5200_mean_prof.dat\n'+URL)
    run(Path(sys.argv[1]),Path(sys.argv[2]))
