# FlightTrace 89 • Automatic display and thermal controls

Use **Flight → Setup → Display → Automatic**. Version 89 starts in Automatic even if an older build saved a manual choice. New manual 20, 30 and 60 fps preferences persist until you switch back to Automatic.

The line under Display shows the current cap and the source of the decision. A Mac platform hint starts at 20 fps. A machine reporting at most four logical processors or four GiB of device memory starts at the same cap. Other devices start at 30 fps. The browser cannot identify an M2 reliably. These hints select a starting budget.

## What changes

| Signal | Response |
| --- | --- |
| Sustained pressure in two consecutive one-second windows | Automatic steps down through 30, 20, 15 and 12 fps. Motion uses smaller WebGL buffers. |
| Ten consecutive comfortable windows | Automatic recovers one level, up to the device's starting cap. |
| macOS Low Power Mode | Maximum 20 fps, including manual modes. |
| macOS fair thermal pressure | Maximum 15 fps, including manual modes. |
| macOS serious or critical pressure | Flight pauses. Playback, stepping and trim batches are blocked. CAD painting and manipulation pause. |
| Return to nominal | Samples spanning at least ten seconds, with no gap over 7.5 seconds, unlock controls. Restart flight manually. |
| Tab hidden or window blurred | Pause flight and discard accumulated wall time. Return and resume manually. |

A stressed window has at least two slow callbacks and at least 20% callback gaps over 38 ms, or the measured flight callback work occupies over 34% of the interval. A comfortable window has fewer than 5% slow callbacks and under 16% callback work. These are scheduling heuristics. They cannot report temperature, GPU utilization, wattage or energy savings.

The solver still steps in 10 ms increments. Automatic controls only change when samples are painted. On constrained clients, the trim batch yields after approximately 5 ms of work, checked between groups of ten simulation steps, then waits 10 ms. A normal pause restores full flight rendering detail. The CAD pixel budget changes only the viewport and outline buffers. Engineering calculations keep using the source coordinates.

## Optional local Mac sensor

The loopback Studio running on the Mac reads the system-wide pressure category through Foundation's NSProcessInfo API. It uses macOS's built-in /usr/bin/osascript with a fixed JavaScript for Automation expression. No script or executable path comes from a request. The child has a 1.2 s deadline and a 1 KiB output limit. Identical concurrent requests share one child process. The local route requires a same-origin fetch and the Studio loopback Host header. The client samples at startup and during work, at most once every five seconds, and polls during a visible cooling hold. There is no always-running monitor or external telemetry service.

Set FLIGHTTRACE_NO_THERMAL=1 before starting local Studio to disable the sensor. Hosted pages, non-Mac browsers, unavailable sensors and failures use frame feedback. A missing reading during an existing cooling hold cannot clear the hold. The browser cannot sense the Mac's internal temperature or promise a cool chassis. This guard cannot preempt arbitrary synchronous work. Stop a session if the machine remains uncomfortable or the operating system reports a thermal problem.

Apple documents the [thermal state categories](https://developer.apple.com/documentation/foundation/processinfo/thermalstate-swift.enum) and [Low Power Mode indicator](https://developer.apple.com/documentation/foundation/processinfo/islowpowermodeenabled). The thresholds and recovery policy in this release are FlightTrace design choices.

## Reproduce

Run the policy and mocked macOS probe checks with Node's built-in test runner.

    node --test tests/power89.test.cjs

The display harness requires Playwright for Python, Chromium with WebGL 2, and the private engineering builds. Use a browser executable path appropriate for the test machine.

    python3 tools/check-display89.py ../FlightTrace-88 . --width 1440 --browser /path/to/chromium
    python3 tools/check-display89.py ../FlightTrace-88 . --width 390 --browser /path/to/chromium

Add --core to use a smaller page containing only the real XR source loader, CAD and flight modules. The harness checks all 96 registered parts and the source digest. It simulates a Mac platform hint, replays the same two seconds of input timestamps, compares each simulation state and all 1,200 trim steps across builds and counts scene submissions and pixel areas. It tests hidden-tab cancellation and injects synthetic pressure readings to check cooling and recovery. Controlled timestamps and software rendering cannot establish real-time performance. Validate sustained heat, the actual Foundation bridge and battery use on a physical Mac separately.
