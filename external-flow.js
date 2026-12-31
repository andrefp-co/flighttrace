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
