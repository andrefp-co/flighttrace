# FlightTrace verification record

These tests measure different things. Binary agreement, onset localization and circuit simulation have separate denominators. The public examples contain no customer recordings.

## Decoding

The reference script computes roll independently from quaternions, signed height from valid local z, and acceleration magnitude from the primary combined sensor. It also compares one field each from ATT, IMU, BARO, GPS, BAT and VIBE in the DataFlash fixture. The check requires the same sample count and order per selected channel, maximum absolute difference below 0.000001 in each channel's native display units, and elapsed time since each channel's first reading within 0.000000001 s of the reference library's integer microsecond timestamps.

| Fixture | Origin | Selected readings | Largest absolute difference | Largest time difference, s |
|---|---|---:|---:|---:|
| [sample.ulg](https://raw.githubusercontent.com/PX4/pyulog/master/test/sample.ulg) | AUAV_X21 hardware log | 24,209 | 8.89e-15 | 1.42e-14 |
| [sample_px4_events.ulg](https://raw.githubusercontent.com/PX4/pyulog/master/test/sample_px4_events.ulg) | PX4 SITL simulation | 8,713 | 1.78e-15 | 3.55e-15 |
| [test.BIN](https://raw.githubusercontent.com/ArduPilot/pymavlink/master/tests/test.BIN) | 64 KiB partial fixture, under one second | 113 | 1.14e-13 | 1.34e-14 |

The 33,035 readings cover these fields only. The comparison excludes events, other sensor instances and undocumented dialects. Hardware identification alone does not establish airborne operation. Before the timestamp check existed, the SITL fixture, which stamps records in epoch microseconds, showed a largest time difference of 2.10e-7 s because times were converted to float seconds before subtraction. The decoder now subtracts in integer microseconds.

test.BIN predates sensor instance fields and FMTU records, so it cannot exercise them. `tests/decode.test.cjs` builds small synthetic DataFlash and ULog files in memory for those cases: two batteries, three vibration instances and two GPS receivers with FMTU records, a millisecond generation log, files cut at every byte offset, a clock reset, duplicate timestamps and epoch timestamps. The expected values come from the record layouts. During review the same synthetic bytes were read with pymavlink 2.4.50 and pyulog 1.4.0, which returned the same instance split, the same readings before a cut and the same GPS system times. Synthetic files show that the layout rules are applied consistently. They are not flight data.

A file that ends inside a record keeps the complete records and adds a note. Unknown layouts for selected records fail closed. FMTU instance fields are read. FMTU multipliers are not applied, and a unit or multiplier that contradicts a channel label adds a note. Corrupt bytes in the middle of a DataFlash file stop the import. Buffered IMU batches and separately named second sensors such as IMU2 are outside this decoder. No multi-instance DataFlash flight log was available from the two upstream test suites, so that path has synthetic coverage only.

Download the three linked files into a directory called fixtures outside the checkout and verify these SHA-256 values before comparing. Upstream default branches can change.

```text
81952e6059bc095717e7911c010e07f85749d6b04d332a5ffc51575a3fd0a558  sample.ulg
4b43a23a7b7f649004facba5c7835d800bbc8cc13e71cbc96678d971451e3d7e  sample_px4_events.ulg
a51f040b2ad7f55185c1da5705f226f51469b86562c4ff76d05c99e0e52c2bf4  test.BIN
```

From the checkout, using Python in an isolated environment and Node 22 or newer, run

```sh
python -m pip install pyulog==1.4.0 pymavlink==2.4.50
python tools/reference.py ../fixtures | node tools/benchmark.cjs ../fixtures
node tests/checks.cjs ../fixtures/sample.ulg ../fixtures/sample_px4_events.ulg ../fixtures/test.BIN
```

## Statistical screening on ALFA

Run `node tools/benchmark.cjs` without external files. The versioned, preprocessed ALFA traces in data/alfa-results.js contain airspeed, groundspeed, throttle and climb. The diagnostic rule ranks changes without training or consulting the labels. It uses up to three distinct bin start times from its strongest candidates. A hit requires one pick within two seconds of the recorded onset. Any pick on a control counts as a flagged control.

| Outcome | Clips |
|---|---:|
| Onset located | 6 / 36 |
| Onset missed | 30 / 36 |
| Control with a flag | 1 / 10 |
| Control without a flag | 9 / 10 |

This is weak localization performance. Use the queue to inspect changes manually. It cannot rule out a fault. The separate [research ranker and endpoint baseline](PAPER.md) have different features and evaluation constraints. This screen has no calibrated probability, field accuracy or independence guarantee across clips.

## Linear circuit cross-check

With ngspice on PATH, run `node tools/spice.cjs`. The local tool generates a linear deck from Circuit.parse, uses zero initial conditions and interpolates the ngspice trace to the sampled model times. The following values are absolute voltage differences at node out with ngspice 44.2. The browser uses backward Euler and the simulator uses its own adaptive time grid.

| Preset | Matched points | RMS error, mV | Max error, mV |
|---|---:|---:|---:|
| Divider | 100 | 0 | 0 |
| RC | 1,200 | 2.549 | 4.592 |
| RLC | 3,000 | 24.590 | 62.923 |
| Low-pass | 1,000 | 9.736 | 13.927 |

The cross-check caught a one-step sine phase error. Evaluating at the step endpoint reduced low-pass RMS error from 32.243 to 9.736 mV. Repeat at finer steps and check convergence before relying on close margins. No physical hardware test, nonlinear device model or motor comparison was performed.

## Known signals

`npm test` includes a synthetic 200 Hz signal, 50 mΩ source impedance and a 37 Hz sinusoid. The selected bin is 37.109375 Hz at 0.390625 Hz spacing. Bin spacing is derived from the measured mean sample interval of the analysed windows. An 11 A pulse starting at 10 s crosses the illustrative 8 A and 15.5 V limits for 50 readings each. This checks code behavior under known conditions. The fixtures above lack adequate load steps to validate resistance on a physical battery.
