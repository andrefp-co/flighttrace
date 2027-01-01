'use strict'
// Only fixed software reference fixtures may run through this interface.
// Never consume a user case file, path, shell command or arbitrary solver option.
const { execFile } = require('node:child_process')
const { mkdtemp, mkdir, writeFile, readFile, rm, stat } = require('node:fs/promises')
const os = require('node:os'),
  path = require('node:path'),
  { createHash } = require('node:crypto')
const { drivers, assess } = require('../drivers77.js')
const digest = (x) => createHash('sha256').update(x).digest('hex')
const number = String.raw`([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)`
const extract = (text, pattern) => {
  const m = text.match(pattern)
  if (!m) throw Error('Unexpected solver output')
  return m[1].trim()
}
const header = (id, kind = 'dictionary') => `FoamFile
{
 version 2.0;
 format ascii;
 class ${kind};
 object ${id};
}
`
const couette = {
  'system/blockMeshDict':
    header('blockMeshDict') +
    `scale 1;
vertices ((0 0 0)(1 0 0)(1 1 0)(0 1 0)(0 0 0.1)(1 0 0.1)(1 1 0.1)(0 1 0.1));
blocks (hex (0 1 2 3 4 5 6 7) (4 12 1) simpleGrading (1 1 1));
edges ();
boundary
(
 left {type cyclic; neighbourPatch right; faces ((0 4 7 3));}
 right {type cyclic; neighbourPatch left; faces ((1 2 6 5));}
 floor {type wall; faces ((0 1 5 4));}
 plate {type wall; faces ((2 3 7 6));}
 z {type empty; faces ((0 3 2 1) (4 5 6 7));}
);
mergePatchPairs ();
`,
  'system/controlDict':
    header('controlDict') +
    `application simpleFoam;
startFrom startTime;
startTime 0;
stopAt endTime;
endTime 120;
deltaT 1;
writeControl timeStep;
writeInterval 120;
writeFormat ascii;
writePrecision 12;
writeCompression off;
runTimeModifiable false;
`,
  'constant/transportProperties':
    header('transportProperties') + 'transportModel Newtonian;\nnu [0 2 -1 0 0 0 0] 0.01;\n',
  'constant/turbulenceProperties': header('turbulenceProperties') + 'simulationType laminar;\n',
  'system/fvSchemes':
    header('fvSchemes') +
    `ddtSchemes {default steadyState;}
gradSchemes {default Gauss linear;}
divSchemes {default Gauss linear; div(phi,U) Gauss upwind;}
laplacianSchemes {default Gauss linear corrected;}
interpolationSchemes {default linear;}
snGradSchemes {default corrected;}
wallDist {method meshWave;}
`,
  'system/fvSolution':
    header('fvSolution') +
    `solvers
{
 p {solver PCG; preconditioner DIC; tolerance 1e-13; relTol 0;}
 U {solver smoothSolver; smoother symGaussSeidel; tolerance 1e-13; relTol 0;}
}
SIMPLE {nNonOrthogonalCorrectors 0; pRefCell 0; pRefValue 0;}
relaxationFactors {fields {p 0.3;} equations {U 0.9;}}
`,
  '0/U':
    header('U', 'volVectorField') +
    `dimensions [0 1 -1 0 0 0 0];
internalField uniform (0 0 0);
boundaryField
{
 left {type cyclic;} right {type cyclic;}
 floor {type fixedValue; value uniform (0 0 0);}
 plate {type fixedValue; value uniform (1 0 0);}
 z {type empty;}
}
`,
  '0/p':
    header('p', 'volScalarField') +
    `dimensions [0 2 -2 0 0 0 0];
internalField uniform 0;
boundaryField
{
 left {type cyclic;} right {type cyclic;}
 floor {type zeroGradient;} plate {type zeroGradient;}
 z {type empty;}
}
`,
}

