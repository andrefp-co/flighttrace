'use strict'
// Generates a two-dimensional pressure-driven channel for OpenFOAM v1912.
function channelCase({ gap = 0.004, rho = 1000, mu = 0.001, gradient = 50, n = 16 } = {}) {
  if (
    !Number.isInteger(n) ||
    n < 2 ||
    n > 64 ||
    ![gap, rho, mu, gradient].every((v) => Number.isFinite(v) && v > 0 && v < 1e9)
  )
    throw Error('Check channel inputs')
  const files = {},
    nu = mu / rho,
    L = 20 * gap,
    dp = (L * gradient) / rho
  function put(path, body, type = 'dictionary') {
    files[path] =
      'FoamFile\n{\n version 2.0;\n format ascii;\n class ' +
      type +
      ';\n object ' +
      path.split('/').at(-1) +
      ';\n}\n' +
      body +
      '\n'
  }
  // Three limits: resolve the start-up transient, hold the Courant number at 0.4, and keep the
  // viscous number nu dt / dy^2 at or below one. Without the last one the 64 cell case stops
  // with a floating point exception at step 14 in OpenFOAM v1912.
  const dy = gap / n
  const dt = Math.min(
    (gap * gap) / nu / 200,
    (L / 16 / ((gradient * gap * gap) / (8 * mu))) * 0.4,
    (dy * dy) / nu
  )
  const steps = Math.ceil((1.5 * gap * gap) / nu / dt)
  if (steps > 100000) throw Error('Too many time steps for this verification case')
  put(
    'system/controlDict',
    `application icoFoam;
startFrom startTime;
startTime 0;
stopAt endTime;
endTime ${steps * dt};
deltaT ${dt};
writeControl timeStep;
writeInterval ${steps};
writeFormat ascii;
writePrecision 12;
timePrecision 12;
runTimeModifiable false;`
  )
  put(
    'system/blockMeshDict',
    `scale 1;
vertices (
(0 0 0) (${L} 0 0) (${L} ${gap} 0) (0 ${gap} 0)
(0 0 0.001) (${L} 0 0.001) (${L} ${gap} 0.001) (0 ${gap} 0.001)
);
blocks (hex (0 1 2 3 4 5 6 7) (16 ${n} 1) simpleGrading (1 1 1));
edges ();
boundary (
inlet {type patch; faces ((0 4 7 3));}
outlet {type patch; faces ((1 2 6 5));}
plates {type wall; faces ((0 1 5 4)(3 7 6 2));}
frontBack {type empty; faces ((0 3 2 1)(4 5 6 7));}
);
mergePatchPairs ();`
  )
  put(
    'system/fvSchemes',
    `ddtSchemes {default Euler;}
gradSchemes {default Gauss linear;}
divSchemes {default none; div(phi,U) Gauss linear;}
laplacianSchemes {default Gauss linear corrected;}
interpolationSchemes {default linear;}
snGradSchemes {default corrected;}`
  )
  put(
    'system/fvSolution',
    `solvers
{
 p {solver PCG; preconditioner DIC; tolerance 1e-10; relTol 0;}
 pFinal { $p; relTol 0; }
 U {solver smoothSolver; smoother symGaussSeidel; tolerance 1e-10; relTol 0;}
}
PISO {nCorrectors 2; nNonOrthogonalCorrectors 0;}`
  )
  put('constant/transportProperties', 'nu [0 2 -1 0 0 0 0] ' + nu + ';')
  put(
    '0/U',
    `dimensions [0 1 -1 0 0 0 0];
internalField uniform (0 0 0);
boundaryField
{
 inlet {type zeroGradient;}
 outlet {type zeroGradient;}
 plates {type fixedValue; value uniform (0 0 0);}
 frontBack {type empty;}
}`,
    'volVectorField'
  )
  put(
    '0/p',
    `dimensions [0 2 -2 0 0 0 0];
internalField uniform 0;
boundaryField
{
 inlet {type fixedValue; value uniform ${dp};}
 outlet {type fixedValue; value uniform 0;}
 plates {type zeroGradient;}
 frontBack {type empty;}
}`,
    'volScalarField'
  )
  files['README.txt'] =
    'OpenFOAM v1912. Run blockMesh then icoFoam here. Compare the mean x velocity in the final U field with ' +
    (gradient * gap * gap) / (12 * mu) +
    ' m/s. Uniform cells, parallel plates, laminar Newtonian fluid. Check convergence and Courant number.'
  return files
}
if (typeof module !== 'undefined') module.exports = channelCase
