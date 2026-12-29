# FlightTrace 91 · P82 structural refinement

**Screening only. Flight and structural release remain on hold.** This check applies to the original 96-part Article 14 XR-AHE-1 retaining bar P82. Other components, arbitrary contact, anisotropic print behavior and installed loads are outside this model.

## What changed

In [the earlier check](FEM-90.md), going from eight to twelve central divisions changed the maximum absolute nodal displacement component from 0.01771332 to 0.02803267 mm, about 58%. Each coarse solution satisfied its own discrete equilibrium check. A single layer of constant-strain tetrahedra gave a very stiff bending response.

The new check uses 18-node quadratic wedges, preserves both 72-sided bore profiles and refines the span, width, thickness and mesh near the bores. On P82 the last two peak displacement changes were **0.258% and 0.340%**. A separate finer calculation changed the final value by another **0.142%**. These percentages describe the tested mesh differences. They cannot bound the continuum error.

The 0.387669 mm screening value is about **22 times** the old eight-division prediction. The earlier number should not inform a clearance decision. A useful rough scale check is the Euler–Bernoulli center deflection of a rectangular, doubly clamped 65 mm beam under 1 N, using I = 6(1.5)³/12 mm⁴ and E = 2,080 MPa. It gives PL³/(192EI) ≈ 0.408 mm. That simpler model has different end constraints and omits both holes.

## Same fixture, explicit limitations

The source is the current assembly's P82 surface. The mesh adapter requires an accepted version 90 discrete reference and the reference dimensions, load sites, symmetry, bore positions and volume. The fixed standalone fixture disregards gravity, equipment, neighboring parts and preload. A change to a fastener elsewhere will not propagate into this local boundary condition. The two ideal fixed bore walls, isotropic Lamé coefficients 1,200 and 800 MPa, and three top midspan nodes each carrying one third of a newton downward match the previous study.

Three concentrated forces make the near-field response mesh dependent. Stress samples taken close to singular locations and displacement evaluated at force points need particular caution. Version 91 keeps a **peak stress hold**, tracks the lower face at midspan, and compares a bending stress averaged over material between 9.5 and 19 mm on either side of midspan. This gauge represents the equivalent extreme-fiber axial stress for a linear bending distribution. It uses the volume integral of axial stress multiplied by distance from the neutral plane, divided by total gauge length and second moment of area, then multiplied by 0.75 mm. It is a finite-region diagnostic, unsuitable as a local yield test.

## Measured refinement

[Raw study](mesh-study91.json) · Linux x86-64 · Double precision · Original faceted volume 672.6104798254892 mm³

| Span × width × layers | Free DOFs | Peak nodal component, mm | Lower center, mm | Gauge, MPa | Peak sampled stress component, MPa |
|---|---:|---:|---:|---:|---:|
| 16 × 2 × 1 | 2,037 | 0.378686 | 0.375667 | 0.350580 | 6.526 |
| 24 × 4 × 2 | 5,835 | 0.385362 | 0.381809 | 0.361589 | 8.129 |
| 32 × 4 × 2 | 6,855 | 0.386356 | 0.382637 | 0.362594 | 8.125 |
| 48 × 6 × 3 | 18,389 | 0.387669 | 0.383529 | 0.364432 | 8.902 |
| 48 × 6 × 2 · thickness check | 13,135 | 0.387504 | 0.383400 | 0.364100 | 8.141 |
| 48 × 6 × 4 · thickness check | 23,643 | 0.387722 | 0.383570 | 0.364544 | 9.370 |
| 64 × 8 × 4 · finer check | 35,379 | 0.388220 | 0.383642 | 0.364658 | 9.369 |

The first four rows form the automatic study. Refinement ends after at least three layers and two consecutive changes at or below 0.5% for both displacement measures and 1% for the gauge. A fifth level is available at 64 × 8 × 3. Missing the target returns a hold. The last three rows are separate developer controls. The rising stress under thickness refinement illustrates the remaining peak-stress problem. The old and new element stress sampling rules differ.

## Implementation and checks

1. A Delaunay remesh retains the 72 original edges at each hole and adds a graded outer ring around each bore. Check triangular orientation, edge incidence, box membership, hole edges and reflected volume. One half is solved after exact reflection of the two bore boundaries is verified. Symmetry constrains the normal displacement on the center plane, with one half of the applied forces. A 32 × 4 × 2 independently remeshed **full-domain** control differs by 0.00081% at the largest displacement, 0.00104% at the lower center and 0.00236% in the gauge.
2. The in-plane six-node triangle and three-node thickness line share corner and midside nodes. The three-dimensional stiffness is assembled as sparse products of in-plane and thickness gradient integrals. A 3 × 3 Duffy triangle rule and three-point thickness rule integrate the polynomial stiffness on these affine wedges. A sparse direct solve uses at most 40,000 free degrees of freedom.
3. A separately implemented checker reconstructs shape gradients by polynomial interpolation, with a six-point triangular integration rule and four-point thickness quadrature. It sums internal forces from the Cauchy stress without access to the solver matrix. At 48 × 6 × 3 the largest free imbalance was 3.63 × 10⁻¹² N. The total support reaction was 1.00000000046 N and the relative work gap was 2.93 × 10⁻¹⁰. A prescribed 1 nm displacement corruption failed the check. The two paths share the mesh, fixture and constitutive assumptions. This is a numerical cross-check and does not provide the exact algebraic enclosure available for the smaller tetrahedral model.
4. The API uses one job slot, a bounded recipe, a fixed Python script, a 30-second process timeout, a single numerical thread request and cancellation on elevated pressure when available. A private snapshot lets later requests for identical P82 coordinates reuse the local result, with defensive copying and a fresh geometry check. One Linux integration run took 3.64 s for a fresh check and 0.164 s after an unrelated P26 translation, including assembly reconstruction. These are single elapsed-time observations. Mac energy is unmeasured.

The next validation should replace the ideal point loads with measured contact areas and support conditions, then compare force–displacement measurements with predictions. Keep mesh change, algebraic residual and physical validation as separate quantities.

## Reproduce

Run from a trusted engineering directory with Node.js 24, Python 3.11+, NumPy and SciPy. Start on a cool machine. The extended study uses more memory than the interactive check and is optional.

~~~sh
node --test tests/xr-mesh91.test.cjs
node tools/fem90.cjs --field P82 8 1 | python3 -B tools/mesh91.py
node tools/fem90.cjs --field P82 8 1 | python3 -B tools/mesh-study91.py
~~~

The last two commands are developer tools. They do not monitor system pressure. Avoid running several studies at once. A different triangulation can change the final decimals. No model or solver fields leave the machine.

## References

- [Abaqus, Solid elements](https://docs.software.vt.edu/abaqusv2025/English/?show=SIMACAEELMRefMap%2Fsimaelm-c-solidcont.htm) discusses the stiffness of first-order tetrahedra.
- [COMSOL, Singular loads](https://doc.comsol.com/6.3/doc/com.comsol.help.sme/sme_ug_modeling.05.071.html) describes the limitations of concentrated loads.
- [SciPy, SuperLU sparse factorization](https://docs.scipy.org/doc/scipy/reference/generated/scipy.sparse.linalg.splu.html) documents the numerical solver.
