# FlightTrace 90 · Conforming solid checks

**Use these results for numerical screening only. Structural release remains on hold.** Four of the 96 actual XR parts fit this model. P76 and P77 are adjustable battery stops. P82 and P83 are retaining bars. The other 92 have incompatible surfaces and return a hold. A successful check bounds the numerical solution of a specified discrete elasticity problem. Mesh convergence, installed boundary conditions, material properties and safety margins remain unverified.

## Physical assumptions

The default case is P82, a 76 × 6 × 1.5 mm retaining bar with two 72-sided bore boundaries. The example fixes displacements at all nodes on both hole walls. Three upper midspan nodes share a total downward force of 1 N equally. The controls allow integer loads from 1 to 100 N without asserting the validity of a small-strain model at those loads. Every element uses illustrative isotropic linear elasticity with Young's modulus 2,080 MPa and Poisson ratio 0.30. The Lamé parameters are 1,200 and 800 MPa.

Neither the example modulus nor these ideal restraints come from an installed hardware test. Actual print direction, infill, contact, preload, fasteners, anisotropy, temperature and failure mechanics require separate evidence. The stress output is the maximum absolute Cartesian component. It is unsuitable as a yield criterion. Concentrated loads and ideal constraints can create singular or mesh-dependent peaks.

## Reproduce locally

From the engineering tree, run the regression tests, the checked timing sequence and a separate reference solve.

~~~sh
node --test --test-concurrency=1 tests/fem90.test.cjs tests/xr-fem90.test.cjs
node tools/fem90.cjs
node tools/fem90.cjs --field P82 8 1 | python3 -B tools/fem-reference90.py
~~~

The final command pipes the generated private mesh and fields directly to a second process. Keep the complete field local. The Python reference requires only the standard library. For the full 12-case comparison, run it at 1 N and 3 N on P76, P77, P82 and P83 with eight central divisions. Also run both loads on P82 at four and twelve divisions.

In the browser use the current assembly and retain one session for repeated work.

~~~js
const session = FTFem90.create()
const baseline = session.review(parts, { id: 'P82', loadN: 1 })
const modified = session.review(parts, { id: 'P82', loadN: 3 })
const checked = FTFem90.create().review(parts, { id: 'P82', loadN: 3 }, modified.claim)
~~~

Check status before reading fields. The local session compares every source coordinate before reusing a prepared model. Changing part identity, any coordinate or the subdivision count invalidates the previous stiffness setup. A new force on a fixed mesh scales the unit-load displacement and independently checks every output. The verifier with a supplied claim uses the reported displacement and stress fields directly. A fresh verifier still builds the mesh, stiffness enclosure and a verified inverse norm bound. The structural field is separate from the compact XR design receipt.

## Measurements

[Local measurements](fem90.json) and [independent reference comparisons](fem-reference90.json) include all cases. These examples used Linux x86-64 and Node 24.24.0. Rounding here is for readability.

| XR part | Span divisions | Peak displacement component, mm | Peak stress component, MPa |
|---|---:|---:|---:|
| P76 | 8 | 0.00018389 | 0.02451 |
| P77 | 8 | 0.00018393 | 0.02451 |
| P82 | 4 | 0.00839976 | 0.23687 |
| P82 | 8 | 0.01771332 | 0.38312 |
| P82 | 12 | 0.02803267 | 0.45055 |
| P83 | 8 | 0.01771388 | 0.38311 |

The P82 peak displacement changed by **58%** from eight to twelve central span divisions. These are different meshes with one layer through the thickness. They do not establish convergence. The next engineering control should refine all three dimensions, compare higher-order elements, model contact and finite load patches, then compare with measured deflections.

For P82 with eight divisions, all 186 free displacement values and 3,348 stress values passed. The largest absolute difference against the independent 60-digit rerun was 1.49 × 10⁻¹⁸ mm and 4.45 × 10⁻¹⁵ MPa, rounded upward. Computed algebraic bounds were below 3.49 × 10⁻¹⁴ mm and 2.02 × 10⁻¹⁰ MPa. Across all 12 reference runs, **42,408** scalar comparisons stayed within their bounds. The second implementation uses the same nodes, connectivity, loads and constraints. It computes gradients by independently inverting the element interpolation matrix, assembles in decimal arithmetic and solves by pivoted elimination. This cross-check tests the implementation. The integer inequalities below provide the error bounds.

In one P82 run with the XR already loaded, a fresh checked 3 N solution took 214.95 ms, warm reconstruction with verification took 7.10 ms and warm claim verification took 4.74 ms. A cold claim check took 237.92 ms. Initial setup can cost more than a new solve. These are individual observations under shared host load, with no hardware energy measurement.

## Construction and verification

1. Work directly on the current binary32 part surface in millimetres. Require two Z layers, a rectangular profile, two strictly convex through bores, consistent directed edges and matching cap boundaries. The restricted coordinate range and grid are checked before conversion to integers.
2. Retain all bore segments. Retriangulate the planar region around the holes and subdivide the central span. The oriented cap triangles must have positive area, cancelling interior edges, the same outer and hole boundaries and exactly the original area. The central span accepts four, eight or twelve subdivisions.
3. Extrude each triangle into three linear tetrahedra. A global vertex order gives the same diagonal on each shared prism wall. Check positive determinants, exact extruded volume, interior face cancellation, external face count and the independent boundary-flux volume identity. P82 at eight subdivisions uses 350 nodes and 558 tetrahedra over 672.6104798254892 mm³. These tetrahedra follow the registered faceted material boundary, including both holes. The conservative outer grid from version 89 is never used to compute a stress.
4. Assemble the floating solution with the engineering strain operator, Cholesky factors and residual correction. The checker independently encloses the Lamé bilinear form using integer cofactors and determinants. Every entry uses a fixed-point scale of 2⁹⁶ with an explicit radius for each inexact division. Truncation in either direction is covered.

For stiffness matrix K and candidate inverse R, integer matrix products enclose the row sums of the defect, including every stiffness-entry radius. With the infinity norm, the checker requires

$$q=\lVert I-RK\rVert_\infty < 1.$$

A convergent Neumann series then gives the displacement enclosure

$$\lVert u-\hat u\rVert_\infty \le
\frac{\lVert R\rVert_\infty \lVert f-K\hat u\rVert_\infty}{1-q}.$$

The load uses the exact rational split into thirds. The checker accounts for every residual term and rounds final bounds outward. For each stress row H the error is bounded by the discrepancy of the reported stress from the exact linear map of the submitted displacement plus the absolute row sum of H times the displacement bound. The checker requires errors at most 10⁻⁹ mm and 10⁻⁶ MPa. These are software thresholds, independent of structural design tolerances. A pass never changes the design-release hold.

The verification principle is established prior work. See [Rump, Verification methods, Section 10](https://www.tuhh.de/ti3/rump/intlab/ActaNumerica2010.pdf#page=53) for residual and approximate-inverse bounds and [DOLFINx linear elasticity](https://docs.fenicsproject.org/dolfinx/main/python/demos/demo_elasticity.html) for the isotropic elasticity formulation.
