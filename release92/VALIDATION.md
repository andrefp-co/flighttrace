# FlightTrace 92 · Validation record

30 December 2026 · Linux x86-64 · Node v24.24.0 · [Recorded samples](results.json)

**Aircraft release remains on hold.** The reference is the 96-part XR-AHE-1, Article 14. The source archive has SHA-256 `67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f`. The loader checks all 96 originals and nine repaired meshes. The repaired working model has 520,842 triangles.

## First load

| Median task | 90 | 92 | Trials |
| --- | ---: | ---: | --- |
| First verified review, setup included | 283.7 ms | 206.4 ms | 92 won 16/18 |
| CPU time for that review | 493.4 ms | 373.5 ms | 18 per build |
| Prepare CAD and 96 display buffers | 327.6 ms | 187.9 ms | 8 per build |
| Open visible XR canvas in Chromium | 6.548 s | 4.029 s | 6 per build |
| Navigate to verified Review in Chromium | 6.975 s | 4.334 s | 92 won 6/6 |

The first row includes module imports, local I/O, source checks, mesh reconstruction, repair, solving and independent section verification. It excludes Node launch, transport and post-run comparisons. A full unaccelerated calculation took 375.0 ms. The reference and candidate launch in separate fresh processes, rotating all six orders with the full run. A warm OS file cache is possible. CPU time includes parallel work.

The browser test uses a fresh headless Chromium process at 1440 × 844 for each loopback visit in alternating order. Time starts at navigation and ends after two animation frames following each milestone. The second browser measurement includes the first. Each visit then triggers an exact rerun. The direct route now opens XR without starting an unrelated Teton project. Back to Studio starts a full CAD session. These local samples cannot predict Safari, download latency or battery life.

## What stays identical

- All 105 position and normal arrays match direct STL processing byte for byte. The private lighting file is rederived from source, checked against a pinned digest, guarded against stale positions and excluded from the public build. Display data never enters the solver.
- The baseline and 110 revisions matched a fresh computation across 1,264,732 numbers. In the final sweep 92 used 1.821 s against 1.954 s for 90 and 9.844 s for a full recompute. That is 5.41× the full-solve rate. It won 70/110 against 90 and 109/110 against full. The 95th percentile was 34.5 ms for 92 and 32.8 ms for 90. Earlier development sweeps varied. Do not assume a speedup on every edit.
- The 32-section check matched 344,100 coordinates before and after P26 moved. The single cut through the wing retained 501,804 unchanged triangles and inspected 19,038 again. All 458,856 volume tetrahedra were checked on the baseline. These are geometry checks.
- Across 96 flight simulations, 221,650 frames and 10,181,452 numerical frame fields matched the full replay with zero differences. A separate test compared 16 histories with late input changes, 48 comparisons in total, and checked 5,246,810 numbers against the uncached 90 dynamics. Late edits alone ran 11.35× as fast. This excludes CAD load and proof exchange.

## Exchange and independent verification

On the real P26 edit, 24 flight histories matched across 1,529,616 numbers. The sender integrated 7,600 of 24,000 steps for the 20 changed histories. Its rate was 3.75× the cold sender rate on edits or 1.90× including four initial flights. Batching six plans per design accelerated the receiving checker 3.21× against checking each independently. It still integrates every step from trim.

The example used 271 bytes of control and evidence data with a pre-agreed 301-byte design receipt and identical local software and sources. The expanded JSON was 1,709,682 bytes. This is deterministic replay with shared inputs. It is not a universal compression ratio. Transport time is excluded. Two installations completed one-use TLS and isolated offline exchange on **one physical host**. Different physical computers and cross-architecture floating-point behavior remain untested.

## Structural output

[The exact derivation](additions/docs/CONTACT-92.md) encloses mean downward motion under a uniform 1 N load on a 2 × 2 mm patch between **0.356384 and 0.469424 mm**. SymPy reproduced the rational endpoints. The rounded 0.381661 mm finite-element result is within 0.087763 mm of the specified continuum output. The bound includes discretization uncertainty for this single quantity. It does not apply to 91's three-point peak, stress, manufacturing defects, clearance or flight safety.

## Energy and deployment

The CPU time for first review fell 24.3%. With a simulated Mac browser hint, the 200-step display test drew 30 frames against 40 in 90, issued no idle or paused draws, and retained identical physics. Lower refresh is a smoothness tradeoff. The low-power fixture drew 40 in both builds. **No physical M2 was attached.** The [energy tool](additions/docs/ENERGY-92.md) leaves joules empty on this host.

The private suite passed 1,024 tests with no skips or failures, including the optional isolated transfers and 15 OpenFOAM tests. Plate tests exercise convergence reporting. The real XR has no validated CFD result here. The public checkout passed 388 tests and formatting. A clean 92 assembly passed 21 release tests. Desktop and touch-emulated browser workflows passed at 1440 and 390 pixels. Neither viewport is a physical iPhone.

[Production 91](https://swort.org/flighttrace-91) preserves all 361 previous files, adds 10 files and keeps Studio 99 and R23 intact. All 25 post-deploy checks passed. The first live XR navigation reported a load error. A reload succeeded and a new visit loaded all 96 parts without a reload. The P82 table on the live site uses a checked saved study. A fresh refinement needs the local build. Version 92 is separate.
