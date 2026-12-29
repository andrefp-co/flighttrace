# FlightTrace 91 · What was tested

29 December 2026 · Linux x86-64 · Node 24.24.0 · [Machine-readable results](results.json)

The reference is the original 96-part XR-AHE-1 Article 14 assembly, SHA-256 `67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f`. Nine checked repairs yield 520,842 active triangles. Independent replay can catch output differences. Model assumptions shared by the implementations still require physical evidence.

## Where time changed

| Workload | Reference | 91 | Ratio |
| --- | ---: | ---: | ---: |
| 110 design edits, four runs, summed | Full 51.422 s | 8.671 s | 5.93× |
| Same 440 timed edits | 90 incremental 9.561 s | 8.671 s | 1.10× |
| Late flight edits, mean per 16 histories | 90 direct 624.03 ms | 169.42 ms | 3.68× |
| 32-section requests, four of six eligible for reuse | 90 at 257.04 ms | 71.39 ms | 3.60× |
| First review, isolated nine-process median per mode | Full 456.03 ms | 322.82 ms | 1.41× |

The design sequence includes a translation of every part and 14 additional changes. Each run checked 1,264,732 numeric fields in the edited outputs with no differences. It compared the candidate and 90 against full reruns with rotating evaluation order. Totals exclude the initial source load. 91 beat full recomputation 440 of 440 times and beat 90 on 305 of 440 timings. Repeated runs measure variability on the same cases.

For cold review each mode imported the engine, loaded and verified its own source and built the model in a fresh process. The first nine-round series under mixed load gave full / 90 / 91 medians of 512 / 411 / 393 ms. A separate series on the rebuilt package yielded 456 / 309 / 323 ms. The release comparison changes direction. These are Node review times. Browser startup also includes rendering and asset delivery.

The [flight replay study](additions/docs/REPLAY-91.md) covered five runs. A sixth run on the assembled package gave 3.29×, bringing the six-run aggregate to 3.68× with 96 of 96 timing wins. The edits began 85% through the flight or airborne segment. Per run, 31,200 of 38,126 integration steps were avoided. Replay rechecked 312 steps between checkpoints and edit positions. Initial history creation and trajectory generation are separate costs. An additional pass disabled reference caching and checked 5,246,810 numbers across 114,422 frame comparisons with zero mismatches. The separate 96-case full reintegration regression checked 221,650 frames and 10,181,452 frame numbers with zero mismatches. No speed claim applies to all trajectories.

The [survey benchmark](additions/docs/ENERGY-91.md) compared actual 90 with 91 over eight fresh worker blocks. It includes worker startup, first fills, checking and shutdown. Two full reference sweeps checked 688,200 coordinates outside the timed region. All workloads ran locally on shared hardware. Treat timings as observations.

## P82 changes the design decision

A single layer of linear tetrahedra predicted 0.017713 and 0.028033 mm under the same 1 N load, a 58.26% change. Quadratic wedges with explicit thickness refinement gave 0.378686, 0.385362, 0.386356 and 0.387669 mm. The last change was 0.340%. A separate 64 × 8 × 4 calculation predicted 0.388220 mm, another 0.142%. Independently assembled forces yielded a 3.63 × 10⁻¹² N residual and a 1.00000000046 N support reaction.

**Do not use the coarse result for clearances.** The refined estimate is about 22 times the first coarse estimate. Successive mesh differences are empirical. The point loads and ideal constraints still leave peak stress and actual clearances unresolved. Physical force, contact geometry, fixture response and material tests remain necessary. This study covers P82 only. [Study and limits](additions/docs/MESH-91.md) · [Reference calculation](../release90/additions/docs/FEM-90.md).

## Display, exchange and regression

- Chromium at 1440 × 844 and 390 × 844 touch exercised actual stock, mass and P26 edits, cancellation, full comparisons, receipts, tamper rejection, volume, the 32 stations, bar refinement and section refinement. Both sizes rewound the edited XR to step 829, replayed 29 steps, changed throttle, stepped forward and restored 1,201 original samples. These were emulated device layouts.
- With a Mac platform hint, automatic display fell from 40 to 30 frames for 200 identical physics steps. The submitted 3D buffer count fell from 5,391,360 to 3,154,680 pixels. Paused resolution was unchanged. Serious pressure, recovery and background pause were tested with synthetic events. M2 temperature, joules, native Metal performance and battery runtime remain unmeasured.
- A 301-byte P26 revision reproduced 11,320 numbers on a second installation. The receiver did a full source replay. The direct test dropped an acknowledgement and retried with a new invitation. Duplicate delivery preserved the file and conflicting output was held. Two isolated Linux network namespaces also checked the file offline. Both installations used the same host. A physical LAN test remains open.
- The full engineering run passed 1,003 tests with OpenFOAM and the optional disconnected test enabled. The public checkout passed 388 tests, formatting and packaging. Three assembly checks passed. Counts overlap across suites. No claim of exhaustive coverage is made.

## Reproduce from a trusted 91 installation

~~~sh
node tools/compare91.cjs ../FlightTrace-90
node tools/cold91.cjs --rounds 9 --v90 ../FlightTrace-90
node tools/replay91.cjs ../FlightTrace-90
node tools/replay91.cjs ../FlightTrace-90 --uncached-reference
node tools/flight-replay87.cjs
node tools/surveys91.cjs ../FlightTrace-90
node tools/fem90.cjs --field P82 8 1 | python3 -B tools/mesh-study91.py
python3 -B tools/review91.py --mac --section --chromium /path/to/chromium
python3 -B tools/check-display91.py --core --browser /path/to/chromium ../FlightTrace-90 .
~~~

The browser checks use Playwright. The extended structural study needs NumPy and SciPy. The inherited full-reintegration runner reports its historical release label. When run without a reference directory it loads the current engine on both sides. Test fixtures for unrelated solvers do not establish XR performance or physical accuracy.
