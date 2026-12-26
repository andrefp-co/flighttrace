# FlightTrace 87 · XR regression protocol

The hosted test starts from [SWORT Engineering](https://swort.org/) and follows **Open XR example** in an empty Chromium guest context. It allows read-only SWORT requests. It runs the study in that temporary context. The published production JavaScript stays unchanged.

## Measured behavior

[Recorded browser run](https://github.com/andrefp-co/flighttrace/actions/runs/52028037187) on a standard Ubuntu runner, in milliseconds. The [raw observations](xr-study87.json) include setup and cache counters. These are browser checks of candidate code on the 86.6 XR fixture. The production site was unchanged.

| Workload | Desktop comparison | Desktop study | Touch comparison | Touch study |
|---|---:|---:|---:|---:|
| Initial model + 110 edits, current editor | 2,021.4 | 1,377.1 | 1,989.8 | 1,412.2 |
| Same workload, full rebuild | 3,476.6 | 1,377.1 | 3,386.5 | 1,412.2 |
| P24 after P23 | 12.9 | 7.6 | 13.0 | 7.5 |
| P33 after P32 | 13.2 | 7.9 | 13.1 | 7.9 |
| P35 after P34 | 11.9 | 6.6 | 11.8 | 6.6 |
| 199 section evaluations, full cut vs fixed base | 1,300.3 | 37.2 | 1,158.1 | 38.1 |

The three individual results are medians of nine alternating-order comparisons. All use independent target states, so moving a new part also restores the previous one. Other times are single batch observations from the linked run. Per viewport, 328,560 shared numerical values, 1,518,224 section coordinates and 10,181,452 trajectory values matched exactly. Each viewport covered the same data.

**Limits.** The initial shared calculation took 81.4 vs 70.5 ms on desktop and 83.3 vs 75.2 ms on touch, excluding the separate load. The study ran first on that row. Three desktop states and one touch state including the initial design were slower. Checking every mutable vertex was slower than a direct cut in this run. The fixed-base gain applies to independent replacements only.

### Why this works

A vertical move can change the computed horizontal center of gravity by tiny amounts. Rounding those away would hide a real difference in solver inputs. Instead, record which model fields the wing routine reads, track the consumed balance coordinates, and compare the full station sequence. Unsupported object enumeration disables this reuse. The fixture reused the complete wing result 31 times.

When balance changes, the wing solver still evaluates the revised geometry. Within each new solve, its angle, roll and pitch equations use the same matrix. The first right-hand side records the pivot order, divisors and elimination factors. The next two replay those operations in the original order. The factors stay inside one synchronous evaluation and are never reused across geometry edits. Invalid or small pivots defer to the direct path. The study reused 160 elimination sequences across 80 matrix builds.

The study preserves the identities of internal projections because the solver associates detailed stations with them. Only copies of completed reports leave the session. A missing station causes a hold. The normal editor and full reference run outside the study cache.

## Reproduce

Use Node 24, Chrome and Playwright Core 1.56.1. Run `node release87/browser-check.cjs` with Playwright Core on the Node module path. The **FlightTrace browser acceptance** workflow sets up the dependencies and also offers the local CAD and public browser suites on manual dispatch.

The integration checks the guest model, mass and triangle count. It uses a fixed solver fixture. A different solver build requires review before the instrumentation can run again. A phone viewport exercises touch, layout and routing in Chromium on the runner CPU. It provides no measurement of iPhone CPU time, Safari performance or battery drain.

## Two contracts

- Use `FTSection87.create().update(parts, station)` for an ordinary editor. Each call rechecks all active vertices. This handles changes made in place and changes to membership or ordering.
- For independent alternatives starting at the same revision, call `const study = FTSection87.create().prepare(parts, 350.5)`. Evaluate `study.variant([replacement])` with complete replacement parts, including each affected dependent part. `study.variant([])` returns the captured base. Do not feed it an accumulating edit stream. Part insertion, reordering or a different section plane requires a fresh base. For an assembly solve or a joint, first resolve the complete geometry.

Both paths produce the same normalized coordinates as the full extractor for the tested variants. A hit says nothing about other slices or about physical accuracy. A part moving into the section must invalidate the result even if the previous contributors are unchanged.

## Measurement boundaries

1. Section only. The input mesh is already built. The test includes index preparation, the initial answer, 96 individual positive 1 mm Z translations, 96 restorations and three new intersections with their restorations. The three implementations rotate order. They include replacement selection and exclude geometry creation, output checking and rendering.
2. Shared review. Include one source load, an initial design and 110 targets. Compare the current editor path, the isolated study and an independent full rebuild of the same inputs. The old path already reuses unchanged part instances. Count finite numbers in the model, 81 wing stations, flight properties and linked report. All three paths take the same serialized inputs. Cloning study outputs is timed. Validation runs separately.
3. Flight. Each of six revisions runs eight profiles with and without power coupling. Compare all returned states and settings. Both use the hosted integrator. Only the aircraft preparation differs. This isolates any propagation of stale geometry into flight and does not benchmark a new integrator.
4. UI. Perform an actual equipment edit from 110 g to 130 g, check the new aircraft mass, undo, and visit Review, Flight and Design. The desktop viewport is 1440 × 900, touch is 390 × 844.

The [original engineering report](FLIGHTTRACE-87.md) measures the separate, expanded 87 suite. Its timing ratios cannot be multiplied by these results. No flight clearance, manufacturing release or independent physical validation follows from software agreement.

## Experimental assembly

For a private engineering checkout, add `--studies` to the existing 87 assembly command. The assembler first validates the two release archives and reconstructed sources. With this option the extra review runs on first opening Review for each revision. Edits still invalidate the review immediately. The study API remains separate from normal editing.

```js
// Run in a controlled XR engineering build after the sample loads.
const session = await FTStudy87.create()
const result = session.run(JSON.stringify(XR75.design()))
console.log(result.data.model.massKg, result.hits)
session.reset()
```

The extra profile is experimental. The public CI checks its packaging with stand-ins. Only a rebuild against the private release files can qualify the assembled site, its repair records, account flows and publication package for deployment. The hosted regression uses the public 86.6 solver and a temporary test adapter, while the private 87 solver already has its own wing reuse logic. Neither test grants production release status.
