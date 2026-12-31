# Changelog

Release notes for FlightTrace, newest first. The current release is described at the top of the [README](README.md). When a new release lands, the section it replaces moves here.

Each entry is kept as it was written for that release. Phrases such as "this branch" and "production" describe the state on that date, not today. The date under each heading is when the release was merged into `main`.

## FlightTrace 92 · Check a design change on another workstation

Merged 2026-12-30.

[Open the live XR in 92](https://swort.org/flighttrace-92) · [Build 92](release92/README.md) · [Compare results](release92/VALIDATION.md) · [Check a flight](release92/additions/docs/FLIGHT-92.md) · [Measure on M2](release92/additions/docs/ENERGY-92.md)

The local release prepares the 96-part XR for review, verifies a revised flight on a second installation and encloses one structural output under an explicit distributed load. The two installations used in testing ran on one Linux host. Physical Mac power and cross-computer measurements are open.

**Flight release remains on hold.** The [P82 derivation](release92/additions/docs/CONTACT-92.md) applies to the mean displacement of a loaded patch with both bore walls fixed. It gives no peak stress or aircraft clearance guarantee.

## FlightTrace 91 · Review an XR revision locally

Merged 2026-12-30.

[Launch FlightTrace 91 on swort.org](https://swort.org/flighttrace-91) · [Build 91](release91/README.md) · [Validation](release91/VALIDATION.md) · [Mac measurement](release91/additions/docs/ENERGY-91.md)

Inspect the actual wing section, compare a design change with a full calculation, or rewind a simulated flight and try a new control input. A second installation can independently check a 301-byte example revision against its own matching aircraft source.

Across four runs of 110 edits on the 96-part XR, 91 took **9.3% less time than 90** and ran **5.93× as fast as full recomputation** in aggregate. Late flight edits ran **3.68×** as fast as direct replay. First-load results varied against 90. These Linux benchmarks establish no Apple Silicon energy saving.

**Structural review remains on hold.** Under a 1 N screening load, the refined P82 bar deflected about 22 times as much as the original coarse estimate. [Inspect the convergence study](release91/additions/docs/MESH-91.md) before using the model.

## FlightTrace 90 · Live XR example

Merged 2026-12-29.

[Rebuild from 89](release90/README.md) · [Validation record](release90/VALIDATION.md) · [Measure on Apple Silicon](release90/additions/docs/MAC-90.md) · [Structural limits](release90/additions/docs/FEM-90.md) · [Direct collaboration](release90/additions/docs/DIRECT-90.md)

Review a design change on the original 96-part XR, see which outputs were recalculated, then check them against a full rerun. The engineering edition also adds an optional Metal section index, a Mac energy sampler and one-time TLS receipt exchange.

Three 110-edit runs matched every reviewed field. On Linux x64 the total time ratio was **4.64× vs full rebuilds**. The new engine used 0.3% less time than 89 in aggregate. The 32-section index ran **4.01×** as fast as direct cuts on the CPU. These timings establish no Mac energy savings. The structural check applies to four parts, with mesh convergence and flight release on hold.

## FlightTrace 89 · Local XR engineering release

Merged 2026-12-29.

[Build from 88](release89/README.md) · [Reproduce the measurements](release89/VALIDATION.md) · [Mac controls](release89/additions/docs/POWER-89.md)

The first checked review of the 96-part XR took **5.99 s vs 8.82 s** in six paired Chromium trials. The 110-edit sequence ran four times with zero numerical differences. The ratio of total full-rerun time to incremental time was **4.46×**. Timing varies by host, and five of 440 individual edits took longer.

| In the engineering build | What changes |
|---|---|
| Automatic display | Mac-aware frame budgets, smaller moving buffers and a local thermal hold. The flight solver stays at 100 Hz. |
| First review | Validate the aircraft, load a 7.42 MB lossless index and check the active section. |
| Volume check | Audit each changed part and reuse unchanged outer-grid cells. |
| Refine section | Adapt the mesh to one bounded 2D load. |
| Exchange results | Send a small edit and exact result digest to another trusted installation. |

This branch contains the implementation, tests and local assembly instructions. The XR archive remains private. Thermal control was tested with simulated readings. Hardware temperature, flight safety and whole-aircraft accuracy remain unverified.

## FlightTrace 88 · Independent section checks

Merged 2026-12-29.

[FlightTrace 87 archive](https://swort.org/). The previous branch contains the 88 engineering release, a standalone demonstration and a local build recipe. Private CAD files and precomputed geometry stay outside the public repository.

**Try it.** Open [section-review.html](section-review.html) from a downloaded checkout. Raise the tip, change the skin, then move the sensor across the cut. Watch which triangles are classified again. The independent checker compares every endpoint after each edit. Use **Compare with full rerun** for a separate control.

| Change | What the 88 build does |
|---|---|
| Open a 96-part XR | Validate 96 sources and nine repairs. Use matching geometry records and defer the revision audit until Review opens. |
| Move P26 up 1 mm | Reclassify 19,038 of 520,842 triangles. All 7,588 section coordinates matched at 350.5 mm in the baseline-to-P26 test. |
| Add 20 g to avionics | Reuse all classifications, recheck every section output and update affected calculations. |
| Fly | Default to 30 fps or choose 20 or 60 fps. Preserve the 100 Hz integration step. Pause on tab hide. |

[XR validation and timings](release88/VALIDATION.md) · [Build and test](release88/README.md) · [Independent checker](geometry88.js) · [Changed geometry and pressure methods](release88/additions/docs/GEOMETRY-88.md) · [Startup controls](release88/additions/docs/COLD-88.md)

These results address numerical consistency. The independent checker covers a single geometric section, and the optional pressure experiment covers a two-dimensional harmonic model. Neither establishes physical flight performance.

## FlightTrace 87 · Continuum

Merged 2026-12-26.

Change the design, inspect what was recalculated and compare the result with a full rebuild.

**Try it locally.** Open [section-review.html](section-review.html) in a browser from a downloaded checkout. Move a previously unrelated part into the wing section. The example uses a synthetic wing and runs without a server. Run the public checks with `node --test tests/section87.test.cjs tests/revision87.test.cjs`.

| XR engineering comparison | Reference | 87 | Speedup |
|---|---:|---:|---:|
| Same 110 edits and calculations as 86.6 | 3.737 s | 2.779 s | 1.34× |
| Expanded review over 110 edits vs full 87 recalculation | 16.592 s | 4.282 s | 3.88× |
| 96 flight simulations vs 86.6 | 17.760 s | 7.147 s | 2.48× |

Medians across three trials including one CAD load. The first expanded review was slower with caching. The simulated states matched exactly. Physical performance remains unverified.

[XR browser study](docs/XR-STUDY-87.md) · [Methods and limitations](docs/FLIGHTTRACE-87.md) · [Timing data](docs/timings87.json) · [Engineering build with local inputs](release87/README.md)
