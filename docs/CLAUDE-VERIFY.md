# Claude Code task for FlightTrace

Act as an independent scientific software reviewer and implementation engineer. Work from the current andrefp-co/flighttrace checkout. Confirm the remote, branch, SHA and working tree first. Preserve existing edits. Work in a separate local branch or worktree. Read README.md, docs/BENCHMARKS.md, docs/API.md, docs/PAPER.md and the test suite. Treat all expected numbers as claims to falsify. Run commands and fix reproducible defects. A review alone is insufficient when you can safely implement and verify a correction.

## Reproduce first

1. Run npm test and node tools/benchmark.cjs. Verify the binary fixture digests before following the independent reference procedure in docs/BENCHMARKS.md. Compare timestamps as well as values. Cover an alternate firmware generation, a full-length DataFlash file with established provenance, multi-instance BAT/IMU/GPS, unit metadata, duplicates, dropouts, clock resets and truncation. Preserve unsupported data warnings. Use independently derived expectations.
2. Run node tools/spice.cjs with the ngspice version recorded. Verify the RC step response analytically and compare all four presets at two resolutions. Check sine phase, signed power, energy balance, controller saturation and thermal assumptions. Compare the browser with the CLI using identical inputs. Trace a 30 percent payload increase from 1.2 kg through both resolutions and all nine gain pairs. Check that edits remain previews until accepted, that undo restores the original and that stale results cannot be applied.
3. Start a local static server. Use Playwright at 1440 by 900 and 390 by 844. Exercise the #cad, #bench, #schematic, #review, #projects and analyzer.html#diagnostics routes. Test keyboard navigation, overflow, print pagination and interactive findings. Check SVG node labels against the netlist. Verify linked CAD mass with a closed solid, negative scale, duplicate, translation constraint, deletion, cyclic links and undo. Test snapshot reload, missing storage, two tabs and failures during restore. Assert that an invalid import cannot clobber the previous project.
4. If Andres supplies the private ZIP separately, test its unpacked scripts in isolated temporary directories with a synthetic input and permissioned logs. Compare JSON with the public library and extract text from every PDF page. Keep this package, local paths, real telemetry, coordinates, secrets and customer files outside Git. Never submit a listing or contact a third party.

## Highest-value implementation work

- Add deterministic browser regression tests for genuine failures first. Fix numerical, data loss and unit errors before styling. Extend the decoder only with reference evidence. Use bounded memory for large multi-run comparisons and cancel stale analysis jobs.
- Challenge the poor ALFA result. Freeze a group split by original flight and recording day before experimenting. Compare a causal detector, the current robust rule and an end-of-clip baseline. Report coverage, event recall, false positives per hour when durations permit, latency, group uncertainty and per-family errors. Keep labels, filenames, clip duration and future values out of causal features. Do not tune on the final holdout or swap in the retrospective research model.
- If those checks pass, implement the smallest independently testable missing integration. Prefer nonlinear ngspice support with verified diode curves or a versioned project migration with conflict-aware sharing. Keep remote services and native code execution disabled by default. Do not claim a hosted service, sandbox or solver works without a real integration test.

## Deliver

Provide a severity-ranked list with file and line, a failing test before each fix, the minimal changes, exact commands and results, screenshots and residual risks. Show the before and after measurements. Identify skipped checks and why. Make local commits only. No force pushes, public uploads, deployments, credentials, spending or revisions to published research claims without Andres reviewing the evidence. Keep prose free of em dashes.

## Independent hardware pass

Exercise #pcb with a clean browser profile. Wire pins, modify R1, compare the preview to a direct ngspice run, drag a footprint, introduce a short, and prove stale or failed exports cannot escape. Independently reconstruct nets from Gerber copper and Excellon holes. Check the assembled dimensions against CAD. Compile drive.ino with a real Arduino core. Verify WebRTC between two separate devices as well as local room revision acceptance. Check Docker jobs on a disposable Docker host with known benign fixtures. Repeat OpenFOAM at 16, 32 and 64 cells across the gap, record mesh error and inspect boundary fluxes. Cite exact commands, versions, failures and corrections. Never order boards, flash hardware, upload designs or publish changes without approval.

## Graphics, hardware and CAD regression

Run npm test. Compare World in Auto and CPU at dusk, orbit both aircraft, pause, resume and check 4K PNG dimensions. Test the force-based trainer in a climbing turn. Check that its measured speed can diverge from the target. In CAD rebuild a rounded 50 by 30 mm plate with a 10 mm bore, undo, reload and inspect the drawing. Export each PCB return-layer option, run kicad-cli pcb drc on the board and compare copper, drill and pin coordinates against the Gerbers and BOM. Report ignored checks. Check scope alignment with a known offset and malformed CSV. Provide reproductions and separate numerical, visual and hardware evidence.
