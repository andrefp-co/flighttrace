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

Run `node inspect.test.cjs`. The seeded test generates 40 synthetic 20 Hz traces with slow drift, bounded noise and three large downward steps per trace. A low episode matches a labeled interval once if they overlap. Unmatched predictions and missed intervals are counted separately. This simple event-level check follows the range-based motivation of [Tatbul et al.](https://arxiv.org/abs/1803.03639) and does not implement their full scoring framework.

The initial run matched all 120 injected intervals with zero extra predictions on that generator. This is an easy controlled test with large signals relative to noise. It does not establish accuracy on aircraft. Additional checks cover constant signals, isolated spikes, a reference shift, a recording gap, split serial messages, malformed rows, reordered JSON fields and the row limit. Run the parser and worker tests described in the README separately. The serial decoder is tested with generated input. Physical board compatibility remains unverified.
