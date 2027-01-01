'use strict'
// The same tolerances and reference values drive local checks and the static registry.
// Only normalized numerical observations are archived here. No native tool is loaded in the page.
;(() => {
  const specs = [
    {
      driver: 'ngspice',
      name: 'ngspice',
      caseId: 'EE-01',
      domain: 'Circuits',
      title: 'RC step response',
      kind: 'Analytical',
      inputs:
        '1 V step, 1 kΩ series resistance, 1 µF to ground, 0 V initial charge. Maximum step 2 µs.',
      output: 'Capacitor voltage at one and five time constants.',
      reference:
        'V(t) = 1 − exp(−t / RC). The absolute numerical allowance is 1 µV at both sample times.',
      limit: 'Ideal elements only. No switch, motor or parasitic effects are exercised.',
      source: 'ngspice documentation',
      url: 'https://ngspice.sourceforge.io/docs.html',
      targets: [
        ['At 1 ms', 'V', 1 - Math.exp(-1), 1e-6],
        ['At 5 ms', 'V', 1 - Math.exp(-5), 1e-6],
      ],
    },
    {
      driver: 'openfoam',
      name: 'OpenFOAM',
      caseId: 'CFD-01',
      domain: 'Flow',
      title: 'Parallel plate shear',
      kind: 'Analytical',
      inputs:
        'Laminar Couette flow, 1 m plate spacing, top plate at 1 m/s, bottom fixed, ν = 0.01 m²/s. Periodic streamwise boundaries. 4 × 12 × 1 cells and 120 SIMPLE iterations.',
      output:
        'Maximum absolute streamwise discrepancy and maximum transverse speed across all 48 cells.',
      reference:
        'At each cell center the exact steady solution is u = y / H times the plate speed, with zero transverse velocity.',
      limit:
        'A linear field on an orthogonal grid tests the setup and solver. It cannot validate separation, turbulent drag or mesh independence on a new geometry.',
      source: 'OpenFOAM solver documentation',
      url: 'https://www.openfoam.com/documentation/guides/latest/doc/guide-applications-solvers-incompressible-simpleFoam.html',
      targets: [
        ['Max |Δu|', 'm/s', 0, 1e-6],
        ['Max crossflow', 'm/s', 0, 1e-8],
      ],
    },
    {
      driver: 'avl',
      name: 'AVL',
      caseId: 'AERO-01',
      domain: 'Aerodynamics',
      title: 'Rectangular wing lift slope',
      kind: 'Wind tunnel',
      inputs:
        'Three smooth NACA 0012 rectangular wings with aspect ratios 1, 2 and 3. Zero incidence, incompressible model, 8 × 16 panels per half wing including both tips by symmetry.',
      output: 'Lift coefficient derivative at zero angle, converted from per radian to per degree.',
      reference:
        'Jones, NACA RM L52G18, printed p. 4, smooth wings at Re = 3 million. Half the last reported digit (0.0005 per degree) tests agreement at the table’s printed resolution.',
      limit:
        'This comparison uses printing precision alone. The tunnel support effects, viscous effects and measurement uncertainty remain unresolved. A mismatch indicates disagreement at that resolution, not solver malfunction.',
      source: 'NASA NTRS 19930087204',
      url: 'https://ntrs.nasa.gov/citations/19930087204',
      targets: [
        [1, 0.029],
        [2, 0.044],
        [3, 0.057],
      ].map(([a, ref]) => ['AR ' + a, '1/deg', ref, 0.0005]),
    },
    {
      driver: 'calculix',
      name: 'CalculiX',
      caseId: 'FEA-01',
      domain: 'Structures',
      title: 'Uniaxial elastic cube',
      kind: 'Analytical',
      inputs:
        'One 10 mm C3D8 cube. E = 200 GPa, ν = 0.30. Symmetry constraints on the three coordinate planes. The opposite X face receives four equal nodal loads of 25 N.',
      output: 'Three corner displacements at node 7.',
      reference:
        'Uniform stress is 1 MPa. Axial displacement is FL / EA and both lateral displacements equal −ν times the axial value.',
      limit:
        'This homogeneous patch test does not address bending, buckling, contact, print layers or failure loads.',
      source: 'CalculiX documentation',
      url: 'https://www.calculix.de/',
      targets: [
        ['Axial X', 'mm', 5e-5, 1e-10],
        ['Lateral Y', 'mm', -1.5e-5, 1e-10],
        ['Lateral Z', 'mm', -1.5e-5, 1e-10],
      ],
    },
    {
      driver: 'kicad-cli',
      name: 'KiCad CLI',
      caseId: 'PCB-01',
      domain: 'PCB',
      title: 'Track crossing detection',
      kind: 'Fault injection',
      inputs:
        'Two 30 × 30 mm boards with four labeled pads, two nets and 0.4 mm tracks on front copper. The second board extends net B across net A.',
      output: 'Error-level design rule counts and unconnected items in two JSON reports.',
      reference:
        'The control must yield no errors. The crossing board must report exactly one tracks_crossing error, with no other errors or opens.',
      limit:
        'This is a positive and negative control for a single design rule. Warnings, other constraints, signal integrity and manufacturability are outside this case.',
      source: 'KiCad command line documentation',
      url: 'https://docs.kicad.org/10.0/en/cli/cli.html',
      targets: [
        ['Control errors', 'count', 0, 0],
        ['Crossings', 'count', 1, 0],
        ['Other errors', 'count', 0, 0],
        ['Opens', 'count', 0, 0],
      ],
    },
  ]
  const freeze = (o) => {
    for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v)
    return Object.freeze(o)
  }
  const drivers = freeze(specs)
  const assess = (id, values) => {
    const d = drivers.find((row) => row.driver === id)
    if (
      !d ||
      !Array.isArray(values) ||
      values.length !== d.targets.length ||
      !Array.from(values).every(Number.isFinite)
    )
      throw Error('Missing or invalid solver observations.')
    const metrics = d.targets.map(([name, unit, expected, tolerance], i) => {
      const actual = values[i],
        error = actual - expected
      return { name, unit, expected, actual, error, tolerance, pass: Math.abs(error) <= tolerance }
    })
    return { status: metrics.every((m) => m.pass) ? 'pass' : 'fail', metrics }
  }
  const records = freeze(
    [
      {
        driver: 'ngspice',
        version: '44.2',
        fixtureSha256: '9b712de4a9fbff16435fbc793b7a67bc38cf89d6c1e0bc935f641d388de5e0f8',
        outputSha256: '806b04ada4ab9feaf15a77c0d6072a0b3e397887abe3e588cb68f1d78589f47f',
        values: [0.6321206, 0.9932621],
      },
      {
        driver: 'openfoam',
        version: '1912.200626',
        fixtureSha256: 'c0d10143813ba698c71a87bf4d2d13fcfdfcc6b01a603e624455cf8f22cd2281',
        outputSha256: '2f1cc063fa52532f2d85417844a9150ffcb2e344a6b4bb0f6a0535bf6aaf7e5c',
        values: [3.4266666171234306e-9, 3.22186798899e-15],
      },
      {
        driver: 'avl',
        version: '3.40',
        fixtureSha256: '035d16fe292e23028914dd0bc9570ca1dfcaefd6ddf460bbfbda07ecb95f56db',
        outputSha256: 'f68e61e04a0873a421d1c36f9ac974c088b55fb6998c84a6aac5e0721f6d79f0',
        values: [0.025483744394586925, 0.04318422789649017, 0.05488978467047323],
      },
      {
        driver: 'calculix',
        version: '2.23',
        fixtureSha256: '56b617d778f30ec2ca7e85322dbed97670a03c56114c191c40cfd6f1c1496d1e',
        outputSha256: '794760c4a715d4d3a311c0bd4d101a7aa569068e65435d94ccd5505f80ff2643',
        values: [5e-5, -1.5e-5, -1.5e-5],
      },
      {
        driver: 'kicad-cli',
        version: '10.0.8',
        fixtureSha256: 'cfd3a612f2f8dcc28304cca434201923cec08eac9c4b844739dbdce0ab72b838',
        outputSha256: 'bb1108d4fc22d16ae96aca375bfc27a06471362d6fe15f8fd3f6e0086c124dce',
        values: [0, 1, 0, 0],
      },
    ].map((r) => ({
      ...r,
      caseId: drivers.find((d) => d.driver === r.driver).caseId,
      ...assess(r.driver, r.values),
    }))
  )
  const api = Object.freeze({ drivers, assess, records })
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else globalThis.SWORTDrivers77 = api
})()
