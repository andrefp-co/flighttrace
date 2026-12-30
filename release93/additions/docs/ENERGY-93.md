# Measure FlightTrace 93 against 90 on your computer

Use the assembled FlightTrace 93 engineering folder with its pinned 90 fixture and bundled XR data. Run from a normal account in Terminal, PowerShell or a Linux shell with Node.js 24. Close other busy applications, use a stable power source and let the machine cool before testing.

```sh
node tools/energy93.cjs
```

The command runs locally. It prints elapsed milliseconds, CPU milliseconds and any measured joules per verified result. It saves a timestamped `FlightTrace-93-Energy-*.json` in the current directory. The file includes OS and chip details, trial times, numerical counts and meter readings. It contains no model geometry. Keep it private unless you intend to share it.

| Host                                              | Automatic measurement                                              | What the number covers                                                            |
| ------------------------------------------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| Apple Silicon, including M2                       | With native arm64 Node and interactive consent, Apple powermetrics | Estimated CPU and GPU energy across the device                                    |
| Linux                                             | Readable Intel or AMD RAPL package counters under powercap         | Sum of exposed package domains, excluding duplicate drivers and nested subdomains |
| Windows and hosts without usable built-in sensors | Elapsed time and CPU time                                          | Energy remains unknown. Use a live external meter for joules                      |

On a Mac, accept the prompt only if you are comfortable using Apple's sampler. Only the fixed `/usr/bin/powermetrics` invocation uses `sudo`. Never launch Node as root. Declining the prompt selects timing only. Unknown or elevated macOS thermal pressure, or a change in Low Power Mode, stops the test. These periodic checks cannot guarantee cool operation. Stop with Control-C if your computer feels too hot. Linux and Windows have no thermal check in this tool.

## Additional commands

- `node tools/energy93.cjs --check` prints the timing report as JSON to standard output. It requests no energy sensor or privilege. On a Mac the thermal guard still runs.
- `node tools/energy93.cjs --measure` requires a built-in energy meter. On Apple Silicon this explicitly requests the fixed sampler through sudo. If Linux counters are restricted, keep the existing permissions and use timing or an available external meter.
- `node tools/energy93.cjs --external meter.csv` reads an already running meter log. No device driver or purchase is required for the default timing path.
- `node tools/confirm93.cjs report.json` rechecks a saved report. Replace `report.json` with its actual filename. The check recalculates averages, energy integration, pairwise savings and operation counts. It cannot authenticate the host, the sensor or the program run.

A sensor failure after measurements begin invalidates the run. A missing reading never becomes zero joules. Explicit timing reports contain `measured: false` and null energy fields.

## External meters, including on Windows

Use a meter that can log **cumulative joules** on the same clock as the benchmark. Start a fresh regular CSV file of at most 4 MiB with header `epochMs,joules`. Each following line must contain a strictly increasing 13-digit Unix timestamp in milliseconds and a nondecreasing decimal number of joules, separated by a comma. Use UTF-8, a decimal point, no grouping or quotes and a newline after each record. Provide at least two samples before launch. Keep appending and flushing throughout the run at intervals of at most 250 ms. Do not feed power in watts, battery percentages or simulated values into a real comparison.

The tool interpolates cumulative joules at each block boundary and takes the difference. It rejects gaps within a block, missing endpoints, clock jumps, counter decreases and blocks with no registered energy. Include only the intended device on the meter. A wall meter may also measure battery charging, display use and adapter losses. Keep these conditions constant.

## What each result means

Both versions use the same 96-part XR and checked source. A temporary pinned copy of 13 solver files and three data files from 90 supplies direct comparison results with reuse disabled. The benchmark checks each timed return value against those controls. Passing this test establishes agreement on these inputs, without validating the real-world physics.

| Task            | Included                                                                                                                                                                          | Excluded                                                                                     |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| First XR review | New process, solver imports, source load, nine repairs, geometry check over 520,842 triangles, result transfer, process exit and comparison of 11,320 numbers                     | Preparing the reference, browser rendering and network loading. OS caches may be warm        |
| Late gust edit  | Alternating 0.2 s roll pulses at 10.20 s in a 12 s run, including comparisons of all 44,518 numerical outputs across 1,201 states. Version 93 skips 1,000 of 1,200 steps per edit | Model preparation, initial flight, 12 warm-up edits, generating the references and rendering |

Elapsed time uses a monotonic clock. Review CPU time sums the parent CPU and each child through solver return, excluding final child serialization and exit. Edited flight CPU uses the active worker thread when available and otherwise process CPU time. Concurrent activity can make CPU time larger than elapsed time. Neither metric measures watts, heat or joules.

The run orders each task as 90, 93, 93, 90. For physical measurements two pilot timings select one equal operation count for all four blocks. Powercap readings bracket each block with intermediate reset checks. Apple measurements integrate each 200 ms CPU and GPU sample over its overlap with verified work. An observed wrap, reset, missing channel or insufficient coverage invalidates the measurement. No method subtracts idle power. Background work and sampling overhead affect the measurement.

Each version's energy per result averages its two blocks. Savings equal 100 × (1 − mean93 / mean90). The summary requires at least 5% in the same direction in both adjacent pairs before highlighting a difference. Two pairs provide a preliminary comparison. Repeat independent runs on the same machine with the same meter before drawing conclusions. A reading from one host or meter cannot establish savings on another.

## Measure the 110 design edits separately

```sh
node tools/energy93.cjs --edits
```

This selects the design workload alone. Add `--check` for elapsed and CPU time, `--measure` to require a built-in sensor or `--external meter.csv` for a live meter. The denominator is one **verified design edit**.

The benchmark first compares 90's fast solver with complete 90 reruns on the stock model and all 110 edits. Each timed block starts with a new session and an untimed, checked stock review. It then replays the exact ordered sequence from the design comparison, including 96 part moves, section crossings and equipment, density, power and repeat edits. For energy coverage a block may repeat whole sequences, always with equal operation counts across all four blocks. Each sequence checks 1,253,412 numbers among 1,386,881 output values and compares all 110 section receipts with those from the pinned 90 fast solver. Generating the reference, opening the session and checking stock are outside the measured interval.
