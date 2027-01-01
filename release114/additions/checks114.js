(()=>{
'use strict'
// Incompressible steady external-flow study in SI units, in OpenFOAM v1912 dictionary syntax.
// Meshed and solved on v1912 and v2412. The force report was run on v2412 only.
// Laminar by default. options.turbulence 'kOmegaSST' adds a RANS closure with wall functions.
function externalFlow(A, component, speed = 1, nu = 1.5e-5, n = 10, options = {}) {
  if (!component) throw Error('Select a solid in CAD first')
  const stl = A.stl([component])
  if (stl.badEdges) throw Error('Open or inconsistent edges · repair the part first')
  const { lo, hi, size } = component,
    L = Math.max(...size)
  if (
    ![speed, nu, L].every((x) => Number.isFinite(x) && x > 0) ||
    !Number.isInteger(n) ||
    n < 6 ||
    n > 16
  )
    throw Error('Check positive speed, viscosity and resolution (6 to 16)')
  const model = options.turbulence ?? 'laminar',
    rho = options.rho ?? 1.225,
    intensity = options.intensity ?? 0.01,
    ratio = options.viscosityRatio ?? 10
  if (!['laminar', 'kOmegaSST'].includes(model)) throw Error('Choose laminar or kOmegaSST')
  if (
    !(Number.isFinite(rho) && rho > 0) ||
    !(intensity > 0 && intensity <= 0.3) ||
    !(ratio >= 0.1 && ratio <= 1000)
  )
    throw Error('Check density, turbulence intensity (0 to 0.3) and viscosity ratio (0.1 to 1000)')
  const ras = model === 'kOmegaSST'
  // Free-stream values from intensity and eddy viscosity ratio: k = 1.5 (I U)^2, omega = k / (ratio nu).
  const k = 1.5 * (intensity * speed) ** 2,
    omega = k / (ratio * nu)
  const files = {}
  function put(path, body, type = 'dictionary') {
    files[path] =
      'FoamFile\n{ version 2.0; format ascii; class ' +
      type +
      '; object ' +
      path.split('/').pop() +
      '; }\n' +
      body +
      '\n'
  }
  files['constant/triSurface/part.stl'] = stl.text.replace(/part_0_\S+/g, 'part')
  const low = lo.map((v, i) => v - (i === 0 ? 3 : 2) * L),
    high = hi.map((v, i) => v + (i === 0 ? 6 : 2) * L)
  const vec = (a) => '(' + a.join(' ') + ')'
  const corners = [0, 1, 3, 2, 4, 5, 7, 6].map((mask) =>
    vec(low.map((x, i) => (mask & (1 << i) ? high[i] : x)))
  )
  put(
    'system/blockMeshDict',
    `scale 1;
 vertices (${corners.join(' ')});
 blocks (hex (0 1 2 3 4 5 6 7) ${vec(high.map((v, i) => Math.ceil(((v - low[i]) * n) / L)))} simpleGrading (1 1 1));
 edges ();
 boundary (
 inlet { type patch; faces ((0 4 7 3)); }
 outlet { type patch; faces ((1 2 6 5)); }
 sides { type patch; faces ((0 1 5 4)(2 3 7 6)(0 3 2 1)(4 5 6 7)); }
 );
 mergePatchPairs ();`
  )
  put(
    'system/snappyHexMeshDict',
    `castellatedMesh true;
 snap true;
 addLayers false;
 geometry { part.stl { type triSurfaceMesh; name part; } }
 castellatedMeshControls {
 maxLocalCells 600000; maxGlobalCells 1100000; minRefinementCells 0; nCellsBetweenLevels 3;
 features ();
 refinementSurfaces { part { level (1 2); patchInfo { type wall; } } }
 resolveFeatureAngle 35; refinementRegions {};
 locationInMesh ${vec(low.map((v) => v + 0.3731 * L))};
 allowFreeStandingZoneFaces true;
 }
 snapControls { nSmoothPatch 4; tolerance 1.4; nSolveIter 30; nRelaxIter 5; }
 addLayersControls {}
 meshQualityControls {
 maxNonOrtho 65; maxBoundarySkewness 20; maxInternalSkewness 4; maxConcave 80;
 minVol 1e-18; minTetQuality 1e-12; minArea -1; minTwist .02; minDeterminant .001;
 minFaceWeight .02; minVolRatio .01; minTriangleTwist -1; nSmoothScale 4; errorReduction .75;
 }
 mergeTolerance 1e-7;`
  )
  put(
    'system/controlDict',
    `application simpleFoam;
 startFrom startTime; startTime 0; stopAt endTime; endTime ${ras ? 500 : 150}; deltaT 1;
 writeControl timeStep; writeInterval 50; writePrecision 10; runTimeModifiable false;`
  )
  // Kept out of controlDict so that a failed force report can never stop the solve.
  put(
    'system/forces',
    `functions {
 forces { type forces; libs ("libforces.so"); patches ("part.*"); rho rhoInf; rhoInf ${rho};
 CofR ${vec(lo.map((v, i) => (v + hi[i]) / 2))}; log true; }
 }`
  )
  put(
    'system/fvSchemes',
    `ddtSchemes { default steadyState; }
 gradSchemes { default Gauss linear; }
 divSchemes { default none; div(phi,U) bounded Gauss upwind; div(phi,k) bounded Gauss upwind;
 div(phi,omega) bounded Gauss upwind; div((nuEff*dev2(T(grad(U))))) Gauss linear; }
 laplacianSchemes { default Gauss linear corrected; }
 interpolationSchemes { default linear; }
 snGradSchemes { default corrected; }
 wallDist { method meshWave; }`
  )
  put(
    'system/fvSolution',
    `solvers {
 p { solver GAMG; smoother GaussSeidel; tolerance 1e-7; relTol .05; }
 U { solver smoothSolver; smoother symGaussSeidel; tolerance 1e-8; relTol .1; }
 "(k|omega)" { solver smoothSolver; smoother symGaussSeidel; tolerance 1e-8; relTol .1; }
 }
 SIMPLE { nNonOrthogonalCorrectors 1; residualControl { p 1e-5; U 1e-6; "(k|omega)" 1e-5; } }
 relaxationFactors { fields { p .3; } equations { U .7; "(k|omega)" .7; } }`
  )
  put('constant/transportProperties', 'transportModel Newtonian;\nnu [0 2 -1 0 0 0 0] ' + nu + ';')
  put(
    'constant/turbulenceProperties',
    ras
      ? 'simulationType RAS;\nRAS { RASModel kOmegaSST; turbulence on; printCoeffs off; }'
      : 'simulationType laminar;'
  )
  if (ras) {
    const field = (name, dimensions, value, wall) =>
      put(
        '0/' + name,
        `dimensions ${dimensions};
 internalField uniform ${value};
 boundaryField { inlet { type ${name === 'nut' ? 'calculated' : 'fixedValue'}; value uniform ${value}; } outlet { type ${name === 'nut' ? 'calculated; value uniform ' + value : 'zeroGradient'}; } sides { type ${name === 'nut' ? 'calculated; value uniform ' + value : 'zeroGradient'}; } "part.*" { type ${wall}; value uniform ${value}; } }`,
        'volScalarField'
      )
    field('k', '[0 2 -2 0 0 0 0]', k, 'kqRWallFunction')
    field('omega', '[0 0 -1 0 0 0 0]', omega, 'omegaWallFunction')
    field('nut', '[0 2 -1 0 0 0 0]', k / omega, 'nutkWallFunction')
  }
  put(
    '0/U',
    `dimensions [0 1 -1 0 0 0 0];
 internalField uniform (${speed} 0 0);
 boundaryField { inlet { type fixedValue; value uniform (${speed} 0 0); } outlet { type zeroGradient; } sides { type slip; } "part.*" { type noSlip; } }`,
    'volVectorField'
  )
  put(
    '0/p',
    `dimensions [0 2 -2 0 0 0 0];
 internalField uniform 0;
 boundaryField { inlet { type zeroGradient; } outlet { type fixedValue; value uniform 0; } sides { type zeroGradient; } "part.*" { type zeroGradient; } }`,
    'volScalarField'
  )
  const re = (L * speed) / nu
  files['README.txt'] = `SWORT / selected part only / OpenFOAM v1912
Flow along +X. Length scale ${L} m. Re ${re}. Kinematic pressure in m2/s2.
Run blockMesh, snappyHexMesh -overwrite, then checkMesh in a fresh directory.
Inspect the part wall, including thin details and holes, in ParaView. Check mesh convergence and domain sensitivity.
${
  ras
    ? `k-omega SST with wall functions on a mesh without boundary layers. Inlet intensity ${intensity}, eddy viscosity ratio ${ratio}.
Only run simpleFoam if the mesh and a steady fully turbulent boundary layer are appropriate. Check y+ on the part.`
    : 'Only run simpleFoam if the mesh and steady laminar assumptions are appropriate.'
}
After the solve, run simpleFoam -postProcess -dict system/forces for the force on the part at density ${rho} kg/m3.
It writes postProcessing/forces/0/force.dat with one row per saved time. Drag area is 2 Fx / (rho U^2).
Compare the saved times. A force that still changes between them has not converged.
No ${ras ? '' : 'turbulence, '}compressibility, propeller or free-flight coupling. A completed run does not establish accuracy.\n`
  return { files, re, count: stl.count, L, model, rho }
}
externalFlow.residuals = function (text) {
  const rows = []
  for (const line of text.split(/\r?\n/)) {
    const t = /^Time = (\S+)/.exec(line)
    if (t && Number.isFinite(+t[1])) rows.push({ time: +t[1] })
    const part = /Solving for (Ux|Uy|Uz|p), Initial residual = ([^,]+)/.exec(line)
    if (part && rows.length && Number.isFinite(+part[2]) && +part[2] >= 0)
      rows.at(-1)[part[1]] ??= +part[2]
  }
  const good = rows.filter((r) => Object.keys(r).length === 5)
  if (!good.length) throw Error('Expected simpleFoam Ux, Uy, Uz and p residuals')
  return good
}
// Reads postProcessing/forces/0/force.dat. Flow is along +X, so drag is the X force.
// Tested on the flat layout written by OpenFOAM v2412. Bracketed layouts are also split,
// including the older pressure, viscous, porous order, but those were not run here.
externalFlow.forces = function (text, { speed, rho = 1.225 } = {}) {
  const legacy = /forces\(pressure/.test(text)
  const rows = []
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    const n = line.replace(/[()]/g, ' ').trim().split(/\s+/).map(Number)
    if (n.length < 10 || !n.every(Number.isFinite)) continue
    const group = (i) => n.slice(i, i + 3)
    const pressure = group(legacy ? 1 : 4),
      viscous = group(legacy ? 4 : 7)
    rows.push({
      time: n[0],
      pressure,
      viscous,
      total: legacy ? pressure.map((p, i) => p + viscous[i] + n[7 + i]) : group(1),
    })
  }
  const solved = rows.filter((r) => r.time > 0)
  if (!solved.length) throw Error('Expected force rows after time 0 in force.dat')
  const last = solved.at(-1),
    before = solved.at(-2)
  const out = {
    rows,
    time: last.time,
    dragN: last.total[0],
    pressureDragN: last.pressure[0],
    viscousDragN: last.viscous[0],
    sideN: last.total.slice(1),
    // Change of drag between the last two saved times. One saved time cannot show a trend.
    changePct: before
      ? (100 * Math.abs(last.total[0] - before.total[0])) / Math.abs(last.total[0])
      : null,
  }
  if (Number.isFinite(speed) && speed > 0 && Number.isFinite(rho) && rho > 0)
    out.dragAreaM2 = (2 * out.dragN) / (rho * speed * speed)
  return out
}
if (typeof module !== 'undefined') module.exports = externalFlow

const defaults=[['Light',550,74,75,8,22.2,0],['Original',720,111,45,25,22.2,0],['Extended',910,155,34,30,22.2,0]]
let shortlist=defaults,latest=null
const cases={
 bay:['Bay heat','Steady state. Count the component in total heat. Zero vent flow represents a sealed bay. Verify hot spots and transients with measurements.',[
 ['watts','Total heat · W',12],['ambient','Ambient · °C',35],['flow','Vent flow · L/s',0.5],['area','Wall area · m²',0.06],['wall','Wall · mm',1.2],['k','Wall · W/(m K)',0.18],['speed','Outside air · m/s',18],['length','Skin length · m',0.3],['part','Device heat · W',4],['theta','Case to air · K/W',9],['limit','Limit · °C',70]]],
 wall:['Radome','Uniform dielectric slab. Loss is one-way. Confirm material properties, geometry and both radar passes on a sample.',[
 ['low','Low · GHz',24],['high','High · GHz',24.25],['emin','Minimum εr',2.6],['emax','Maximum εr',3],['loss','Loss tangent',0.01],['angle','Max angle · °',30],['t','Wall · mm',1.2],['floor','Print floor · mm',1.2],['limit','Loss limit · dB',0.5]]],
 height:['Height sources','Enter comma-separated causes per channel. Exact shared names inject the same error. This median test cannot establish independence.',[
 ['lidar','LiDAR causes','mount, lidar'],['radar','Radar causes','mount, radar'],['camera','Camera causes','mount, camera'],['bias','Signed bias · cm',10],['gate','Detection gate · cm',5]]],
 flow:['SST / forces','Compare forces along +X at matching speed and density. Use Project menu → OpenFOAM flow study → SST / forces to export a separate single-solid k-ω SST case. Run it externally, check mesh and convergence, then import force.dat. The original local solver remains laminar.',[
 ['speed','Airspeed · m/s',18],['rho','Density · kg/m³',1.225],['before','Baseline drag · N',1],['after','Modified drag · N',0.8],['intensity','Turbulence · %',1],['nu','Viscosity · m²/s',0.000015],['n','Base cells across part',10]]],
 packs:['Pack search','Edit all three alternative packs for this tab. Reopen the legacy aircraft comparison to rerun. Use the Mason workshop for a timed mission.',[]]
}
const fixed=(x,d=2)=>Number(x).toFixed(d)
const check=r=>{if(!r.ok)throw Error(r.reason);return r}
function run(mode,x){
 if(mode==='bay'){
  if(x.part>x.watts)throw Error('Device heat exceeds the declared total.')
  const r=check(BayThermal.estimate({powerW:x.watts,ambientC:x.ambient,flowM3s:x.flow/1000,wallAreaM2:x.area,wallThicknessM:x.wall/1000,wallConductivityWmK:x.k,airspeedMps:x.speed,lengthM:x.length,parts:[{powerW:x.part,thetaCA:x.theta}],limitC:x.limit}))
  return 'Bay air '+fixed(r.airC)+' °C   ·   Device case '+fixed(r.parts[0].caseC)+' °C\nMargin '+fixed(r.marginK)+' K   ·   '+(r.within?'Within stated limit':'HOLD · above limit')
 }
 if(mode==='wall'){
  if(x.floor<=0||x.t<=0||x.angle<0||x.high<x.low||x.emax<x.emin)throw Error('Check wall, print floor, incidence and range order.')
  const r=check(Radome.review({frequencyHz:[x.low*1e9,x.high*1e9],permittivity:[x.emin,x.emax],lossTangent:x.loss,angleDeg:[0,x.angle],thicknessM:x.t/1000,minPrintableM:x.floor/1000,limitDb:x.limit}))
  return (r.within&&x.t>=x.floor?'Within stated limits':'HOLD')+' · worst loss '+fixed(r.worstLossDb)+' dB\nThin wall '+(r.thinWallBuildable?'reaches':'falls below')+' the print floor.\nPrintable intervals through 10 mm · '+(r.buildableWindowsM.map(a=>a.map(t=>fixed(t*1000,3)).join(' to ')+' mm').join(', ')||'none')
 }
 if(mode==='height'){
  const r=check(HeightSources.analyze({sources:['lidar','radar','camera'].map(name=>({name,causes:x[name].split(',').map(c=>c.trim().toLowerCase()).filter(Boolean)})),biasM:x.bias/100,gateM:x.gate/100}))
  return r.verdict+' · worst remaining error '+fixed(100*r.worstErrorM,1)+' cm\n'+r.rows.map(a=>a.cause+' · '+a.outcome+' · spread '+fixed(a.residualM*100,1)+' cm · error '+fixed(100*a.errorAfterIsolationM,1)+' cm').join('\n')
 }
 if(mode==='flow'){
  if(!(x.speed>0&&x.rho>0&&x.before>=0&&x.after>=0))throw Error('Check matched test conditions and drag signs.')
  const q=.5*x.rho*x.speed**2
  latest=(x.after-x.before)/q
  return 'CdA '+fixed(x.before/q,7)+' → '+fixed(x.after/q,7)+' m²\nSigned ΔCdA '+fixed(latest,7)+' m². Apply only to the corresponding geometry.'
 }
 if(mode==='packs'){
  const bounds=[[1,50000],[1,5000],[0,500],[.1,500],[1,120],[-1000,1000]]
  const next=defaults.map(([name],i)=>[name,...bounds.map(([lo,hi],j)=>{
   const v=x['p'+i+j]
   if(v<lo||v>hi)throw Error('Check '+name+' input '+(j+1)+' · '+lo+' to '+hi)
   return v
  })])
  shortlist=next
  return 'Shortlist applied to this tab. Run the pack comparison again.'
 }
}
function open(mode='bay',source){
 const old=document.querySelector('#review114');if(old){old.close();old.remove()}
 const d=document.createElement('dialog')
 d.id='review114';d.setAttribute('aria-label','Engineering checks')
 d.innerHTML='<header>Engineering checks <button type="button">Close</button></header><nav aria-label="Check"></nav><p></p><form><div class="params"></div><div class="actions"><button type="submit">Calculate</button></div></form><output aria-live="polite"></output>'
 document.body.append(d);d.onclose=()=>d.remove()
 const get=s=>d.querySelector(s),form=get('form'),out=get('output'),[title,description,fields]=cases[mode]
 get('button').onclick=()=>d.close()
 const button=(text,cb,where='.actions')=>{
  const el=document.createElement('button');el.type='button';el.textContent=text;el.onclick=()=>{try{cb()}catch(e){out.textContent='Check · '+e.message}};get(where).append(el);return el
 }
 for(const [id,[name]] of Object.entries(cases))button(name,()=>open(id,source),'nav').setAttribute('aria-pressed',String(id===mode))
 get('p').textContent=description
 const params=mode==='packs'?shortlist.flatMap(([name,...vals],i)=>vals.map((v,j)=>['p'+i+j,name+' · '+['g','Wh','mΩ','A','V','ΔX mm'][j],v])):fields
 for(const [id,label,v] of params){
  const l=document.createElement('label');l.textContent=label
  const f=document.createElement('input');f.type=typeof v==='number'?'number':'text';f.step='any';f.required=true;f.name=id;f.value=v;f.maxLength=180;l.append(f);get('.params').append(l)
 }
 function values(){
  const data={}
  for(const f of get('.params').querySelectorAll('input')){
   if(!f.value.trim())throw Error('Complete all fields.')
   data[f.name]=f.type==='number'?f.valueAsNumber:f.value
  }return data
 }
 function update(){latest=null;try{out.textContent=run(mode,values())}catch(e){out.textContent='Check · '+e.message}}
 form.onsubmit=e=>{e.preventDefault();update()};form.oninput=()=>{latest=null;out.textContent='Values changed. Recalculate to refresh.'}
 if(mode==='packs'){get('[type=submit]').textContent='Apply packs';button('Restore defaults',()=>{shortlist=defaults;open(mode,source)})}
 else update()
 if(mode==='flow'){
  if(source)button('Export SST case',()=>{
   const x=values(),{component,Assembly,Hardware}=source()
   const data=externalFlow(Assembly,component,x.speed,x.nu,x.n,{rho:x.rho,turbulence:'kOmegaSST',intensity:x.intensity/100})
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([Hardware.zip(data.files)],{type:'application/zip'}));a.download='FlightTrace-SST.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
   out.textContent='Exported '+data.count+' triangles · +X flow · Re '+fixed(data.re,0)+'. Read the case README before solving.'
  })
  for(const [key,name] of [['before','Baseline'],['after','Modified']]){
   const f=document.createElement('input');f.type='file';f.hidden=true;f.style.display='none';f.setAttribute('aria-label',name+' force.dat');d.append(f)
   button(name+' force.dat',()=>f.click())
   f.onchange=async()=>{try{
    const file=f.files[0];if(!file)return;if(file.size>8e6)throw Error('Use a force.dat below 8 MB.')
    const result=externalFlow.forces(await file.text())
    form.elements[key].value=result.dragN;update()
    out.textContent+='\n'+name+' · '+fixed(result.dragN,5)+' N   pressure '+fixed(result.pressureDragN,5)+' N   viscous '+fixed(result.viscousDragN,5)+' N\nLast change · '+(Number.isFinite(result.changePct)?fixed(result.changePct)+'%':'trend unavailable')
   }catch(e){out.textContent=e.message}finally{f.value=''}}
  }
  button('Use ΔCdA for XR',()=>{
   update();if(latest===null||Math.abs(latest)>.1)throw Error('Recheck forces and units.')
   const entry=document.getElementById('drag114')
   if(entry){entry.value=Number(latest.toPrecision(10));entry.dispatchEvent(new Event('input',{bubbles:true}));d.close()}
   else{sessionStorage.setItem('xrDrag114',String(latest));out.textContent+='\nSaved for this tab. Open XR113 → payload → Use saved ΔCdA.'}
  })
 }
 d.showModal()
}
window.FTChecks={open,packs:()=>shortlist}
document.addEventListener('click',e=>{const key=e.target.closest?.('[data-check114]')?.dataset.check114;if(key)open(key)})

})();