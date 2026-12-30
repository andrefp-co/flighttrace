# FlightTrace 89 · XR-AHE-1 validation

December 27, 2026 · Linux x86-64 · Node 24.24.0 · Chromium with software WebGL

The input was the registered XR assembly from the pinned 88 engineering release. There were 96 part occurrences, nine checked repairs and 520,842 active triangles. All comparisons used the local solver. No paid compute was provisioned.

## First use

| Measurement | Full rerun | 88 | 89 | Full / 89 | 89 wins over full |
|---|---:|---:|---:|---:|---:|
| Navigation to first review, desktop Chromium | 8.819 s | n/a | 5.988 s | 1.47× | 6/6 |
| Fresh process, first series | 1,149.68 ms | 1,211.52 ms | 828.47 ms | 1.39× | 9/12 |
| Fresh process, second series | 380.32 ms | 314.17 ms | 287.99 ms | 1.32× | 12/12 |

Each row compares medians under its own host load. The large variation between process series makes a single pooled wall-time estimate misleading. CPU time in the second series was 708 vs 490 ms for full and 89. Multithreading can make process CPU time exceed elapsed time. No watts, joules or temperature were measured.

- Each browser run used a new Chromium process, no pre-existing site data, loopback Studio, 1440 × 844 and a simulated Mac platform hint. Timing ran from navigation until the checked geometry was present in Review, with automatic navigation and 10 ms polling. The browser and server were started before timing. Both paths paid for section checking. The full control started with Continuum disabled and no indexed data. A separate comparison after timing had to match all 11,320 numbers.
- Each Node run included module loading, input I/O and validation, repair, assembly and numerical review. The 88 and 89 timers included an additional independent geometry check. The direct path omitted it. Process launch, user interface, interprocess transfer and post-run control comparisons were excluded. Orders rotated across all six permutations. OS file caches could remain warm.
- The optional geometry accelerator shrank from 26,051,714 to 7,417,908 bytes. The final archive still contains the original aircraft. The local index is regenerated from authenticated inputs. The loader checks it before use and falls back to the original data on corruption.

## Edits and exact checks

The 110-edit sequence moves every part individually, changes the set of parts crossing the cut and varies loadout, density, operating conditions and metadata. Every pass compared 1,264,732 numbers in 1,399,414 returned values across stock and 110 edits. Including four runs there were **5,058,928 numeric comparisons and no mismatches**. These are repeated observations across the same cases. The baseline has 11 groups including properties, dense stations, flight coefficients, linked results, lift, beam, cruise and the section. The timed comparison does not claim to cover all imaginable simulations.

| Run | Faster edits | Total full time / 89 time | Individual losses |
|---|---:|---:|---|
| 1 | 109/110 | 4.24× | P12 |
| 2 | 107/110 | 3.82× | P69, P93, P94 |
| 3 | 110/110 | 5.28× | None |
| 4 | 109/110 | 4.67× | P57 |

Across all 440 observations the ratio of summed times was **4.46×**. All 110 cases had lower median time across the four repeats. The benchmark cannot identify the cause of individual slow samples. [Machine-readable timing record](timings.json)

## Additional checks

| Check | Result | Limit |
|---|---|---|
| Display | At 1440 and 390 pixels wide, 40 vs 60 scene draws over 200 simulation steps. About 55% fewer scene-buffer pixels and 63% fewer HUD pixel clears. All 200 live and 1,200 trim samples matched across 88 and 89. | Controlled callbacks on the actual XR modules. Compared 89 Automatic with 88 Balanced. The prior manual 20 fps setting already achieved similar draw counts. |
| Pressure response | Synthetic serious and critical readings paused work. Recovery required nominal readings and manual restart. No frame draws while hidden. | No physical M2 or macOS sensor test. Browser frame timing alone cannot measure heat. |
| Volume | 96 moves and 96 restorations. All 458,856 initial tetrahedra expanded and checked. P26 +1 mm rechecked 19,038 triangles and 12,102 tetrahedra, reusing 446,328. | Exact signed per-part volume is distinct from the 8 mm gridded outer envelope. Neither establishes stress or fitness to fly. |
| Adaptive section | Radii 8.690×10⁻⁶ and 8.936×10⁻⁶ for stock and P26. Separate quadratic approximations were enclosed. About 74.5% fewer final vertices than two uniform refinements at the same target. | One dimensionless harmonic pressure load at 350.5 mm. Intermediate costs matter. No whole-aircraft CFD claim or timing gain inferred. |
| Receipt | A 301-byte P26 delta and digest reproduced all 11,320 numbers in a second Node process and a fresh browser. Desktop stock replayed in Node and a mobile viewport. Altered proofs held. | Two local processes or browser contexts with the same build and trusted source. This is not a signature or universal verification. |
| Full interface | Desktop and phone-sized Chromium exercised load, independent comparison, mass change, undo, P26 move, cancellation, volume, pressure, receipt import and export, tampering and opening Flight. | Linux, emulated input and viewport. No real iOS, Safari or Mac hardware test. |

**Test inventory.** The engineering Node suite passed 958 tests with zero failures. Three opt-in OpenFOAM v1912 tests were skipped because that solver was unavailable. Five adaptive Python tests passed. The independently reconstructed tree passed all 19 version-specific Node tests. The public checkout passed 379 Node tests, three assembler tests, formatting and the Pages archive check. These sets overlap.

The tests establish agreement with the specified software reference and specific mathematical checks. They do not establish aerodynamic realism, hardware safety, airworthiness or mathematical novelty.
