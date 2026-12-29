# FlightTrace 89 · Adaptive XR section review

The offline command selects triangles for refinement from their contribution to uncertainty in **one dimensionless vertical pressure load**. It starts from the 96-part XR recipe and reruns the section solve. Run it on demand when a tighter interval warrants the extra work. It uses one BLAS thread and does no network work.

## Reproduce

From the release root with Node 24, Python 3.12, NumPy and SciPy, keep Python assertions enabled.

~~~sh
python3 -B tools/adapt89.py --stock
python3 -B tools/adapt89.py --p26
python3 -B tools/adapt89.py --design docs/866/XR-AHE-1-86.6.json --radius 0.000025 --budget 3000
python3 -B tools/adapt89.py --stock --compare
python3 -B tools/adapt89.py --p26 --compare
python3 -B compiler/test_adapt89.py
~~~

The default absolute radius target is 0.00001. The default vertex cap equals one uniform refinement of the actual starting mesh. A custom cap must be at least the starting size and at most 8,192. Refinement stops after at most nine splits along any lineage. A hold exits with code 1. Any interval returned on hold is diagnostic. To exercise a hold, use `--stock --budget 954 --radius 1e-8`.

The diagnostic `--compare` option and the test suite run larger solves **outside that cap**. Skip these on a hot machine. The cap counts linear mesh vertices, not bytes, total work, temperature or quadratic unknowns. Pressure review in the browser should never launch these comparisons automatically.

## Measured on the installed 96-part XR

Each run verified the source archive, nine repair checks and the cut at 350.5 mm, yielding 1,897 segments from P26, P31 and P32. The second recipe translates P26 by +1 mm on z. [Machine-readable results](adapt89.json) include the section, recipe and mesh fingerprints, every refinement, exact reported endpoints and host details.

| Case and method | Vertices | Quadratic nodes per field | Checked radius | Meets target |
|---|---:|---:|---:|:---:|
| Stock · 89 | 3,650 | 14,297 | 8.690e−6 | Yes |
| Stock · earlier P1 marking | 3,653 | 14,360 | 1.233e−5 | No |
| Stock · uniform once | 3,655 | 14,298 | 4.923e−5 | No |
| Stock · uniform twice | 14,298 | 56,548 | 9.033e−6 | Yes |
| P26 · 89 | 3,648 | 14,279 | 8.936e−6 | Yes |
| P26 · earlier P1 marking | 3,650 | 14,343 | 1.314e−5 | No |
| P26 · uniform once | 3,651 | 14,282 | 5.054e−5 | No |
| P26 · uniform twice | 14,282 | 56,484 | 9.434e−6 | Yes |

At the same vertex cap, the new marking yielded a **5.67×** tighter radius than one uniform split on stock and **5.66×** on P26. The ratios versus earlier goal marking were **1.42×** and **1.47×**. All use the same final 32-sweep quadratic reconstruction and outward-rounded checker. Compared with two uniform splits meeting the target, final vertex counts dropped about **74.5%** for both. We tried several marking fractions on these cases and kept the earlier 40% setting. These cases do not establish performance on unseen geometry.

The adaptive solves visited 9,414 and 9,412 linear vertices in aggregate over five meshes, plus their quadratic reconstructions. A uniform solve needs no intermediate field solves. Adaptive refinement here costs more time than one uniform split. Timings in the JSON are single Linux x86-64 observations. They cannot establish a speedup, M2 temperature or energy savings. The field `elapsed_ms` covers refinement, solution and checking after initial meshing. Each uniform row times that level from its parent mesh. The root `total_ms` includes extraction and initial meshing, excluding interpreter startup, optional controls and JSON serialization.

A separate quadratic finite-element solve on a perturbed mesh after six conventional goal-directed refinements gave −0.0373909864384 on stock (49,890 unknowns including boundary values) and −0.0320375009194 on P26 (50,328). Every corresponding interval enclosed its reference. These controls share geometry and operators with the primary code. They are numerical cross-checks, not measured flight data or proofs.

## What changed

We use the [harmonic model, flux sphere and two scalar shifts](../compiler/amr/METHOD.md) and the [quadratic reconstruction](../compiler/sharp/METHOD.md). Previous marking used the linear residual and a simpler bound. The new score decomposes the radius **after** the quadratic reconstruction and optimization. With the notation of the first document, one triangle contributes

    S_T = |T|/24 · Σ_{σ=±1} Σ_{edge midpoints}
          [ λσ |P|² + (λσ |b|² + σ b·H b)/(λσ² − h²) ].

For admissible shifts, the inverse in the shifted bound is positive definite. The two signs contribute nonnegative terms. Summing the three midpoint samples integrates the quadratic terms exactly in real arithmetic. The factor 1/24 combines the midpoint weight, the factor 1/4 in the shift bound and averaging both signs. Floating-point scores are heuristic. Only a fresh outward-rounded evaluation can release a result. The tests deliberately substitute zero scores and check that a failed enclosure stays on hold.

The planner ranks triangles by descending score, targeting 40% of its sum. Each edge inherits the earliest rank of either incident triangle. The earliest rank touching a triangle propagates to its longest edge until stable. At any rank cutoff the activated edges match longest-edge closure for that prefix. Counting them predicts the exact number of new vertices, so the planner can shorten the prefix to fit the cap. The implementation checks that count after every actual split. This policy does not solve global optimal mesh selection.

## Scope

The trusted local pipeline re-extracts the geometry and uses a fixed, normalized, 40-panel envelope. All refinements preserve this polygon. The result is conditional on the documented arithmetic, mesh and boundary assumptions. It bounds the spatial and numerical error for the prescribed two-dimensional harmonic problem only. It excludes CAD-to-polygon error, gaps bridged by the envelope, viscous effects, turbulence, wake, outer-boundary modeling error and 3D aircraft behavior. The check has no airworthiness or flight-safety meaning. Different designs require their own fresh run.

[Park's NASA study](https://ntrs.nasa.gov/citations/20030002229) and the references in the model notes establish prior work on goal-oriented refinement. Here the engineering change is tying refinement to this particular checked output and fitting the edge closure to an explicit vertex cap. No claim of mathematical priority is made.
