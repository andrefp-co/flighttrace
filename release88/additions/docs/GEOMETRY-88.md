# FlightTrace 88 · Changed geometry review

FlightTrace checks an ordered plane cut against the current assembly. A separate offline pressure experiment transfers existing fields to a changed section and derives a new interval. Passing one check gives no automatic approval for the other.

## Independent section review

```js
const verify = require('./geometry88').create()
const receipt = verify.verify(parts, candidateSection, 350.5)
```

The browser entry point is `FTGeometry88.create()`. Supply a complete array of resolved parts in assembly order, the section from the producer, and a station in millimetres. Use ordinary local data with private, non-shared coordinate arrays. The caller is responsible for resolving joints and supplying the authoritative geometry. For another project use a new verifier or call `reset()`.

On the first check the verifier independently classifies every triangle. Bits identify the vertices strictly above the plane. The six mixed masks choose two directed edges from a lookup table. Each later call reads the active vertex bytes again. Changed parts are checked in blocks of at most 128 triangles. Only byte-identical blocks at the same station can inherit the original world-space intersections. Changing the station forces a fresh pass.

The verifier recomputes the ordered contributor list, chord, origin and vertical datum. It checks every output coordinate in original edge order, including signed zero, regardless of how few triangles changed. Changing one extreme can move every normalized point. Omitting or reintroducing a part can change the intersection list. Failure throws before committing a new private snapshot. An edit to an irrelevant part can produce a nonempty `changed` list with `sectionChanged` false.

The receipt summarizes one successful local check. A recipient needs authoritative inputs and must rerun the checker. The receipt alone is no proof of authorship or integrity. This check establishes exact agreement with the specified binary64 cut under ordinary JavaScript arithmetic. A shared conceptual error in the slicing convention remains possible.

| Repaired XR workload | Result |
|---|---:|
| 96 individual vertical edits, 3 entrants, 99 restorations and initial assembly | 199 checks |
| Changed section transitions including undo | 12 |
| Normalized coordinate comparisons | 1,518,224 |
| Triangles classified by the independent checker | 1,597,186 |
| Triangle classifications reused | 102,050,372 |

Run `node --test tests/geometry88.test.cjs`. The engineering workspace adds `node --test tests/xr-geometry88.test.cjs` on the real assembly. Its timers measure verification and reference extraction separately. Candidate production, loading and the test's deep comparison are outside those timers. Reading every active coordinate is still linear in input size. Each verifier retains one private set of active positions, about 18.75 MB for 520,842 triangles in binary32, plus intersection data.

## A new interval for a changed XR polygon

In the engineering workspace, run with Python assertions enabled, NumPy, SciPy and Node.

```sh
python3 -B tools/pressure88.py --p26 --save p26.json
python3 -B tools/pressure88.py --p26 --check p26.json
python3 -B compiler/test_pressure88.py
```

Substitute `--design path/to/project.json` for `--p26` to supply an XR design. The command re-extracts the section at 350.5 mm using the 87 native loader. It requires nine verified repairs, 96 parts, the original three contributors and 1,897 segments. It recomputes the normalized 81-vertex polygon with 40 cosine intervals, retaining the prescribed rounding to multiples of 2⁻²⁸. Results apply strictly to this polygon and the two-dimensional harmonic vertical load with slope 1/16.

1. Validate the installed 87 mesh and archived fields. Use the existing triangulation as a template. Move the body vertices to the changed polygon, retain the outer box and propagate the two levels of edge midpoints through their original parents.
2. Require a simple x-monotone polygon inside the box. On the resulting 2⁻³⁰ grid, Python integer determinants must be strictly positive on every triangle. This checks for local folds. The original conforming connectivity and matching boundary order are trusted. Under those assumptions the unchanged outer boundary and simple inner boundary have degree one in the fluid and zero elsewhere. Every positively oriented preimage contributes one, excluding interior overlap.
3. Reconstruct the four archived fields as starting values. Apply 64 momentum-assisted diagonal residual updates on the 1,481-node mesh. With diagonal stiffness matrix contribution Δ and the four-column residual R, use `step = 0.88 step + 0.64 Δ⁻¹ R` and add the step to the current fields. Hold the prescribed primal and adjoint boundary traces fixed.
4. Use the existing quadratic recovery on 5,759 degrees of freedom per field with 64 further sweeps. Recompute the outward-rounded primal, dual and pressure enclosure on the changed geometry. Acceptance depends on this fresh enclosure. A poorly converged predictor can cause a hold. The claimed interval must contain the enclosure and meet the exact radius budget of 0.000065.

The receiver uses sparse matrix products and interval arithmetic. It pays for a full section extraction and does not use a new sparse factorization, adaptive remeshing or a fresh solve for each original field. The small JSON claim depends on the trusted installed code, source archive and 87 seed packet.

### P26 moved 1 mm vertically

| Quantity | Value |
|---|---:|
| Radius after simple transfer and 64 quadratic sweeps | 0.0002864535223 |
| Radius with coarse correction before those sweeps | 0.0000588103208 |
| Enclosure, rounded outward for display | [−0.032104163181, −0.031986542538] |
| Direct quadratic comparison on 50,328 degrees of freedom | −0.0320375009194 |

The original pressure interval and an overwide claim were both rejected. The independent comparison rebuilt the mesh with perturbed interior points, performed six adaptive refinements and solved the quadratic problem directly. Both calculations share the same model, geometry projection and numerical environment. Moving P31 vertically by 1 mm folded an element in the transferred mesh. The correct action is a fresh mesh and regenerated evidence.

The separate pressure experiment is conditional on the installed sources, conforming geometry and IEEE arithmetic assumptions in `compiler/amr/METHOD.md` and `compiler/sharp/METHOD.md`. Projection error against CAD, viscosity, circulation, three-dimensional flow, structural safety and hardware validation remain outside the bound. The result provides no aircraft release or claim of mathematical priority.
