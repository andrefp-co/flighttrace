# FlightTrace 90 · Validation record

December 29, 2026 · Linux x64 · Node.js 24.24.0 · simulation only

**Scope.** Original 96-part XR-AHE-1 Article 14, nine registered repairs, 520,842 active triangles. Aircraft source archive SHA-256 `67af50bdb0158d3d120608f3cca9b9d9d34444add0d3b95758f6b4857e4e7d7f`. The local 90 engineering tree was assembled from the pinned 89 archive and the changes in this directory. No Apple hardware, wall meter, second physical workstation or flying aircraft was connected.

## Matching the full calculation

Three 110-edit sequences each compared the stock design plus all edited designs across eleven result groups. Each sequence covered 1,264,732 numbers and 1,399,414 scalar values including those numbers. Both versions matched the full control in every run. Finite values, type, object shape, signed zero and exact JavaScript numeric equality were checked. Repeating the sequence increases timing evidence without adding distinct designs.

The full control uses the prior release, unindexed source, fresh CAD reconstruction and bypassed computation caches. Both accelerated paths include independent section checks. Common source load and the final comparison are outside the edit timer. One process rotates through all six orderings, so garbage collection and host scheduling can affect individual edits.

| Method | Median edit | 95th percentile | Total for 330 edits |
|---|---:|---:|---:|
| Full reference | 127.05 ms | 192.82 ms | 43.76 s |
| FlightTrace 89 | 25.13 ms | 54.97 ms | 9.45 s |
| FlightTrace 90 | 22.85 ms | 68.80 ms | 9.43 s |

**4.64×** is the ratio of full time to 90 time over all edits. 90 finished earlier on 327 of 330 edits against the full control and 229 against 89. Total time was 0.3% less than 89. Treat this difference against 89 as a tie. The three losses against full were P6 twice and P37 once. Early trials before sharing the change scan took more total time than 89. This change targeted redundant memory reads.

| Run | Full | 89 | 90 | 90 faster than full |
|---|---:|---:|---:|---:|
| 1 | 14.744 s | 3.100 s | 3.170 s | 108/110 |
| 2 | 12.560 s | 2.604 s | 2.670 s | 110/110 |
| 3 | 16.458 s | 3.748 s | 3.586 s | 109/110 |

The first checked numerical review took 466.3 ms for 90, 464.4 ms for 89 and 678.4 ms for a full rebuild. This is a **1.46×** full-to-90 ratio of medians across nine fresh processes per implementation. It includes imports, archive access, startup data validation, repairs, the initial assembly and calculation. It excludes process launch, UI, comparison and IPC. OS caches may be warm. The full control skips the independent geometry audit. Version 90 includes both production and checking in its checked-section timing.

## Other workloads

- **32-section survey.** 333.26 ms to 83.16 ms, a 4.01× ratio of medians. Indexed execution won 8 of eight pairs. Inputs were already loaded. The indexed timer includes snapshots, span classification, interval checks and double-precision reconstruction. All 344,100 endpoint coordinates matched in every pair, alternating between stock and P26 moved up 1 mm. The comparison used CPU execution throughout.
- **Flight.** The separate 6-DOF regression reintegrated 96 simulated flights with 221,650 frames, 10,181,452 exact frame numbers and zero mismatches. This exercises the unchanged flight kernel. It provides no flight qualification.
- **Structural checks.** The conforming TET4 implementation supports P76, P77, P82 and P83. The other 92 parts were held. A separate high-precision reference solve checked 42,408 scalar components across twelve cases. Changing P82 from eight to twelve central divisions shifted peak displacement by about 58%. Hold for mesh convergence and physical correlation. See the [structural record](additions/docs/FEM-90.md).
- **Direct exchange.** Two processes on one computer exchanged a 301-byte P26 receipt after a separate 1,305-byte invitation. The receiver reconstructed all 11,320 stock-sized review numbers. Wrong endpoints, pins, authorizations, expired invitations and tampering were tested. Network performance between physical machines and external security review remain outstanding.
- **Native code.** A host C++ replay of the Metal integer expressions matched all 520,842 aircraft triangles plus 750,000 synthetic cases. The Objective-C host, GPU driver, real thermal readings and physical energy measurement remain untested. The meter rejected the non-Apple host.

## Regression coverage

- Rebuilt engineering release, 978 passing Node tests and three conditional OpenFOAM tests. All three conditional tests passed separately with OpenFOAM v1912, for **981 distinct passes**. The 15-test flow rerun includes 12 already counted tests. The finite-domain and unconverged plate fixtures exercise numerical controls, not whole-aircraft CFD.
- Public checkout, 385 passing Node tests plus one optional solid test passed with the bundled Open Cascade dependency. Formatting, public Pages packaging and three archive assembly checks passed.
- Five Python adaptive-section tests passed. The stock radius was 8.690 × 10⁻⁶ at 3,650 vertices. The P26 case reached 8.936 × 10⁻⁶ at 3,648 vertices. These intervals apply to the stated two-dimensional model only.
- Local Chromium at widths 1440 and 390 tested XR loading, review, a full comparison, a 20 g edit, undo, a 1 mm P26 translation, P82, the section survey, volume, adaptive refinement, cancellation, receipt replay and rejection, and flight startup. The Mac platform hint was simulated. The standalone display harness separately checked thermal holds and recovery. Viewport emulation gives no physical iPhone or Safari result.

## Energy protocol

Use [the Mac guide](additions/docs/MAC-90.md) and the trusted extracted engineering build. Apple powermetrics provides a device-wide estimate. The test integrates overlapping CPU and GPU samples and divides by verified results. Its paired warm review cycle is P26 +1 mm, repeat, stock, repeat. The survey comparison is separate. The release does not infer joules from elapsed time or CPU time.

For a timing-only control with the same review cycle, run `node release90/paired.cjs ../FlightTrace-90` from the public checkout. This optional diagnostic starts twelve separate processes, alternates the order, warms two cycles and measures ten cycles per process. Its process CPU time and elapsed time are both distinct from power.

In this Linux diagnostic the mean warm review took 28.42 ms with 89 and 28.05 ms with 90. Process CPU time rose from 33.97 to 35.52 ms per review. Version 90 won three of six pairs on each metric. The mixed ordering and higher CPU time do not establish an energy improvement. In the 330-edit run the 95th percentile also rose, from 54.97 to 68.80 ms. Tail latency is the first performance issue to investigate.
