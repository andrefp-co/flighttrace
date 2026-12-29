# FlightTrace 91 · Energy per checked XR section survey

The local benchmark compares two CPU routes on the 96-part XR. Its unit of work is one complete 32-station section survey, including the returned engineering summaries. It does not measure the entire Studio, flight dynamics, rendering, structural analysis, or a full Mac battery discharge.

## Run locally

Use the engineering package and native Node.js 24. Run in the directory containing `tools`, `api` and `data`. No subscription, cloud service or uploaded project is required.

~~~sh
node tools/mac91.cjs --check
~~~

This portable check produces timings and `joules: null`. It never asks for administrator privileges or changes a preference. Use it first to check both designs.

On a cool Apple Silicon Mac, close other demanding apps, keep power mode and power source steady and use Terminal directly. Stop if the machine gets hot. Do not run FlightTrace or Node with sudo.

~~~sh
node tools/mac91.cjs --measure
~~~

Review the printed command before approving it. Only Apple's `/usr/bin/powermetrics` is invoked via `/usr/bin/sudo`. Declining leaves the preference untouched. On success the tool prints joules per survey, the percentage change, whether both pairs agree, and the chosen CPU route. The private `FlightTrace-91-Energy-*.json` file in the working directory includes all contributing power bins, durations, verified counts, software fingerprint and comparisons. Keep it out of source control. No credentials are stored.

## What counts as a pass

- The stock geometry includes all nine checked repairs. The second design moves P26 by 1 mm along Z. For each, a separate full triangle sweep checks all 344,100 normalized coordinates against the indexed route across 520,842 triangles. The two sets of station summaries must differ.
- Each timed cycle reviews the edit twice and stock twice. The fresh route solves four times. The cached route solves twice and reuses each exact successful result once. Every returned engineering field must match the controls exactly. The expected solve or reuse flag is also checked. The display reason may differ.
- Both entries are cleared after every cycle. Each block starts a new worker. Timing includes launch, model loading, reconstruction, both initial fills, summary checks and shutdown. The two reference sweeps and the outer CLI launch are excluded. The operating system may cache file reads.
- Metal is disabled for both sides. The 91 CPU benchmark does not change the existing Metal approval. It overrides any previous CPU preference for the comparison only.
- The meter uses two pilot blocks to size identical whole cycles. Four measured blocks run in fresh, cached, cached, fresh order. The meter integrates overlapping portions of 200 ms power samples across the work interval. A block must cover at least 1.2 seconds inside a complete sample window of 4 to 16 seconds. Missing channels, excessive delivery jitter, inadequate coverage or a failed check invalidate the run. Thermal pressure must be nominal at block boundaries and low-power mode must stay unchanged at those checks. These are periodic safeguards and cannot guarantee a particular temperature.

The estimate covers device-wide CPU and GPU power during the timed work. Background activity and time alignment of the sample bins can affect it. There is no idle subtraction, process-level attribution, display measurement or wall meter. A faster run alone cannot establish energy savings. Repeat the measurement on a quiet machine and compare both paired percentages before drawing conclusions.

## Local preference

By default Studio can reuse an exact successful survey. Only when fresh consumes at least 5% less energy than cached in **both** paired comparisons does the tool select fresh CPU solves. Mixed results keep reuse enabled. The two pairs are a practical choice rule, with no claim of statistical significance or transfer to other workloads. The decision applies to the CPU survey regardless of current power mode, so calibrate in the mode used most often.

The private record at `~/.flighttrace-energy91/cpu.json` expires after 30 days. Changed benchmark or solver sources, Node version, OS release, CPU model and unreadable preferences restore the default on the next load. To reset early, remove that preference file and restart local Studio. A running process refreshes the file at most once per minute. The record contains no geometry and can never supply a verification result.

## Source lifetime and calibration

The local review service holds at most two exact successful CPU or Metal survey results, including the source digest and the requested backend in each key. The result cache is private to that process. Verified geometry can also serve subsequent recipes for 25 seconds of inactivity. A rejected survey clears the survey cache. Fresh mode bypasses both levels. A local station survey is never evidence of airworthiness.

## Development checks

Linux x86-64, Node 24.24.0. The original-release comparison used eight independent worker blocks, four per version. Each processed P26, P26, stock, stock, P26, stock. Both first fills, worker startup, result comparisons and shutdown are timed. The two independent reference sweeps run before timing. Four of six requests can reuse results. The same-build measurement uses four requests per worker, half repeats.

| Workload | Mean baseline | Mean 91 | Speedup |
| --- | ---: | ---: | ---: |
| Original 90 vs 91, six surveys per block | 257.04 ms | 71.39 ms | 3.60× |
| 91 fresh vs 91 cached, four surveys per block | 329.51 ms | 143.34 ms | 2.30× |

Run `node tools/surveys91.cjs ../FlightTrace-90` and `node tools/mac91.cjs --check` to reproduce. These timings depend on repeat frequency and background activity. No M2 energy or temperature measurements were available.