const fixtures = {
  ngspice: {
    'case.cir': `RC step
V1 i 0 DC 1
R1 i o 1k
C1 o 0 1u IC=0
.tran 2u 5m 0 2u uic
.meas tran rc1 FIND v(o) AT=1m
.meas tran rc5 FIND v(o) AT=5m
.end
`,
  },
  calculix: {
    'case.inp': `*HEADING
10 mm cube traction
*NODE
1,0,0,0
2,10,0,0
3,10,10,0
4,0,10,0
5,0,0,10
6,10,0,10
7,10,10,10
8,0,10,10
*ELEMENT,TYPE=C3D8,ELSET=EALL
1,1,2,3,4,5,6,7,8
*NSET,NSET=LEFT
1,4,5,8
*NSET,NSET=FRONT
1,2,5,6
*NSET,NSET=BOTTOM
1,2,3,4
*NSET,NSET=RIGHT
2,3,6,7
*MATERIAL,NAME=TEST
*ELASTIC
200000.,0.3
*SOLID SECTION,ELSET=EALL,MATERIAL=TEST
*BOUNDARY
LEFT,1,1
FRONT,2,2
BOTTOM,3,3
*STEP
*STATIC
*CLOAD
RIGHT,1,25.
*NODE PRINT,NSET=RIGHT
U
*END STEP
`,
  },
  openfoam: couette,
  'kicad-cli': {
    'cross.kicad_pcb': `(kicad_pcb (version 20240108) (generator swort)
 (general (thickness 1.6))
 (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
 (net 0 "") (net 1 "A") (net 2 "B")
 (gr_rect (start 0 0) (end 30 30) (stroke (width 0.05)(type default)) (fill none) (layer "Edge.Cuts"))
 (segment (start 5 15) (end 25 15) (width 0.4) (layer "F.Cu") (net 1))
 (segment (start 15 5) (end 15 25) (width 0.4) (layer "F.Cu") (net 2))
(footprint "PAD0" (layer "F.Cu") (at 5 15) (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "A")))
(footprint "PAD1" (layer "F.Cu") (at 25 15) (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "A")))
(footprint "PAD2" (layer "F.Cu") (at 15 5) (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 2 "B")))
(footprint "PAD3" (layer "F.Cu") (at 15 25) (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 2 "B")))
)
`,
    'clear.kicad_pcb': `(kicad_pcb (version 20240108) (generator swort)
 (general (thickness 1.6))
 (layers (0 "F.Cu" signal) (31 "B.Cu" signal) (44 "Edge.Cuts" user))
 (net 0 "") (net 1 "A") (net 2 "B")
 (gr_rect (start 0 0) (end 30 30) (stroke (width 0.05)(type default)) (fill none) (layer "Edge.Cuts"))
 (segment (start 5 15) (end 25 15) (width 0.4) (layer "F.Cu") (net 1))
 (segment (start 15 5) (end 15 11) (width 0.4) (layer "F.Cu") (net 2))
(footprint "PAD0" (layer "F.Cu") (at 5 15) (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "A")))
(footprint "PAD1" (layer "F.Cu") (at 25 15) (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 1 "A")))
(footprint "PAD2" (layer "F.Cu") (at 15 5) (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 2 "B")))
(footprint "PAD3" (layer "F.Cu") (at 15 11) (pad "1" smd rect (at 0 0) (size 1 1) (layers "F.Cu") (net 2 "B")))
)
`,
  },
  avl: {
    'ar1.avl': `Rectangular wing AR 1
0.0
0 0 0.0
1 1.0 1
0.25 0.0 0.0
SURFACE
Test
8 1.0 16 1.0
YDUPLICATE
0
SECTION
0 0 0 1 0
NACA
0012
SECTION
0 5e-1 0 1 0
NACA
0012
`,
    'ar2.avl': `Rectangular wing AR 2
0.0
0 0 0.0
2 1.0 2
0.25 0.0 0.0
SURFACE
Test
8 1.0 16 1.0
YDUPLICATE
0
SECTION
0 0 0 1 0
NACA
0012
SECTION
0 10e-1 0 1 0
NACA
0012
`,
    'ar3.avl': `Rectangular wing AR 3
0.0
0 0 0.0
3 1.0 3
0.25 0.0 0.0
SURFACE
Test
8 1.0 16 1.0
YDUPLICATE
0
SECTION
0 0 0 1 0
NACA
0012
SECTION
0 15e-1 0 1 0
NACA
0012
`,
  },
}
const runs = {
  ngspice: [
    ['ngspice', ['-v']],
    ['ngspice', ['-n', '-b', 'case.cir']],
  ],
  calculix: [['ccx', ['case']]],
  openfoam: [
    ['simpleFoam', ['-help']],
    ['blockMesh', ['-help']],
    ['blockMesh', []],
    ['simpleFoam', []],
  ],
  'kicad-cli': [
    ['kicad-cli', ['version']],
    ...['clear', 'cross'].map((stem) => [
      'kicad-cli',
      [
        'pcb',
        'drc',
        '--severity-error',
        '--format',
        'json',
        '--output',
        stem + '.json',
        stem + '.kicad_pcb',
      ],
    ]),
  ],
  avl: [1, 2, 3].map((i) => [
    'avl',
    ['ar' + i + '.avl'],
    'OPER\nA A 0\nX\nST\nslope' + i + '.st\n\nQUIT\n',
  ]),
}
const unavailable = 'Executable unavailable. Check the local installation.'
function execute(dir, step, ms) {
  const [binary, args, input = ''] = step
  const env = {
    PATH: process.env.PATH.split(path.delimiter)
      .filter((p) => path.isAbsolute(p))
      .join(path.delimiter),
    LC_ALL: 'C',
    HOME: dir,
    TMPDIR: dir,
    XDG_CONFIG_HOME: dir,
    XDG_CACHE_HOME: dir,
    OMP_NUM_THREADS: '1',
    OPENBLAS_NUM_THREADS: '1',
  }
  // These variables come only from the explicitly configured host environment.
  for (const key of [
    'WM_PROJECT_DIR',
    'WM_PROJECT_VERSION',
    'FOAM_ETC',
    'FOAM_LIBBIN',
    'LD_LIBRARY_PATH',
    'UCX_VFS_ENABLE',
    'SystemRoot',
  ])
    if (process.env[key]) env[key] = process.env[key]
  return new Promise((resolve, reject) => {
    const child = execFile(
      binary,
      args,
      {
        cwd: dir,
        windowsHide: true,
        shell: false,
        env,
        timeout: ms,
        killSignal: 'SIGKILL',
        maxBuffer: 1024 * 1024,
      },
      (e, out, err) => {
        if (e) {
          const reason =
            e.code === 'ENOENT'
              ? unavailable
              : e.killed
                ? 'Solver exceeded the run budget.'
                : binary + ' did not complete.'
          reject(Error(reason))
          return
        }
        resolve(out + '\n' + err)
      }
    )
    child.stdin?.on('error', () => {})
    child.stdin?.end(input)
  })
}
async function parse(id, logs, read) {
  if (id === 'ngspice') {
    const version = extract(logs[0], /ngspice-([\d.]+)/)
    const obs = ['rc1', 'rc5'].map((k) =>
      Number(extract(logs[1], new RegExp('^' + k + '\\s*=\\s*' + number, 'm')))
    )
    return [version, obs]
  }
  if (id === 'openfoam') {
    const version = logs
      .slice(0, 2)
      .map((v) => extract(v, /OpenFOAM[^\n]*?\b(\d{4})\b/) + '.' + extract(v, /patch=(\d+)/))
    if (version[0] !== version[1] || !/^1912\./.test(version[0]))
      throw Error('Requires matching OpenFOAM v1912 utilities.')
    const field = extract(
      await read('120/U'),
      /internalField\s+nonuniform\s+List<vector>\s+48\s+\(([\s\S]+?)\)\s*;/
    )
    const vals = [
      ...field.matchAll(
        new RegExp('\\(\\s*' + number + '\\s+' + number + '\\s+' + number + '\\s*\\)', 'g')
      ),
    ]
    if (vals.length !== 48) throw Error('Wrong field size.')
    return [
      version[0],
      [
        Math.max(...vals.map((m, i) => Math.abs(Number(m[1]) - (Math.floor(i / 4) + 0.5) / 12))),
        Math.max(...vals.map((m) => Math.hypot(+m[2], +m[3]))),
      ],
    ]
  }
  if (id === 'avl') {
    const versions = logs.map((x) =>
      extract(x, /Athena Vortex Lattice\s+Program\s+Version\s+([0-9.]+)/)
    )
    if (new Set(versions).size !== 1) throw Error('Mixed AVL versions.')
    const obs = []
    for (const i of [1, 2, 3]) {
      const file = await read('slope' + i + '.st')
      if (!file.includes('Rectangular wing AR ' + i) || !/# Vortices =\s+256\b/.test(file))
        throw Error('Unexpected wing resolution.')
      obs.push((Number(extract(file, new RegExp('\\bCLa\\s*=\\s*' + number))) * Math.PI) / 180)
    }
    return [versions[0], obs]
  }
  if (id === 'calculix') {
    const version = extract(logs[0], /CalculiX Version\s+([0-9.]+)/)
    if (!logs[0].includes('Job finished')) throw Error('Incomplete analysis.')
    const displ = await read('case.dat')
    const row = displ.match(
      new RegExp('^\\s*7\\s+' + number + '\\s+' + number + '\\s+' + number + '\\s*$', 'm')
    )
    if (!row) throw Error('Node 7 missing.')
    return [version, row.slice(1).map(Number)]
  }
  if (id === 'kicad-cli') {
    const version = extract(logs[0], /^(\d+\.\d+\.\d+)/m)
    const reports = await Promise.all(
      ['clear', 'cross'].map(async (s) => {
        const r = JSON.parse(await read(s + '.json'))
        if (
          r.source !== s + '.kicad_pcb' ||
          r.kicad_version !== version ||
          !Array.isArray(r.violations) ||
          !Array.isArray(r.unconnected_items)
        )
          throw Error('Unexpected DRC output.')
        return r
      })
    )
    return [
      version,
      [
        reports[0].violations.length,
        reports[1].violations.filter((v) => v.type === 'tracks_crossing' && v.severity === 'error')
          .length,
        reports[1].violations.filter((v) => v.type !== 'tracks_crossing').length,
        reports[0].unconnected_items.length + reports[1].unconnected_items.length,
      ],
    ]
  }
  throw Error('Unknown reference')
}
function fixture(id) {
  if (typeof id !== 'string' || !Object.hasOwn(fixtures, id)) throw Error('Unknown reference')
  return structuredClone({ files: fixtures[id], steps: runs[id] })
}
let active = 0
async function run(id) {
  const { files, steps } = fixture(id)
  const d = drivers.find((x) => x.driver === id)
  const base = {
    schema: 'swort.driver.run/1',
    driver: id,
    caseId: d.caseId,
    fixtureSha256: digest(JSON.stringify({ files, steps })),
    observation: 'software reference only',
  }
  if (active >= 2) throw Error('Reference runner is busy.')
  active++
  let dir
  try {
    dir = await mkdtemp(path.join(os.tmpdir(), 'swort-check-'))
    for (const [file, data] of Object.entries(files)) {
      const f = path.join(dir, file)
      await mkdir(path.dirname(f), { recursive: true })
      await writeFile(f, data, { flag: 'wx' })
    }
    const stop = Date.now() + 40000
    const logs = []
    for (const step of steps) {
      const left = stop - Date.now()
      if (left <= 0) throw Error('Solver exceeded the run budget.')
      logs.push(await execute(dir, step, Math.min(20000, left)))
    }
    const read = async (file) => {
      const p = path.join(dir, file)
      if ((await stat(p)).size > 1024 * 1024) throw Error('Unexpected file size.')
      return readFile(p, 'utf8')
    }
    const [version, values] = await parse(id, logs, read)
    const result = assess(id, values)
    return {
      ...base,
      version,
      ...result,
      outputSha256: digest(JSON.stringify({ version, values })),
    }
  } catch (e) {
    const known = new Set([
      unavailable,
      'Solver exceeded the run budget.',
      'Requires matching OpenFOAM v1912 utilities.',
      'ngspice did not complete.',
      'ccx did not complete.',
      'avl did not complete.',
      'blockMesh did not complete.',
      'simpleFoam did not complete.',
      'kicad-cli did not complete.',
    ])
    return {
      ...base,
      version: null,
      metrics: [],
      status: e.message === unavailable ? 'unavailable' : 'fail',
      reason: known.has(e.message) ? e.message : 'The solver output could not be verified.',
    }
  } finally {
    active--
    if (dir) await rm(dir, { force: true, recursive: true, maxRetries: 3 })
  }
}
async function cli(argv) {
  const [id, option] = argv
  if (argv.length > 2 || !id || (option && option !== '--fixture') || (id === 'all' && option))
    throw Error('Use a driver ID [--fixture] or all.')
  if (option) return console.log(JSON.stringify(fixture(id), null, 2))
  const results = []
  for (const key of id === 'all' ? drivers.map((d) => d.driver) : [id]) results.push(await run(key))
  console.log(JSON.stringify(id === 'all' ? results : results[0], null, 2))
  if (results.some((x) => x.status !== 'pass')) process.exitCode = 1
}
if (require.main === module)
  cli(process.argv.slice(2)).catch((e) => {
    console.error(e.message)
    process.exitCode = 2
  })
module.exports = { drivers, run, fixture }
