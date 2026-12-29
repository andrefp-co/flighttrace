# FlightTrace 90 · Apple Silicon and energy

## Start on a cool Mac

Use a trusted local engineering build, native ARM64 Node.js 24 and a ventilated, hard surface. Let the Mac cool first. Close unrelated jobs, including Studio, before measuring. Keep the power source and Low Power Mode fixed. Stop with Control-C if the laptop heats up unusually. Avoid running the benchmark repeatedly to chase a better number.

From the extracted build directory, run the first command for a nonprivileged exactness check. The second is optional and measures warm workloads on this Mac.

~~~sh
node tools/mac90.cjs --check
node tools/mac90.cjs --measure
~~~

- **Check** uses no administrator privileges. Apple's command-line tools are needed for the native Metal path. With those tools missing, local CPU operations can still be tested. The script never downloads a compiler. A successful Linux check cannot establish Mac performance.
- **Measure** prints its commands before sampling. Authenticate in Terminal if macOS requests it. Never send credentials to anyone. The script runs only Apple's fixed measurement command through sudo. Do not start Node, Studio, the compiler or a shell with sudo.
- The run uses up to ten four-second sample blocks with rest gaps. Nominal thermal pressure is required at the block boundaries. This is a guardrail, not continuous thermometry. A sensor failure, power-mode change, excessive sample jitter, incomplete work or missing power channel stops the comparison.
- On success, read the terminal summary or open **FlightTrace-90-Energy-&lt;timestamp&gt;.json** in the working directory. It records the chip, OS, Node version, sample overlap, CPU and GPU power, exact comparison counts, trial results and recorded local route. There is no network transfer. The report does not contain your credentials or the aircraft geometry.

The privileged command is fixed. Inspect the available samplers on your Mac with the installed manual, `man powermetrics`.

~~~sh
/usr/bin/sudo /usr/bin/powermetrics --samplers cpu_power,gpu_power -b 1 -i 200 -n 20 -a 1000
~~~

## What the energy number means

Each sample is Apple's estimate of device-wide CPU and GPU power. Convert mW to W and multiply by the seconds overlapping completed work. Sum those energies and divide by the number of verified results.

\[
 E_{\rm result}=\frac{\sum_i(P_{{\rm CPU},i}+P_{{\rm GPU},i})\,\Delta t_{i}}{10^6 N}.
\]

Here the power values are in mW, overlapping durations in ms, and the result in joules per verified review or survey. The meter captures gross energy, including unrelated CPU and GPU work. No idle baseline is silently subtracted. It does not measure power at the wall or battery drain and cannot isolate app-specific joules. The comparison excludes browser drawing, cold launch, initial source parsing, native compilation and reference generation.

The harness collects individual sample headers on a separate event loop from the work. It estimates the sequence start from the minimum monotonic arrival offset after subtracting each cumulative elapsed time. That makes a late line less influential. The time alignment still has unknown fixed latency, sample boundaries assume piecewise-constant power, and the tool rejects more than 100 ms variation in arrival offsets. It uses complete cycles in a minimum 1.2 s interior interval and requires at least six overlapping sample bins. Insufficient data yields a hold.

| Workload | Basis for comparison |
|---|---|
| Full and incremental reviews | Each cycle moves P26 up 1 mm, repeats that review, restores stock and repeats. Every review checks the 350.5 mm section and compares all 11,320 numbers against a previously computed full control. The 89 control uses the original revision engine with the same installed kernels. |
| CPU and Metal surveys | One result is all 32 spanwise cuts on the stock XR already in memory. Both methods classify triangles, check every interval, reconstruct the same double-precision geometry and compare all 344,100 coordinates to direct controls. The active native path includes host communication and reuses input buffers. |

Each available mode runs once forward and once in reverse order. The signed percentage is one minus the ratio of the mean candidate and baseline energies per result, multiplied by 100. Negative values indicate greater energy use. Two pairs are an exploratory comparison with no statistical guarantee. A mixed direction must be reported as such. Compare results on the same machine under similar load.

## Where Metal is used

For each triangle, the plane only intersects when the smallest span coordinate is at most the plane coordinate and the largest is strictly greater. Sorted stations turn 32 classification decisions into two insertion positions. The optional Metal compute pipeline evaluates those positions using a monotone integer ordering of the binary32 words. Signed zero collapses only for comparisons. The host checks each position against its immediate neighbours using the original triangle snapshot, including misses. Any invalid interval stops the survey. All intersection and normalization arithmetic remains binary64 on the CPU.

The native helper is compiled in a temporary directory when needed. The local survey can reuse the pipeline and resident span coordinates across calls. An idle helper closes after 20 seconds. The Metal path applies to **the 32-plane survey only**. It does not accelerate the flight integrator, CAD kernel or every application calculation.

The check tests the stock and changed assembly, signed zero, subnormal values and all independent endpoints. With no prior energy result, it chooses Metal only when the warm classification beats the portable CPU by at least 5% in four of five pairs. The energy command replaces this decision, selecting Metal only if both pairs improve whole-survey joules by at least 5%. A later speed check preserves the measured energy choice. The local preference is tied to the native source and OS in ~/.flighttrace-metal90. Set FLIGHTTRACE_NO_METAL=1 before starting Studio to force portable CPU use. Cold compilation can outweigh warm gains.

## Reproduction

~~~sh
node --test tests/meter90.test.cjs tests/xr-sections90.test.cjs
node tools/planes90.cjs
python3 -B tools/shader-audit90.py
~~~

The optional shader arithmetic check needs Python 3 and a C++ compiler. It extracts the bundled kernel expressions and compares their host C++ results with JavaScript over the real XR and 750,000 other finite triangles. This checks arithmetic only. The native Mac check must still validate compilation, dispatch and resident buffer updates on Metal.

The portable benchmark starts with validated positions in memory. It includes snapshot capture, CPU classification and reconstruction, then compares all normalized coordinates with 32 independent direct cuts outside the timer. The benchmark does not establish GPU acceleration, M2 energy or a safe temperature. The survey describes geometry only. It cannot validate aerodynamic loads.

Apple documents [GPU compute pipelines](https://developer.apple.com/documentation/metal/performing-calculations-on-a-gpu), [Mac energy monitoring](https://developer.apple.com/library/archive/documentation/Performance/Conceptual/power_efficiency_guidelines_osx/MonitoringEnergyUsage.html) and [laptop ventilation](https://support.apple.com/en-us/102336).
