# FlightTrace 94 · measure the same XR workload on one computer

Use the extracted engineering workspace with Node.js 24. No account, network, purchase or separate benchmark data is required. Run from a normal user account in the root directory. Close other busy applications. Keep the same power source, power mode and cooling conditions for the whole comparison. Stop if the machine gets hot.

## Measure energy or verify performance

| Goal | Command |
| --- | --- |
| Measure the 110 edits with an available built-in meter | `node tools/energy94.cjs --edits --measure` |
| Measure the first stock review in a fresh process | `node tools/energy94.cjs --first --measure` |
| Use a live cumulative energy meter log | `node tools/energy94.cjs --edits --external meter.csv` |
| Time the edits without requesting a meter | `node tools/energy94.cjs --edits --check > edits.json` |
| Time fresh stock reviews | `node tools/energy94.cjs --first --check > first.json` |
| Recheck a saved file | `node tools/confirm94.cjs edits.json` |

For a measured run, substitute its actual FlightTrace-94-Energy-*.json name in the last command. Keep the file private. It records the host, processor, timings, XR identity and meter samples. It does not contain design geometry. The checker independently recomputes power integration, means, repetition counts and the two paired energy differences. It cannot authenticate a computer, a meter, or the execution that produced the JSON.

With no options the tool selects edits, offers a supported local meter and falls back to timing. An explicit --measure fails if a sensor is unavailable. Timing-only records always have null joules. Elapsed time, processor time and battery percentage cannot establish how many joules were consumed or whether the machine ran cooler.

| Computer | Measurement scope |
| --- | --- |
| Apple Silicon, including M2 | Use a native arm64 Node process in Terminal. Only the fixed Apple powermetrics invocation requests administrator access through sudo. Never run Node with sudo. Integrated CPU and GPU power estimates include background activity and exclude the display and wall losses. |
| Linux with readable powercap | Processor package energy across exposed domains. No privilege change. Separate GPU, display and wall power are outside this scope. |
| Windows or a host without a supported built-in meter | Timing works without hardware. For energy use a live log from an existing suitable meter. The value includes whatever the meter covers. |

An external meter must write a live UTF-8 CSV headed `epochMs,joules` with increasing integer Unix milliseconds and nondecreasing cumulative joules, at most 250 ms apart. The last complete line must be no older than one second at launch. The system clock and meter clock must agree. The tool interpolates energy at both endpoints of each block, checks clock agreement and rejects gaps or resets. Use a regular file up to 4 MiB. Only the intended test computer should be on that meter. Powercap wrap or reset during a measured block, missing Apple channels, insufficient Apple sample coverage or a changing Apple low-power setting invalidate the run.

## What the comparison includes

The real XR-AHE-1 Article 14 review has 96 parts and 520,842 active triangles. Before sampling, the 93 design session must agree with a full rebuild on all requested numerical outputs. The tool measures independent 93 and 94 sessions in the order 93, 94, 94, 93. Each arm checks its answers against the full rebuild. Section geometry and the logical receipt must agree. Each engine can legitimately rescan a different number of triangles. The two scan counts must be nonnegative integers and sum to the full active triangle count.

- **Edits** start after loading the aircraft, opening a new worker session and checking stock. Each sequence includes 110 edits, 1,253,412 numerical values across 1,386,881 output fields and 110 receipt checks. The timer includes all output comparisons. A faster solver can still spend substantial time comparing fields. Use the separate edit matrix for kernel timings.
- **First review** includes a new child process, source loading, solve, result transfer, verification of 11,320 numerical values and process exit. The OS may keep file pages warm. CPU totals include the parent and the child's time up to result serialization. Browser startup, rendering and network time are outside both workloads.

An untimed pilot chooses equal, whole workloads for every measured block. Each must last at least 1.2 seconds within a bounded sample window. Each version's reported energy per result is the mean across its two blocks. Savings equal 100 × (1 − mean94 / mean93). A direction is highlighted only if both neighboring comparisons agree by at least 5%. This is a screening rule. Repeat independent comparisons on a quiet machine and report the spread. Do not extrapolate energy ratios to another CPU, power mode or meter.

## Automatic browser scheduling

The existing thermal policy takes priority. During motion, the 94 scheduler allows at most 30 automatic CAD draws per second on an unconstrained desktop and inherits tighter existing limits. It limits automatic presentation to 20 on battery, with data saver or queued input, and 12 at or below 20% while discharging or after two consecutive stressed callback windows. Recovery requires six easy windows. It also lengthens voluntary pauses between diagnostic batches. Unsupported hints are ignored. It preserves full resting resolution, explicit display settings subject to thermal limits, synchronous picking, the 10 ms physics step and verification. A still page adds no periodic polling from the new scheduler.

Browser hints govern work cadence. They do not measure power or temperature. The local Mac thermal guard checks pressure periodically in the measurement tool and stops on elevated or unknown pressure. Other hosts have no equivalent thermal interlock in this tool. Neither the scheduler nor periodic sampling guarantees safe temperatures.
