# From a signal to an inspectable interval

FlightTrace answers a narrow question. When did a measured channel depart from its recent behavior or from a selected reference? A change can be an expected maneuver, a logger artifact or a real disturbance. A score alone cannot establish which.

## Project comparison

Approximate stars displayed by GitHub during the December 2026 review. This is a selected cross-section of telemetry, robotics and flight projects. Stars measure attention, not diagnostic accuracy.

| Project | Stars | Design lesson applied here |
| --- | ---: | --- |
| [Grafana](https://github.com/grafana/grafana) | 78.5k | Make thresholds adjustable and let the operator inspect the underlying data. |
| [Rerun](https://github.com/rerun-io/rerun) | 12k | Keep a common timeline across signals and let other software consume results. |
| [PlotJuggler](https://github.com/PlotJuggler/PlotJuggler) | 6.4k | Separate streaming inputs from visualization and reuse the same review for recorded files. |
| [QGroundControl](https://github.com/mavlink/qgroundcontrol) | 5.2k | Keep incoming values and acquisition state visible together. |
| [Mission Planner](https://github.com/ArduPilot/MissionPlanner) | 2.4k | Offer integration points. FlightTrace uses numeric streams and a JSON command-line interface. |
| [PX4 Flight Review](https://github.com/PX4/flight_review) | 282 | Keep ULog review available in a browser. Here the data stays on the device. |

## Method

1. Split a selected signal into elapsed-time bins at least 250 ms wide, increasing the width for windows above 3,000 seconds. Take the upper median of up to 31 evenly sampled observations in each bin. Preserve the underlying log. Breaks in the source split bins and reset rolling history.
2. Compare the current bin with the previous 12 to 40 populated bins or an explicit learned interval. Use the absolute deviation from their median divided by the largest of 1.4826 times the median absolute deviation, a user floor, 1e-8 times the absolute median and 1e-9. This is a Hampel-style screen, adapted from the discussion in [Duarte and Sakr](https://arxiv.org/abs/2511.20139). No observations are replaced.
3. Require at least two consecutive evaluated bins beyond the threshold in the same direction. Keep the strongest observed score in each run and rank up to 50 runs. [Hundman et al.](https://arxiv.org/abs/1802.04431) motivated grouping unusual telemetry samples into reviewable sequences. This implementation uses a robust baseline and does not train an LSTM or reproduce their threshold algorithm.
4. Pair a flagged voltage reading with a nearby current sample when available, and show the actual sample times. [Barai et al.](https://www.nature.com/articles/s41598-017-18424-5) discuss how measurement timescale affects resistance estimates. FlightTrace does not infer battery resistance or a causal fault from this pairing.

A fixed reference stores a single center and scale for one channel. Match units, configuration and operating state across recordings. The reference survives file changes in the tab, but refreshing clears it. The rolling mode adapts to persistent shifts. It can miss gradual drift, isolated spikes, short events and changes during warmup. Nearly flat signals can produce enormous scores. Set a meaningful scale floor in sensor units. The browser presets are illustrative. The CLI defaults to a floor of zero, so specify the same floor for comparisons.

The live view recomputes the selected channel over its latest 2,000 readings. At high rates this can be too little history. Stop and review the full capture. The preview and final review can differ due to window alignment and bin width. A score is a distance, never a probability. No autonomous action is taken.

## Validation and limits

Run `node tests/inspect.test.cjs`. The seeded test generates 40 synthetic 20 Hz traces with slow drift, bounded noise and three large downward steps per trace. A low episode matches a labeled interval once if they overlap. Unmatched predictions and missed intervals are counted separately. This simple event-level check follows the range-based motivation of [Tatbul et al.](https://arxiv.org/abs/1803.03639) and does not implement their full scoring framework.

The initial run matched all 120 injected intervals with zero extra predictions on that generator. This is an easy controlled test with large signals relative to noise. It does not establish accuracy on aircraft. Additional checks cover constant signals, isolated spikes, a reference shift, a recording gap, split serial messages, malformed rows, reordered JSON fields and the row limit. Run the parser and worker tests described in the README separately. The serial decoder is tested with generated input. Physical board compatibility remains unverified.

## Review a recording

- **PX4 sample** opens a numeric excerpt from the public pyulog test suite. It is separate from the **Kitty Hawk survey**, which uses simulated measurements and an illustrative location.
- **AI review** ranks combinations of two to six plotted signals using a local Isolation Forest. Switch to **Lowest voltage** with Battery plotted to compare a simple alternative on the same aligned frames. Download the complete scores, values and source times.
- **Search** or **/** finds channels, event labels and timestamps like 02:04 or 124.5. Use **Expand** to pan, zoom and replay a geographic route. **Streets** is optional.
- **Statistics** adds RMS, population standard deviation, effective rate and covered time. Rates count distinct sample intervals divided by the first-to-last span, including gaps. Covered time excludes detected breaks. Display digits do not establish sensor accuracy.

See the [pilot benchmark and research plan](RESEARCH.md) for results, limitations and reproduction steps.

## Run a live experiment

1. Open **Live lab** → **Start simulator**. The simulator starts with eight seconds of synthetic history.
2. Choose **Inject voltage dip**. Watch the amber interval appear on the live chart. After two seconds, select **Stop** → **Review capture**.
3. Open **Scan signals**. Select a low-voltage finding to see the current at the same time. **Save findings** exports ranked intervals, scores and nearby readings as JSON.
4. For a repeatable comparison, select a stable interval with **Set interval**, then **Scan signals** → **Learn this interval**. Load a second file and scan the same channel. Clear the reference to return to a rolling baseline.

**Bring your own project.** Use Live lab to paste CSV, TSV or flat numeric JSON lines. For USB serial, use a Web Serial browser such as desktop Chrome or Edge over HTTPS. Connect a bench logger, choose its baud rate and send newline-terminated text. The app sends no commands. Opening a port may reset the device. Binary MAVLink, direct flight controller protocols and in-flight use are outside scope.

    time_ms,battery_v,current_a
    0,16.2,4
    100,16.1,5

Or send one object per line. Use a single time_s, time_ms or time_us field, lowercase identifiers, up to 16 numeric signals, a fixed schema and strictly increasing times. CSV needs one header. Avoid multiple aliases for the same signal. Rejected rows are counted. The preview uses the last 2,000 samples. Save CSV after stopping to keep up to 50,000 accepted rows or 8 million accepted line characters. Captures live in memory.

    {"time_ms":0,"battery_v":16.2,"current_a":4}
    {"time_ms":100,"battery_v":16.1,"current_a":5}

## Automate a review

With Node.js 20 or newer, list channel names, then pass one exact name, a threshold and a scale floor in channel units. Standard output is JSON. Errors exit nonzero. Check the evaluated bin count before interpreting an empty result.

    node tools/inspect.cjs flight.ulg
    node tools/inspect.cjs flight.ulg "Battery · V" 5 0.025 > findings.json
    node tests/inspect.test.cjs

The detector is statistical and works offline. See [methods, project comparisons and test limits](METHODS.md) before interpreting a flag.

## Explore the built-in flight

1. In the Kitty Hawk demo, select **Power** above the charts. Click **15 s** beside **Voltage dip** to isolate the event.
2. Move the playback slider to the far left of the 15-second window and choose **Pin reference**. Click **Min battery** to see how much voltage and current changed at the lowest voltage in that interval.
3. Choose **Channels** to search and plot up to six signals. Click any minimum or maximum in the statistics table to jump directly to its sample. Tap the ground track to seek by position.
4. Drag across a chart to zoom or choose **Set interval** to enter exact seconds. **Export** offers CSV samples, JSON statistics with events and pinned comparisons, or a printable view for PDF. **Full log** clears zoom.
5. Drop a PX4 ULog or CSV anywhere on the page. **Guide** includes a sample file. Search events by name or elapsed time and step through matches with the arrows beside the search box.

**Check your result**  
In the synthetic demo, the reference at 02:58.5 and the voltage minimum at 03:05.7 are 7.2 seconds apart. Voltage falls by 0.971 V while current rises by 9.873 A. These changes describe the simulated signals and do not establish a cause.

With the page focused, Space toggles playback, arrow keys step by 1% of the visible interval, P toggles the reference and F restores the full recording.

## How to read the interval summary

- **Track** sums horizontal distances between consecutive recorded points inside the interval. It skips zero-time pairs and breaks longer than five typical periods or two seconds, whichever is longer. Drift and position resets can inflate distance.
- **Estimated mAh** integrates current with the trapezoidal rule over complete sample pairs. The displayed seconds show how much time the estimate covers. Partial edges and long breaks are excluded. Signed CSV current stays signed. PX4 negative current readings are excluded.
- **Channel gaps** counts unusually long intervals between adjacent readings per channel. Select the count to jump to the longest break for each affected channel. Try it in the demo, where the Satellites channel has a four-second break at 01:50. Undo zoom restores the previous view.
- The typical period is the lower median of positive deltas among the first 2,000 timestamps. Only pairs inside the selected interval count. Missing edges, slow sampling and short recordings can hide gaps. Event-driven channels can have intentional pauses. This check cannot determine aircraft health.

JSON includes `summary.track_m`, `summary.charge` (mAh and covered seconds), channel gap counts and per-channel gap timing. Missing estimates are null.

## CSV format

Provide a header and at least two distinct times in ascending order. Comma, tab and semicolon delimiters are supported. Use decimal points. Quoted single-line fields are accepted. Blank and NaN cells are omitted. Any other cell that is not a plain decimal number, such as 11,5 or 0x10, is omitted and counted in a note. Valid time rows still define the recording boundaries. The earliest valid time becomes zero.

    time_s,east_m,north_m,height_m,speed_m_s,battery_v,current_a,event
    0,0,0,0,0,16.7,0.6,Start
    1,1,2,4,2.24,16.3,8,Climb

| Field | Meaning |
| --- | --- |
| time_s, time_ms, timestamp_us | Seconds, milliseconds or microseconds. Bare timestamp assumes PX4 microseconds. Bare time or t assumes seconds. |
| east_m, north_m | Optional local track, meters east and north |
| lat, lon | Optional decimal degrees. Converted to approximate meters relative to the first coordinate for short flights. |
| height_m, alt_m, speed_m_s, battery_v, current_a, roll_deg, pitch_deg, yaw_deg | Recognized channels. Other numeric columns remain selectable under their original normalized names. |
| event | Optional text marker. Row gaps over two seconds also get markers, including on intentionally slow logs. |

The interval export uses long format (time_s, channel, value) grouped by channel. It is intended for analysis in a spreadsheet or script. Input uses wide format as above.

## PX4 ULog support

The reader uses [ULog format records](https://docs.px4.io/main/en/dev_log/ulog_file_format) to resolve fields by name, including arrays. It reads instance 0 of selected position, attitude, angular velocity, battery, GPS, vehicle status, land detection, airspeed and combined sensor topics. Euler angles use scalar-first quaternions. Local height is negative NED z relative to the local origin. Ground speed is the magnitude of the horizontal velocity vector. The route map displays valid geographic points when available. Distance uses local positions when available and falls back to the approximate geographic projection. A white point marks the start. Estimator resets may shift the track.

Timestamps are differenced in integer microseconds before conversion to seconds. A file that ends inside a record keeps every complete record before the cut and adds a note. Data from a second instance of a supported topic, or a supported topic with a nested layout, is left out and named in a note.

Events include raw state changes and logger dropouts. Dropout times are approximate, anchored to the previous decoded timestamp. A dropout indicates missing log data and does not establish a sensor fault. For state IDs consult the message definitions for your firmware version.

## ArduPilot DataFlash support

The reader takes each record layout from the FMT packets in the file and reads BAT or CURR, GPS, ATT, BARO, IMU, ACC, VIBE, CTUN, MODE and ERR. Only sensor instance 0 is shown. The instance field is the one FMTU marks with #, or else a field named Instance, Inst or I, or IMU in VIBE. Other instances add a note. Values are shown as logged after the fixed scaling of the c, C, e, E and L field types. FMTU multipliers are never applied. If FMTU states a unit or multiplier that contradicts a channel label, a note names the field. Logs from the millisecond generation use the system time T for GPS records. Integer Volt and Curr in CURR records are left out with a note because the log does not state their scale. A file that ends inside a record keeps the complete records and adds a note. Corrupt bytes in the middle of a file stop the import with an error. Separate record names such as IMU2, BAT2 or GPS2 and buffered IMU batches are not read.

## Scope and limits

- The interval is elapsed log time, including ground time. Statistics are sample-weighted over the inclusive window, with no interpolation. Peak time is the first maximum. Cursor values show nearby samples. A gap over five typical sample periods or 0.5 seconds, whichever is larger, breaks a trace.
- Up to 128 MiB ULog or 48 MiB CSV, 500,000 CSV rows, 128 columns and 6 million numeric readings. Search covers all retained events, displayed in batches of 100. Reports include up to 50,000. Large files may need a desktop browser.
- No DJI proprietary formats, appended ULogs, nested message schemas or multi-instance comparisons. Missing data stays missing. Validate findings against the original log before making operational decisions.

## Development

From the repository root run npm test on Node.js 22 or newer. To exercise just the parser use the following command.

    node tests/test.cjs

For integration checks, download [sample.ulg](https://github.com/PX4/pyulog/blob/main/test/sample.ulg) and [sample_px4_events.ulg](https://github.com/PX4/pyulog/blob/main/test/sample_px4_events.ulg) from PX4/pyulog and pass their paths in that order.

    node tests/test.cjs /path/to/sample.ulg /path/to/sample_px4_events.ulg

The first fixture checks 6,461 attitude samples, 678 height samples and four dropouts. The second checks 215 track points and 22 channels. The fixtures remain in their upstream repository.

When reporting a parsing issue, include the firmware version, relevant topic names and a minimal anonymized example. Keep private logs off public issues.


### Extended checks

Run `node tests/checks.cjs` from the project root for a simulated worker transfer, a 500,000-row CSV and 1,000 interval comparisons against a direct scan. Add the two optional .ulg paths to check worker parity for PX4 data as well. This harness uses Node's VM and structured cloning. Browser rendering and PDF layout require separate checks.

Built by [Andres Peña](https://github.com/andrefp-co).

### DataFlash recovery

When synchronization fails or the record type is unknown, the reader searches for a known complete record followed by a plausible header or exact end of file. It reports the skipped byte count and resume offset. A candidate FMT must have a consistent length. This cannot detect silent payload damage, authenticate a recovered record or repair the missing interval. Inspect the original before drawing conclusions across a gap.

## Measurement coverage and simulated recordings

Net watt-hours and amp-hours use one-to-one voltage and current pairs. The report lists elapsed time covered by the integration and unpaired samples of each channel. Long gaps are excluded. The peak is the largest absolute reading from the original current channel, including readings without a matching voltage. Check the coverage before comparing runs with different clocks or outages.

World samples at 5 Hz plus transitions and retains the initial and terminal states. At 90% capacity the recorder warns. It pauses at 100,000 samples, keeping the beginning of the flight. The event column carries the reason for a stop. State channels include stress, overspeed, load limit, failure, stopped and stall flags. Use **Save full CSV** to retain the original, including samples outside the plotted selection.

Large transfers to Log analysis are temporary. Blocks of up to 1 MiB are protected with Web Crypto AES-GCM and stored in IndexedDB. The decryption key is scoped to the sending browser session and profile. A fragment identifier alone does not grant access. The transfer expires after two hours. Expired blocks are pruned on the next transfer or read. Same-origin scripts can still access the active tab. Export before closing the tab. A storage failure leaves the recording open in World for direct CSV export.
