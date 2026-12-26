# FlightTrace 87 · Verify one XR pressure result

The supported quantity is a normalized vertical pressure load for a 2D harmonic model on a fixed polygon. The plane lies at 350.5 mm and the slope is 1/16. The result says nothing about total wing lift, turbulent flow, drag, real flight performance or airworthiness.

## Run from the Studio root

Use Node 24 and Python 3.12 with NumPy and SciPy. Run with assertions enabled. The local files include the reference witness and source aircraft. No server or network connection is required.

~~~sh
python3 -B tools/proof87.py verify
python3 -B tools/proof87.py verify --design docs/866/XR-AHE-1-86.6.json
python3 -B tools/proof87.py rerun
python3 -B tools/proof87.py full
python3 -B tools/proof87.py benchmark --rounds 6
~~~

With no argument, all modes use the inspected 86.6 recipe with nine repairs. For an edited assembly, replace the example path with a native R14 JSON recipe. A hold means the evidence cannot be used. This check never expands its scope to a changed section. Rebuild the model and obtain fresh evidence for a different geometry.

| Mode | Work on each invocation | Comparison |
| --- | --- | --- |
| verify | Read the local witness, rebuild the mesh, reconstruct four fields, perform 64 local sweeps and recompute outward bounds. No matrix factorization. | The tighter enclosure must lie inside the historical interval. |
| rerun | Solve and refine from the initial mesh, generate new quadratic evidence at 1,481 vertices and 5,759 quadratic degrees of freedom, and establish the same target. | Check the entire canonical witness against its reference digest. |
| full | Solve and refine the linear model to 56,545 vertices and derive both endpoints anew. No saved fields, prior interval or saved refinement choices enter this solve. | Check both endpoints and the complete canonical packet against the original. |

Both reruns compare decoded canonical JSON, including the mesh identifier, all serialized field data, all refinement marks, model and endpoints, against their respective records. The linear and quadratic fields use different representations. Only the pressure interval is shared.

## How changes are detected

The native mesh loader validates the register, archive and per-part data. The extractor checks all parts, including potential new intersections. A reference digest binds the exact normalized segments and metadata including chord, center, station, origin and contributing IDs. An independent cut of the earlier registered model in the regression test reproduces the same digest. The 1,897 segments from P26, P31 and P32 produce 81 polygon vertices. The bridge checks the polygon bytes and starting mesh again before numerical work. A change in tessellation can conservatively block reuse even when the outer shape looks identical.

The accepted interval runs from −0.03745037840372735 to −0.03733082741814904. The recomputed quadratic enclosure is narrower. See [model assumptions](amr/METHOD.md) and [quadratic recovery](sharp/METHOD.md). The checker and producer share interval arithmetic code. Agreement cannot expose every shared software defect. Local integrity checks assume a trusted installation.

## Reproduce the checks

~~~sh
cd compiler
python3 -B -m unittest -v test_proof87 sharp.test_lift sharp.test_stock equations.test_equations
(cd amr && python3 -B -m unittest -v test_amr)
~~~

Two additional regression scripts, `system_test.py` and `compact2_test.py`, write test reports into the current compiler tree. Run these on a scratch copy to retain earlier reports. The benchmark rotates process order, counts interpreter startup, imports, native CAD loading, extraction, projection, mesh formation and final comparison, and uses a single BLAS thread. Installed dependencies and archived evidence are prerequisites. Runtime varies with host load and filesystem caching.

## Measured results

Six rotating rounds on a shared host produced the following medians. See the [raw samples](results/proof87.json) and [test log](results/verification87.txt). A fresh process includes setup. The operation column starts after the common CAD preparation phase and excludes final record comparison.

| Method | Fresh process | Operation |
| --- | ---: | ---: |
| Verify | 1.741 s | 0.176 s |
| Regenerate quadratic evidence | 1.596 s | 0.291 s |
| Full linear solution | 8.354 s | 6.895 s |

Verification beat the full linear solution in all six rounds, with a 4.80× ratio of median wall times. The quadratic comparison varied more. Verification won four pairs but took 9.1% longer by median wall time. No consistent cold-start advantage over that smaller solve is established.

The suite includes eight current bridge tests, 32 numerical unit tests, 47 system checks and 18 transport checks. Bridge cases include an off-plane edit, an intersecting part moved 1 mm, a new entrant, an omission, wrong source, duplicate input keys and altered evidence. The historical numerical checks use separate fixtures as described in their tests.
