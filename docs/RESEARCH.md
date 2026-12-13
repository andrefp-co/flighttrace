See the [current working paper](PAPER.md) for real-flight results. This earlier pilot used synthetic perturbations.

# How much can a reviewer find in three clicks?

**Proposed paper**  
*Budgeted event retrieval from asynchronous flight telemetry under missing data and clock offsets*

**Question**  
Given time for three inspections per recording, when does multichannel rarity ranking improve on a simple engineering rule? Measure what the reviewer actually sees, including the intervals that were impossible to align.

## Reproducible pilot

The supplied excerpt comes from [PX4/pyulog sample_px4_events.ulg](https://github.com/PX4/pyulog/blob/main/test/sample_px4_events.ulg), distributed under the [upstream notice](../PX4-LICENSE.md). Its origin is a software test fixture. It does not establish real aircraft performance. Only numeric readings, event labels, local positions and recording metadata are included. Each of 12 signal streams keeps the first available value per 100 ms bucket. Timestamps round to microseconds and values to nine significant digits. Local position retains its original rate. No geographic coordinates are bundled in the excerpt.

Run from the repository root with Node.js 20 or later.

    node tests/research.cjs
    node tests/test.cjs
    node tests/inspect.test.cjs
    node tests/checks.cjs

To rebuild the excerpt, download the linked file and run the following. The builder verifies the SHA-256 before writing.

    node tools/fixture.cjs /path/to/sample_px4_events.ulg

| Quantity | Result |
| --- | ---: |
| Height readings | 308 |
| Peak local height | 2.159465 m at 22.728 s |
| Ground speed RMS | 0.018420 m/s |
| Battery sampling rate | 5.000 Hz |
| Battery minimum | 15.747993 V at 30.228 s |
| Complete frames | 86 of 126 (68.25%) |

All numbers are calculated from the excerpt. Trailing digits reflect numeric precision only. Local height is relative to the estimator origin. No ground truth or calibration certificate is available.

## Comparison protocol

Fit a fresh [Isolation Forest](https://doi.org/10.1109/ICDM.2008.17) to local height, horizontal speed and battery voltage for each run. Use 96 random trees with seed 7319, a sample size capped at 128 and maximum depth equal to the ceiling of log base two of that size. Score each frame by normalized isolation path length. The calculation uses exact harmonic corrections for finite sample sizes. This is retrospective, in-sample ranking. No online detection or failure prediction is claimed.

Frames are spaced at least 250 ms apart, capped at 4,096 per interval. Each observation must be within 125 ms of its nominal frame time. Two source times may differ by up to 250 ms. Timing alignment says nothing about physical sensor latency. Skipped frames are excluded from both rankings.

In seven separate copies per amplitude, subtract a voltage offset for one second beginning at 11, 14, 17, 20, 23, 26 or 29 seconds. The comparison sorts by ascending battery voltage alone. Both rankings suppress picks closer than two seconds in this test. A hit requires the actual voltage timestamp of one of the first three picks to lie inside the injection. No credit for merely opening a nearby window.

| Added drop | Forest hits | Lowest-voltage hits |
| --- | ---: | ---: |
| 0 V, control overlap | 0/7 | 1/7 |
| 0.05 V | 2/7 | 2/7 |
| 0.10 V | 1/7 | 3/7 |
| 0.20 V | 2/7 | 4/7 |
| 0.40 V | 4/7 | 7/7 |
| 0.60 V | 7/7 | 7/7 |

**Interpretation.** The simple rule was at least as effective for this specific intervention. The intervention changes exactly the variable it ranks. The control row measures incidental overlap with seven existing windows. It is not a false alarm rate. All trials reuse one short record, so these counts cannot justify population accuracy or deployment claims.

## From pilot to paper

1. **Freeze a protocol.** Publish the channel dictionary, exclusion rules, timing tolerances and review budget before examining held-out results. Include single-channel MAD, lowest voltage, random, and fixed-threshold baselines. Compare methods on changes to several different signal types.
2. **Curate independent material.** Evaluate the [ALFA flight dataset](https://github.com/castacks/alfa-dataset) and [NASA DASHlink](https://c3.ndc.nasa.gov/dashlink/projects/85/resources/) for compatible labels, units and reuse terms. Keep platforms, flights and all their injected copies together during splits. Report unavailable channels instead of substituting zeros.
3. **Measure robustness.** Predefine clock shifts, dropped samples and missing channels. Report hit rate at one and three inspections, retained coverage, event timing error, review time, and per-flight uncertainty using flight-level bootstrap intervals. For thresholded alerts only, measure false alerts per hour on labeled nominal records.
4. **Run a blinded reviewer study.** Counterbalance tool order and compare time to the first correctly identified labeled interval. Record incorrect interpretations and abstentions. Obtain appropriate institutional review before recruiting participants.
5. **Build a verification package.** Link each requirement to a test, input checksum, software revision, expected output and failure disposition. Test physical serial capture against an independent time source. Preserve raw evidence and document transformations. See NASA guidance on [product verification](https://www.nasa.gov/reference/5-3-product-verification/) and [validation](https://www.nasa.gov/reference/5-4-product-validation/).
6. **Seek independent replication.** Ask a university flight-test or instrumentation group to reproduce the analysis from a clean checkout and supply one unseen dataset. Publish limitations and negative findings with the benchmark. Alignment with engineering practices implies no agency review, endorsement or qualification.
