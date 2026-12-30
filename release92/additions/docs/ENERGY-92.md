# Measure energy on an M2

Run this on the **physical Mac** from the extracted FlightTrace-92 folder with native ARM64 Node.js 24. The archive includes the version 90 solver inputs for comparison. No separate 90 installation, account or hosted API is needed.

1. Start with a cool computer. Close other demanding apps and keep the charger, power mode and display settings unchanged. Stop the run with Control-C if the machine becomes uncomfortable.
2. Open Terminal in the package folder and run this command.

~~~sh
node tools/mac92.cjs --measure
~~~

3. Look for the two joules-per-result lines and the new **FlightTrace-92-Energy-…json** file in the working directory. The report stays on your computer. A negative saving means the measured candidate used more energy.

Only Apple's fixed `/usr/bin/powermetrics` sampling command runs via `/usr/bin/sudo`. Your account must be allowed to use that command. The OS may ask you to authenticate locally. Never run Node or FlightTrace as root. The script does not collect credentials.

If you only want a correctness and timing check on a supported Node installation, run `node tools/mac92.cjs --check`. It makes no privileged requests and leaves energy fields empty. This also works on Linux. Test records with unavailable sensor data do not count as measurements.

## What the benchmark measures

| Task | Included in each measured operation | Outside the timer |
| --- | --- | --- |
| First XR review | New Node process, solver imports, actual 96-part source load, 9 checked repairs, 520,842 triangles, independent section check, result transfer, process exit and comparison of 11,320 numbers | One-time reference reconstruction, independent control generation and browser display |
| Late flight edit | At 10.20 seconds of a 12-second gust flight, alternate a 0.2-second control pulse. Each arm checks all 44,518 numbers across the return data, including 1,201 samples. The 90 engine integrates anew. The checkpointed engine skips 1,000 of 1,200 steps and replays the 20-step bridge. | Model preparation, baseline flight, 12 warm-up edits, reference generation and browser display |

The first review is **process cold**. OS file caches can be warm. Both paths use the same project, direct controls and comparison logic. The reference control run disables Continuum before loading the original 90 source. Native Metal and other applications are not isolated by this test.

The benchmark prepares a private temporary directory from 13 byte-pinned version 90 JavaScript files and three checked input assets. The original 90 engineering archive has SHA-256 `475fa28048f5ff9b5680567a2bffc34a6ea03b8a8bb5db34d0b1bf3120e576e1`. During assembly a small reverse patch reconstructs the changed baseline files from the unmodified 91 archive. The resulting 16 hashes match the original 90 files. The temporary directory is removed on normal completion and handled failures.

## How to interpret the result

- Each task runs two sizing trials, then four equal-count measured blocks in 90, 92, 92, 90 order. Every timed result must exactly match its independent control, including numeric signs and discrete events.
- The tool integrates only the overlap of each CPU and GPU sample with the measured work interval. For each block, joules per result equal the sum of (CPU mW + GPU mW) × overlap ms, divided by 1,000,000 and by the number of verified operations. Each version's score averages its two blocks. The reported saving is 100 × (1 − score92 / score90).
- A lower reading is highlighted only if **both pairs** show at least 5% lower energy. The same rule applies to increases. The remaining outcomes are inconclusive. This is a screening threshold. Repeat on a quiet system before drawing a performance conclusion.
- The sampler takes 200 ms intervals for 4–16 seconds per block. Missing channels, non-finite values, missing coverage, too little work, high arrival jitter and unfinished blocks invalidate the run. The script polls the macOS thermal state before, during and after blocks. An unknown or elevated state, or a Low Power Mode change, prevents acceptance. Polling is periodic and cannot guarantee safe temperatures.
- The estimate covers **device-wide CPU plus GPU energy**, including background activity and measurement overhead. It excludes display power and does not measure total wall energy, battery lifetime or temperature. It has no idle subtraction. A timing ratio cannot determine the energy ratio. For the installed sampler's channel descriptions and limitations see `man powermetrics` on that Mac.

## Recheck the arithmetic locally

From this package on any computer with Node 24, pass exactly one saved JSON path. Replace the example filename with the actual path.

~~~sh
node tools/confirm92.cjs /path/to/FlightTrace-92-Energy-example.json
~~~

The checker recomputes energy from the raw overlaps, checks timing and work counts, and verifies the paired percentages. It rejects a timing-only report. This checks internal consistency. The file cannot prove its hardware origin or authenticate the original sample stream.

The report contains the chip model, OS and Node versions, timestamp, Low Power Mode, XR source digest, timing, observed power windows and workload counts. Review it before sharing. The command does not upload files or change the current display and solver preferences.
