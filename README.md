# FlightTrace

Inspect a PX4 flight log without uploading it. Replay the ground track, compare signals at the same instant, and export just the interval you need.

**[Open FlightTrace](https://andrefp-co.github.io/flighttrace/index.html)** · [Download example CSV](example.csv) · [Report a problem](https://github.com/andrefp-co/flighttrace/issues)

[![FlightTrace demo showing three synchronized charts and the ground track](preview.jpg)](https://andrefp-co.github.io/flighttrace/index.html)

## Try it in a minute

1. In the Ridgeline demo, select **Power** above the charts. Click **15 s** beside **Voltage dip** to isolate the event.
2. Move the playback slider to the far left of the 15-second window and choose **Pin reference**. Click **Min battery** to see how much voltage and current changed at the lowest voltage in that interval.
3. Choose **Channels** to search and plot up to six signals. Click any minimum or maximum in the statistics table to jump directly to its sample. Tap the ground track to seek by position.
4. Drag across a chart to zoom or choose **Set interval** to enter exact seconds. **Export** offers CSV samples, JSON statistics with events and pinned comparisons, or a printable view for PDF. **Full log** clears zoom.
5. Drop a PX4 ULog or CSV anywhere on the page. **Guide** includes a sample file. Search events by name or elapsed time and step through matches with the arrows beside the search box.

**Check your result** — In the synthetic demo, the reference at 02:58.5 and the voltage minimum at 03:05.7 are 7.2 seconds apart. Voltage falls by 0.971 V while current rises by 9.873 A. These changes describe the simulated signals and do not establish a cause.

With the page focused, Space toggles playback, arrow keys step by 1% of the visible interval, P toggles the reference and F restores the full recording.

## Privacy and offline use

No analytics, log uploads, map tiles, API keys or third-party scripts. GitHub Pages serves the application files. The browser reads your recording in memory. Exports can contain sensitive coordinates or event text, so inspect them before sharing.

For offline use, download the repository ZIP, extract it and open index.html. Local file mode parses on the main thread. For background parsing run the following from the extracted folder and visit http://127.0.0.1:8000.

    python3 -m http.server 8000 --bind 127.0.0.1

## CSV format

Provide a header and at least two distinct times in ascending order. Comma, tab and semicolon delimiters are supported. Use decimal points. Quoted single-line fields are accepted. Blank or nonnumeric values are omitted.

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

The reader uses [ULog format records](https://docs.px4.io/main/en/dev_log/ulog_file_format) to resolve fields by name, including arrays. It reads instance 0 of selected position, attitude, angular velocity, battery, GPS, vehicle status, land detection, airspeed and combined sensor topics. Euler angles use scalar-first quaternions. Local height is negative NED z relative to the local origin. Ground speed is the magnitude of the horizontal velocity vector. The north-up plot prefers valid local positions and falls back to global position. A white point marks the start. Estimator resets may shift the track.

Events include raw state changes and logger dropouts. Dropout times are approximate, anchored to the previous decoded timestamp. A dropout indicates missing log data and does not establish a sensor fault. For state IDs consult the message definitions for your firmware version.

## Scope and limits

- The interval is elapsed log time, including ground time. Statistics are sample-weighted over the inclusive window, with no interpolation. Peak time is the first maximum. Cursor values show nearby samples. A gap over five typical sample periods or 0.5 seconds, whichever is larger, breaks a trace.
- Up to 128 MiB ULog or 24 MiB CSV, 500,000 CSV rows, 128 columns and 6 million numeric readings. Search covers all retained events, displayed in batches of 100. Reports include up to 50,000. Large files may need a desktop browser.
- No native ArduPilot BIN, DJI proprietary formats, appended ULogs, nested message schemas or multi-instance comparisons. Missing data stays missing. Validate findings against the original log before making operational decisions.

## Development

No dependency installation or build step. Run the self-contained parser tests with Node.js 20 or later.

    node test.cjs

For integration checks, download [sample.ulg](https://github.com/PX4/pyulog/blob/main/test/sample.ulg) and [sample_px4_events.ulg](https://github.com/PX4/pyulog/blob/main/test/sample_px4_events.ulg) from PX4/pyulog and pass their paths in that order.

    node test.cjs /path/to/sample.ulg /path/to/sample_px4_events.ulg

The first fixture checks 6,461 attitude samples, 678 height samples and four dropouts. The second checks 215 track points and 22 channels. The fixtures remain in their upstream repository.

When reporting a parsing issue, include the firmware version, relevant topic names and a minimal anonymized example. Keep private logs off public issues.

Built by [Andres Peña](https://github.com/andrefp-co).
