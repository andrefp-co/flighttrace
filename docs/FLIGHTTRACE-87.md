# FlightTrace 87 · Continuum revision review

This release connects Continuum to the 86.6 engineering build. The public example uses synthetic geometry. The engineering tests used the actual registered XR-AHE-1 assembly, 96 parts and 520,842 triangles after the nine reviewed repairs. The raw source contained 520,873 triangles.

## What changed

- An edit revisits mesh identity, vertex bytes, classification, materials and incidence. Unchanged projected strips and wing calculations may be reused. The 86.6 repair checks still apply.
- A section tracks both the previous and current geometry. A part moving into the plane invalidates an earlier cut, even when every previous contributor stayed fixed. The 350.5 mm cut of the repaired example has 1,897 segments.
- The review brings together mass, balance, aerodynamic properties, lift, linked electrical and thermal results, bill of materials, an illustrative steady cruise calculation and two cantilever beam models. Airworthiness and manufacturing decisions remain separate.
- The 6-DOF integrator reuses temporary arrays and evaluates every integration stage. The coupled version updates energy and temperature at every substep. It retains the allocating path for coupled external callbacks. No saved trajectory supplies an answer.
- **Compare full rerun** rebuilds the active design and checks all returned fields of that review. Arrays, field names, signed zero and exact finite numbers matter. On mismatch the review goes on hold and the caches clear. The button excludes time histories and the separate pressure solve.

## Measurements

Three consecutive trials per workload on a shared Linux x86-64 host, Node 24.24. Each row divides the baseline median duration by the candidate median duration. Measurements include one CAD load per path and the first build. They exclude launching Node, instrumentation that compares output trees, report writing, browser rendering and optional external tools. All timings are local wall clock. The [timing record](timings87.json) provides individual runs.

| Workload | Baseline | FlightTrace 87 | Speedup |
|---|---:|---:|---:|
| Shared 86.6 review calculations, initial model and 110 edits | 3.737 s | 2.779 s | 1.34× |
| Expanded 87 review, initial model and 110 edits, full rebuild vs incremental | 16.592 s | 4.282 s | 3.88× |
| 96 flight simulations across six revisions, original 86.6 vs 87 | 17.760 s | 7.147 s | 2.48× |

**Trade-offs.** A first expanded review after loading took 327 ms incrementally versus 159 ms for a full rebuild. The incremental path ran first in this initial pair, so runtime warm-up may affect the gap. Three of 110 individual shared-workload cases were slower by median. Enabling the entire expanded review can take longer than running only the legacy subset. The 87 review adds section and beam calculations, lift evidence and a separate cruise estimate. Compare the same scope before projecting savings.

### Workload details

The edit sequence applies separate targets derived from one repaired design. The first 96 target states translate each part 1 mm along Z. Moving to the next target also restores the previous part. Three parts enter the plane in later targets. Other targets change equipment mass and placement, densities, reserve, airspeed, ambient temperature, usable energy and name, followed by restore and repeat. The common path keeps the original 86.6 warm mesh behavior. The expanded reference rebuilds occurrences and bypasses property, wing, section and linked caches. The two expanded paths use the same underlying equations.

Each trial compared 328,560 numeric entries for the common calculations and 1,264,732 for the expanded review, including the base model. There were no differences. Counts include repeated fields, coordinates, inputs and intermediate values returned by the solvers. They are not counts of independent physical predictions.

Flights use eight profiles, six revisions and two power modes. Each trial compared 221,650 retained frames with 10,181,452 numeric state entries plus 8,592 setup and 10,980 model entries, all exact. Flight measurements include trim and integration. Extra reference-only reloads used to break caches between revisions are excluded from both timing totals. Each trajectory is computed anew. Equality establishes reproduction of the 86.6 simulator, including simulated failures and contacts.

A separate 104-edit and 104-undo geometry test matched 1,579,756 normalized coordinates. Of the 96 independent Z moves, 93 preserved this cut. All three deliberately introduced new intersections were detected. This statistic concerns one cut only.

### Pressure evidence

One normalized 2D harmonic pressure-load interval matched the original endpoints exactly. In six rotating, fresh-process rounds the median verification time was 1.741 s vs 8.354 s for the original 56,545-node linear solve, a 4.80× speedup. An optimized quadratic regeneration took 1.596 s, so verification was 9.1% slower against that smaller alternative. These runs include process startup, mesh preparation and evidence handling. The two fields have different representations. The interval alone is comparable.

### Reproduction in the engineering workspace

~~~sh
node --test tests/section87.test.cjs tests/revision87.test.cjs tests/xr87.test.cjs tests/flight-replay87.test.cjs
node tools/measure87.cjs ../SWORT-86.6
node tools/flight-replay87.cjs ../SWORT-86.6
node tools/section-trials87.cjs
python3 -B tools/proof87.py benchmark --rounds 6
~~~

Supply a separate, untouched 86.6 directory for historical comparisons. Without it the two comparison scripts use 87's full calculation path. The Python study requires NumPy and SciPy. To run the complete Node suite from the engineering directory, install the locked dependencies with `npm ci --include=optional`. Use `node --test --test-concurrency=2 tests/*.cjs`. Set `TEST_OPENFOAM=1` with OpenFOAM 1912 installed to include the three native cases.

No hardware measurements of the XR, electricity, dollar savings or new flight approvals follow from these comparisons. There was no paid compute, API, hosting purchase or hardware purchase.
