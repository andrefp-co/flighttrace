# XR-AHE-1 validation record

FlightTrace 88 · 27 December 2026

The release separates interactive editing from evidence collection. Opening CAD or applying an edit updates the design. Opening Review checks the current revision against the last reviewed geometry. The full rerun is an explicit control.

## Independent geometric check

The stock section crosses P26, P31 and P32 at 350.5 mm. Translating P26 vertically by 1 mm changed 546 of 1,897 segments. The verifier read all active vertex bytes and classified 19,038 of 520,842 triangles again. It recomputed the common normalization and checked all 7,588 endpoint coordinates. The explicit full comparison agreed across 11,320 numbers. A separate avionics mass edit reused every classification.

A 199-case test exercised the baseline, 96 single-part edits, three new entrants and 99 restorations. All 1,518,224 coordinates matched the full extraction. Reusing 98.46% of classifications saved work on this sequence. Reading vertices remains linear. A single timed pass spent 4.43 s verifying existing sections and 10.51 s extracting them afresh. That comparison excludes candidate production.

## Measured timing

Fresh-process medians in milliseconds on a shared Linux x86-64 host with Node 24.24.0. Twelve processes per mode in balanced order. The direct control bypasses both caches. The fast path also pays for the independent section check on each revision.

| Mode | First with setup | Review after source load | Next P33 edit |
|---|---:|---:|---:|
| 87 | 6012.2 | 1517.3 | 423.5 |
| 88 direct | 3564.4 | 1954.2 | 958.0 |
| 88 accelerated + independent check | 4235.6 | 1299.0 | 412.2 |

First use includes imports, source reads, integrity checks, building the repaired assembly and the expanded calculation. Process launch, page rendering and network transit are excluded. No cold disk cache was forced. The local copy trades 26,051,714 bytes of disk space and temporary memory for skipping up to 96 decompressions. It is optional and never published. First use is sensitive to scheduling. With setup, the first verified result was 1.42× faster than 87, while the direct 88 control finished 0.67 s earlier. The extra verification and indexing are worthwhile for edits, but a single solve still has a lower median latency. The earlier 88 build without that copy also beat 87 but lost to the direct control in a separate 12-round study. The host load varied enough that the two studies cannot isolate the effect of the local copy. [Raw timings](timings.json) include that study's medians.

### Edit sequence

| Trial | Full, s | Accelerated, s | Faster single edits |
|---|---:|---:|---:|
| 1 | 75.167 | 20.803 | 107 / 110 |
| 2 | 71.107 | 20.278 | 105 / 110 |
| 3 | 71.310 | 20.532 | 107 / 110 |

Three replays match the inherited 87 study. Initial review and one common source load are charged to both paths. Cases alternate which path goes first. The first two trials used the ordinary source loader. The third used the verified sequential STL copy for that shared load. The solver, evidence and edit sequence were identical. Each run checked 1,264,732 numbers in 111 comparisons. The ratio of the median totals was 3.47×. Single timings varied with host load. A matching result can share modeling errors with its reference.

## Rendering work

The isolated display test used controlled 60 Hz callbacks in Chromium with software WebGL at pixel ratio 2. The 1440 × 900 desktop and 390 × 844 touch viewports each returned identical sequences of 200 physics states across 87, Balanced and Low power. The simulation step remained 10 ms.

| Desktop display | Scene draws | Scene pixels | Instrument pixels |
|---|---:|---:|---:|
| 87 | 120 | 31,221,360 | 411,826,560 |
| 88 Balanced | 60 | 11,999,880 | 93,779,760 |
| 88 Low power | 40 | 5,393,400 | 34,318,880 |

The 88 Studio loop produced zero callbacks in the idle interval. A visibility event paused playback with no hidden frames. Paused resolution remained unchanged. These proxies do not measure GPU power, battery savings, wall-clock gameplay or M2 temperature.

See [the reproduction guide](README.md) and [pressure model scope](additions/docs/GEOMETRY-88.md). No airworthiness, physical validation or mathematical priority claim is made.
