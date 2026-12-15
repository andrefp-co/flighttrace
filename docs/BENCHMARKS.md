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

### What the 6 / 36 and 1 / 10 figures do and do not measure

An independent re-run reproduced both counts. Reading the code and the traces showed these limits. None of them is a label leak: the rule never reads the onset, the clip name or the clip end.

- The rule is retrospective. Each score compares a bin with the 24 bins before it, but the three picks are the strongest scores over the whole clip, so a pick is not an alarm that could have been raised at that moment.
- The rule is blind most of the time on this data. Its bin width equals the median sample interval (about 0.4 s), sampling jitter leaves empty bins, and an empty bin clears the 24-bin history. Only 1,749 of 11,041 bins (16%) are scored. Two of the ten controls have no scored bin at all, and only 12 of 36 event clips have a scored bin within two seconds of the onset. The low control count partly reflects not looking.
- Picks far from the onset on event clips are not counted as false alarms. 19 of 36 event clips have at least one pick more than two seconds before the onset.
- Controls average 55 s and event clips 115 s, so a per-clip control rate understates false picks per unit time.
- The onset label is the first failure-status message. In all 23 engine clips the throttle reading steps to exactly 0 within 0.41 s of the label, and in 11 of them the step comes up to 0.37 s before it. A method that reads throttle sees the commanded cut itself.
- Airspeed reads 0 for every sample in 33 of 46 clips (all clips from 2018-09-11 onward), so most clips have three live channels.
- Parent identifiers are not reliably separate flights. Four 2018-10-18 identifiers start within 38 s of each other while each clip lasts over 100 s.

### Causal and retrospective methods under one frozen protocol

Run `node tools/onset-eval.cjs --holdout`. The protocol is the header of that file. It was committed before the causal detector existed, and the holdout part was evaluated once, after the detector and its settings were committed. Only the versioned traces were used. The raw ALFA archive was not re-read.

Split by recording day, earliest days first: development is 2018-07-18, 2018-07-30 and 2018-09-11 (29 clips, 24 events, 5 controls, 19 parent identifiers), holdout is 2018-10-05 and 2018-10-18 (17 clips, 12 events, 5 controls, 11 parent identifiers). Holdout has 9 engine and 3 aileron clips and no rudder or elevator clip.

Methods. Only the last one is causal.

- **Shipped rule** (retrospective): the rule above, with three picks as shipped and with its first pick only.
- **End-of-clip clock** (non-causal, no telemetry): picks are the clip end minus offsets learned from other clips' labels, as in the working paper's baseline. It needs the clip end, which is unknown during a flight.
- **Start clock control** (no telemetry): one pick at the modal onset-from-start offset of other clips. It shows what clip layout alone gives a method that counts elapsed time.
- **Causal online detector** (onset.js): a two-sided CUSUM on throttle rate, standardised against the trailing 40 s. At each sample it has seen only earlier samples. It raises at most one alarm per clip, after a 10 s warm-up. Settings were chosen on development from a predeclared 60-point grid by a predeclared objective. Energy-rate and climb streams were in the grid and were not selected. There was one design and no revision.

Columns. R2: a pick within plus or minus 2 s of the label. D5: a pick from 0 to +5 s after the label. Early false: an event clip with a pick more than 2 s before the label. False per hour: false picks per nominal hour (controls, and event clips up to 2 s before the label), censored at the alarm for one-alarm methods. For multi-pick retrospective methods this is not an online alarm rate. Latency: earliest pick at or after 2 s before the label, minus the label, in seconds. Intervals are 95 percent percentile intervals from 2,000 resamples of parent identifiers within a part. They do not include day-to-day variation, because a part has only two or three days. With 24 and 12 event clips and 5 controls per part, every interval is wide and no rate here is precise.

#### Development: 29 clips, 19 flights (bootstrap units)

| Method | Kind | Coverage | Armed at onset | R2 hits | R2 95% | D5 hits | D5 95% | Controls flagged | Early false, event clips | False per hour | False per hour 95% | Latency median (IQR), n |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Shipped rule, 3 picks | retrospective | 28 / 29 (97%) | 9 / 24 (38%) | 3 / 24 (13%) | 0 to 28 | 3 / 24 (13%) | 0 to 28 | 0 / 5 (0%) | 14 / 24 (58%) | 37 (25 in 0.68 h) | 23 to 53 | 6.9 (0.1 to 15.3), 6 |
| Shipped rule, 1 pick | retrospective | 28 / 29 (97%) | 9 / 24 (38%) | 3 / 24 (13%) | 0 to 28 | 2 / 24 (8%) | 0 to 22 | 0 / 5 (0%) | 11 / 24 (46%) | 16 (11 in 0.68 h) | 11 to 22 | 7.1 (0.1 to 15.4), 6 |
| End-of-clip clock, 3 picks | non-causal | 29 / 29 (100%) | 24 / 24 (100%) | 15 / 24 (63%) | 40 to 83 | 20 / 24 (83%) | 65 to 100 | 5 / 5 (100%) | 14 / 24 (58%) | 47 (32 in 0.68 h) | 28 to 70 | 1.6 (0.2 to 3.0), 24 |
| End-of-clip clock, 1 pick | non-causal | 29 / 29 (100%) | 24 / 24 (100%) | 10 / 24 (42%) | 21 to 63 | 11 / 24 (46%) | 23 to 68 | 5 / 5 (100%) | 3 / 24 (13%) | 12 (8 in 0.68 h) | 6 to 19 | 2.9 (1.0 to 8.0), 21 |
| Start clock control, 1 pick | no telemetry | 29 / 29 (100%) | 24 / 24 (100%) | 6 / 24 (25%) | 11 to 38 | 4 / 24 (17%) | 0 to 36 | 2 / 5 (40%) | 14 / 24 (58%) | 27 (16 in 0.59 h) | 16 to 39 | 0.1 (-1.2 to 2.8), 10 |
| Causal online detector | causal | 29 / 29 (100%) | 18 / 24 (75%) | 9 / 24 (38%) | 17 to 62 | 7 / 24 (29%) | 13 to 52 | 1 / 5 (20%) | 6 / 24 (25%) | 12 (7 in 0.58 h) | 3 to 25 | 0.1 (-0.0 to 0.2), 10 |

Paired difference against the shipped rule with 3 picks, percentage points:

| Method | R2 difference 95% | D5 difference 95% |
|---|---:|---:|
| Shipped rule, 1 pick | 0 to 0 | -13 to 0 |
| End-of-clip clock, 3 picks | 25 to 74 | 50 to 89 |
| End-of-clip clock, 1 pick | 5 to 53 | 9 to 56 |
| Start clock control, 1 pick | -10 to 31 | -21 to 29 |
| Causal online detector | 0 to 52 | -5 to 41 |

Per fault family, R2 hits / D5 hits / clips with an early false pick / n:

| Method | aileron | elevator | engine | rudder | rudder+aileron |
|---|---:|---:|---:|---:|---:|
| Shipped rule, 3 picks | 0 / 0 / 2 / 4 | 0 / 0 / 2 / 2 | 3 / 3 / 8 / 14 | 0 / 0 / 1 / 3 | 0 / 0 / 1 / 1 |
| Shipped rule, 1 pick | 0 / 0 / 2 / 4 | 0 / 0 / 2 / 2 | 3 / 2 / 5 / 14 | 0 / 0 / 1 / 3 | 0 / 0 / 1 / 1 |
| End-of-clip clock, 3 picks | 0 / 1 / 0 / 4 | 1 / 2 / 2 / 2 | 12 / 14 / 9 / 14 | 2 / 3 / 3 / 3 | 0 / 0 / 0 / 1 |
| End-of-clip clock, 1 pick | 0 / 0 / 0 / 4 | 1 / 0 / 1 / 2 | 8 / 9 / 1 / 14 | 1 / 2 / 1 / 3 | 0 / 0 / 0 / 1 |
| Start clock control, 1 pick | 1 / 2 / 1 / 4 | 0 / 0 / 2 / 2 | 4 / 2 / 8 / 14 | 0 / 0 / 3 / 3 | 1 / 0 / 0 / 1 |
| Causal online detector | 0 / 0 / 1 / 4 | 0 / 1 / 1 / 2 | 9 / 6 / 4 / 14 | 0 / 0 / 0 / 3 | 0 / 0 / 0 / 1 |

#### Holdout (evaluated once): 17 clips, 11 flights (bootstrap units)

| Method | Kind | Coverage | Armed at onset | R2 hits | R2 95% | D5 hits | D5 95% | Controls flagged | Early false, event clips | False per hour | False per hour 95% | Latency median (IQR), n |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Shipped rule, 3 picks | retrospective | 16 / 17 (94%) | 5 / 12 (42%) | 3 / 12 (25%) | 7 to 50 | 4 / 12 (33%) | 8 to 60 | 1 / 5 (20%) | 5 / 12 (42%) | 33 (13 in 0.39 h) | 13 to 58 | 0.3 (0.1 to 4.1), 5 |
| Shipped rule, 1 pick | retrospective | 16 / 17 (94%) | 5 / 12 (42%) | 3 / 12 (25%) | 7 to 50 | 3 / 12 (25%) | 0 to 50 | 1 / 5 (20%) | 5 / 12 (42%) | 15 (6 in 0.39 h) | 7 to 25 | 0.3 (0.1 to 4.5), 5 |
| End-of-clip clock, 3 picks | non-causal | 17 / 17 (100%) | 12 / 12 (100%) | 7 / 12 (58%) | 25 to 90 | 7 / 12 (58%) | 31 to 89 | 5 / 5 (100%) | 9 / 12 (75%) | 71 (28 in 0.39 h) | 47 to 102 | 1.5 (-0.4 to 3.1), 12 |
| End-of-clip clock, 1 pick | non-causal | 17 / 17 (100%) | 12 / 12 (100%) | 4 / 12 (33%) | 8 to 62 | 2 / 12 (17%) | 0 to 42 | 5 / 5 (100%) | 4 / 12 (33%) | 23 (9 in 0.39 h) | 12 to 34 | 2.3 (-0.2 to 6.2), 8 |
| Start clock control, 1 pick | no telemetry | 17 / 17 (100%) | 12 / 12 (100%) | 1 / 12 (8%) | 0 to 29 | 2 / 12 (17%) | 0 to 44 | 3 / 5 (60%) | 6 / 12 (50%) | 29 (9 in 0.31 h) | 17 to 42 | 11.7 (5.6 to 15.8), 6 |
| Causal online detector | causal | 17 / 17 (100%) | 10 / 12 (83%) | 9 / 12 (75%) | 44 to 100 | 3 / 12 (25%) | 0 to 57 | 1 / 5 (20%) | 2 / 12 (17%) | 8 (3 in 0.36 h) | 0 to 17 | -0.1 (-0.2 to 0.1), 10 |

Paired difference against the shipped rule with 3 picks, percentage points:

| Method | R2 difference 95% | D5 difference 95% |
|---|---:|---:|
| Shipped rule, 1 pick | 0 to 0 | -27 to 0 |
| End-of-clip clock, 3 picks | 0 to 69 | -8 to 60 |
| End-of-clip clock, 1 pick | -20 to 38 | -46 to 17 |
| Start clock control, 1 pick | -46 to 17 | -46 to 17 |
| Causal online detector | 10 to 85 | -50 to 27 |

Per fault family, R2 hits / D5 hits / clips with an early false pick / n:

| Method | aileron | engine |
|---|---:|---:|
| Shipped rule, 3 picks | 0 / 0 / 1 / 3 | 3 / 4 / 4 / 9 |
| Shipped rule, 1 pick | 0 / 0 / 1 / 3 | 3 / 3 / 4 / 9 |
| End-of-clip clock, 3 picks | 1 / 2 / 1 / 3 | 6 / 5 / 8 / 9 |
| End-of-clip clock, 1 pick | 0 / 0 / 1 / 3 | 4 / 2 / 3 / 9 |
| Start clock control, 1 pick | 0 / 0 / 2 / 3 | 1 / 2 / 4 / 9 |
| Causal online detector | 1 / 1 / 1 / 3 | 8 / 2 / 1 / 9 |

### Reading the result

- The causal detector is not clearly better than the shipped rule. The predeclared test was the paired D5 interval excluding zero on both parts. It includes zero on development (-5 to 41 points) and on holdout (-50 to 27 points), and on holdout the D5 count is lower (3 / 12 against 4 / 12). Product behaviour is unchanged. The detector stays a research tool and is not offered in the app or API.
- Within plus or minus 2 s the causal detector located more labels (9 / 24 and 9 / 12 against 3 / 24 and 3 / 12, paired intervals 0 to 52 and 10 to 85 points). Most of its alarms land within 0.4 s of the label, and those that land just before it count for R2 and not for D5. Post hoc, not part of the protocol: widening D5 to start 0.5 s before the label gives 10 / 24 and 9 / 12 for the causal detector and 3 / 24 and 4 / 12 for the shipped rule. Treat this as a description of label timing, not as a result.
- Almost all causal hits are engine clips, where the throttle reading itself drops to 0. That is the experimental intervention showing in a command channel. It is not evidence of detecting an engine failure from aircraft response. On the 13 control-surface clips across both parts (10 development, 3 holdout) the causal detector had 1 R2 hit and 2 D5 hits, and the shipped rule had none of either.
- The causal detector flagged 1 of 5 controls in each part and raised an early false alarm on 6 / 24 and 2 / 12 event clips. An early alarm also ends its chance to detect, because it raises one alarm per clip.
- The end-of-clip clock with three picks beat every telemetry method on development (D5 20 / 24) while reading no telemetry. It is non-causal, and it shows how much the clip layout reveals. On holdout it fell to 7 / 12.
- These are counts on one small public dataset with curated clips, 2.5 Hz traces and labels that include logging latency. They say nothing about field accuracy, safety or airworthiness.

`npm test` runs tests/onset.test.cjs: causality under truncation and under appended future samples, a time-and-signal-arrays-only signature, determinism, and the development numbers above as fixed values.

## Linear circuit cross-check

With ngspice on PATH, run `node tools/spice.cjs`. The local tool generates a linear deck from Circuit.parse, uses zero initial conditions and interpolates the ngspice trace to the sampled model times. The following values are absolute voltage differences at node out. They were recorded with ngspice 44.2 and reproduced to every printed digit with ngspice 42 (Ubuntu 24.04 package 42+ds-3build1). The browser uses backward Euler and the simulator uses its own adaptive time grid.

| Preset | Matched points | RMS error, mV | Max error, mV |
|---|---:|---:|---:|
| Divider | 100 | 0 | 0 |
| RC | 1,200 | 2.549 | 4.592 |
| RLC | 3,000 | 24.590 | 62.923 |
| Low-pass | 1,000 | 9.736 | 13.927 |

The cross-check caught a one-step sine phase error. Evaluating at the step endpoint reduced low-pass RMS error from 32.243 to 9.736 mV. The 32.243 mV figure predates this record and was not re-measured.

Doubling the step count, measured with ngspice 42, halves the error. This is the first order convergence expected of backward Euler. The closed-form RC, RLC and low-pass responses give the same picture without a simulator, and `node tests/circuit.test.cjs` asserts an observed order between 0.95 and 1.05 for each.

| Preset | Steps | RMS error, mV | Max error, mV | Max error against closed form, mV | Observed order |
|---|---:|---:|---:|---:|---:|
| RC | 1,200 | 2.549 | 4.592 | 4.589 | |
| RC | 2,400 | 1.275 | 2.298 | 2.297 | 1.00 |
| RLC | 3,000 | 24.590 | 62.923 | 62.930 | |
| RLC | 6,000 | 12.534 | 31.829 | 31.831 | 0.98 |
| Low-pass | 1,000 | 9.736 | 13.927 | 14.072 | |
| Low-pass | 2,000 | 4.911 | 7.024 | 7.060 | 1.00 |

Source energy minus resistive and friction loss minus final stored energy is positive and also halves with the step: 0.125 percent of source energy for RC, 2.53 percent for RLC, 2.40 percent for low-pass and 1.83 percent for the motorized slide at the preset steps, against 0.063, 1.30, 1.22 and 0.98 percent at doubled steps. The remainder is the known backward Euler loss of half the storage coefficient times each squared state increment. With that term included the balance closes to within 1e-9 of source energy in the test.

The sampled peak current of the motorized slide converges slowly. For a 1.56 kg load it is 5.338 A at 1,500 steps, 5.424 A at 3,000, 5.470 A at 6,000 and 5.489 A at 10,000. An independent fourth order Runge-Kutta integration of the same equations at 1 microsecond gives 5.519 A, above the illustrative 5.5 A limit that every backward Euler run stays under. Design review therefore also forms the first order estimate 2 x refined - nominal (5.510 A here) and reports Step sensitive unless that estimate agrees with both sampled runs. Travel at 100 ms moves by less than 0.2 mm across the same resolutions.

Repeat at finer steps and check convergence before relying on close margins. No physical hardware test or motor comparison against another simulator was performed.

## Nonlinear diode cross-check

The same tool also runs three diode cases. The diode is the Shockley equation I = IS (exp(V / (N Vt)) - 1) plus a 1e-12 S conductance across the junction, with Vt = kT/q at 300.15 K. Each backward Euler step and the DC operating point are solved by Newton-Raphson with SPICE style junction voltage limiting. A pass is accepted when every diode current agrees with its tangent to 1e-9 relative plus 1e-15 A. After 100 passes the solver throws. All values below were measured with ngspice 42 (Ubuntu 24.04 package 42+ds-3build1), the default ngspice diode model with only IS and N set, and options reltol=1e-6, abstol=1e-14 and vntol=1e-9. They are simulator to simulator differences. No diode was measured.

DC operating points of `V1 in 0 <source>`, `R1 in a 1k`, `D1 a 0 IS=1e-14 N=1`:

| Source, V | Diode voltage, V | Diode current, A | Voltage difference, V | Current difference, relative |
|---:|---:|---:|---:|---:|
| -5 | -4.99999999 | -5.0100e-12 | 8.9e-16 | 3.7e-10 |
| -1 | -1.00000000 | -1.0100e-12 | 1.1e-16 | 2.3e-7 |
| 0 | 0 | 0 | 7.3e-29 | not defined at zero current |
| 0.3 | 0.29999891 | 1.0898e-9 | 4.3e-12 | 3.9e-6 |
| 0.5 | 0.49772379 | 2.2762e-6 | 1.4e-8 | 6.0e-6 |
| 0.7 | 0.59646137 | 1.0354e-4 | 1.6e-7 | 1.6e-6 |
| 1 | 0.62944091 | 3.7056e-4 | 2.0e-7 | 5.4e-7 |
| 2 | 0.66263704 | 1.3374e-3 | 2.2e-7 | 1.6e-7 |
| 5 | 0.69288783 | 4.3071e-3 | 2.3e-7 | 5.4e-8 |
| 12 | 0.71779470 | 1.1282e-2 | 2.4e-7 | 2.2e-8 |

The largest differences are 0.24 microvolts and 6.0 parts per million of current. They are consistent with a thermal voltage that differs in the seventh digit, because this solver uses the exact SI values of k and q. At -1 V the remaining 2.3e-7 comes from the reverse region formula inside the ngspice model.

Transient voltage at node out, interpolated as in the linear table. The half-wave rectifier is `V1 in 0 SIN 5 100`, `D1 in out IS=1e-14 N=1`, `R1 out 0 1k`, `C1 out 0 10u` over 0.05 s. The bridge is `V1 p n SIN 10 50`, four default diodes, `R1 out 0 1k`, `C1 out 0 1000u` over 0.06 s.

| Case | Steps | Matched points | RMS error, mV | Max error, mV |
|---|---:|---:|---:|---:|
| Half-wave rectifier | 1,000 | 1,000 | 2.435 | 18.844 |
| Half-wave rectifier | 2,000 | 2,000 | 1.184 | 10.347 |
| Half-wave rectifier | 4,000 | 4,000 | 0.589 | 5.928 |
| Bridge rectifier | 1,200 | 1,200 | 3.086 | 21.464 |
| Bridge rectifier | 2,400 | 2,400 | 1.535 | 11.631 |
| Bridge rectifier | 4,800 | 4,800 | 0.767 | 6.587 |

RMS error halves with the step, as in the linear cases. The maximum sits at diode turn-on and shrinks by a factor of about 1.8 per doubling.

Measured limits of this diode support:

- A source step applied straight through a diode into a discharged capacitor (`V1 in 0 12`, `D1 in out`, `R1 out 0 1k`, `C1 out 0 10u`) is wrong by 134 mV at the first sample with 1,000 steps and by 144 mV with 2,000. That first-sample error does not shrink with the step. RMS error over the run falls from 4.33 to 3.36 mV. Add series resistance or ignore the first samples.
- A node that connects to the rest of the circuit only through blocked junctions is held by the 1e-12 S conductance alone. Its voltage is weakly determined and can carry rounding noise.
- In 34,264 random diode netlists (seeded generator, up to five nodes and eight branches), 24,063 solved and all of those satisfied Kirchhoff's current law at the last sample to 1e-6 relative plus 1e-10 A. 10,178 were rejected with another error, in a smaller sample always the singular or divergent message. 23 stopped with the convergence error, 18 of them with a dangling branch. None of the random cases was compared with ngspice.
- These legacy cases use zero series resistance and omit junction capacitance, breakdown or temperature dependence. SPICE source and gmin stepping are not implemented, so a circuit that needs them fails with the convergence error.

`node --test tests/nonlinear.test.cjs` checks the DC table and eight rectifier samples against these recorded ngspice 42 values without needing ngspice, and asserts that every linear preset still produces bit-identical rows.

## Electrical CAD export

`ecad.js` turns a Bench netlist into a parts plan, a bill of materials and a KiCad netlist. What was checked, and with what:

| Check | Tool | Result |
| --- | --- | --- |
| Netlist structure, references, values, footprints, pin to net mapping | kinparse 1.2.4, an independent KiCad netlist parser | A half wave rectifier (source, 1N4148, 100 uF, two resistors) parsed to 5 parts and 3 nets, every pin on the expected net, diode cathode on pin 1 |
| Stress figures | Closed form | 12 V across a 1 k and 2 k divider gives 8 V, 4 mA and 32 mW on R2 to better than 1e-6 |
| SPICE deck from the same menu | ngspice 42 | The rectifier deck ran without error |
| Tolerance corners | Closed form | A 12 V divider of 1 k and 2 k at 1 percent spans 7.9465 to 8.0532 V, equal to 12 × 1980 / 2990 and 12 × 2020 / 3010 within 1e-9 |

`node --test tests/ecad.test.cjs` repeats the structure check with its own s-expression reader and covers package selection, derating flags, polarity, preferred values and the CSV.

Limits, stated plainly:

- KiCad itself was not run. The netlist was read by a third party parser, not imported into Pcbnew, and no board was laid out. Footprint names follow the KiCad standard libraries but were not resolved against an installed library.
- The library is small and generic: four chip resistor sizes, three X7R sizes, three aluminium electrolytic sizes and three diode types. Ratings are the usual ones for the package or type. They are not taken from a specific manufacturer part, and no part was measured.
- Diode IS and N are commonly published SPICE values for the type. Library inserts now include nominal RS. Older lines without RS retain zero series resistance. Capacitance and breakdown remain unmodeled.
- The rating check sees only the run that was solved. It uses average dissipation and peak voltage, not temperature, pulse ratings, ripple current, DC bias loss in ceramics or tolerances.
- Sources and the motor become two pin headers because they are off board. Inductors get no footprint: the tool reports the peak current and leaves the choice to the designer.

## Known signals

`npm test` includes a synthetic 200 Hz signal, 50 mΩ source impedance and a 37 Hz sinusoid. The selected bin is 37.109375 Hz at 0.390625 Hz spacing. Bin spacing is derived from the measured mean sample interval of the analysed windows. An 11 A pulse starting at 10 s crosses the illustrative 8 A and 15.5 V limits for 50 readings each. This checks code behavior under known conditions. The fixtures above lack adequate load steps to validate resistance on a physical battery.

## Flight model

`node --test tests/flightmodel.test.cjs` checks the point-mass model against results derived independently of its code. These verify the equations and the integrator. They say nothing about any real aircraft.

| Check | Reference | Measured | Difference |
|---|---|---:|---:|
| Phugoid period at 56 m/s | Lanchester estimate, π√2 V/g = 25.371 s | 25.291 s | 0.3% |
| Mechanical energy change over a 60 s banked climb | Work of thrust minus drag, trapezoid rule | 577,667 J against 577,496 J | 0.03% |
| 30 s climbing turn, 971 m of travel | Fourth-order reference at one twentieth of the step | Position 0.25 mm, height 0.33 mm, speed 0.00006 m/s | |
| Accessory bus current at two bank angles | Closed-form lower root of R I² − V I + P = 0 | Equal within 1e-9 A | |

No defect was found in the integrator. The original model held shaft power constant with altitude, which overstated a normally aspirated engine at the 3,130 m start height. Full-throttle power now follows the Gagg and Farrar relation, (σ − 0.117) / 0.883:

| Default aircraft, full throttle | Constant power | With altitude lapse |
|---|---:|---:|
| Propulsive power available at 3,130 m | 108.0 kW | 75.3 kW |
| Trim throttle at 56 m/s, 3,130 m | 0.442 | 0.635 |
| Best rate of climb at sea level | 9.51 m/s | 9.51 m/s |
| Best rate of climb at 3,130 m | not recorded | 5.52 m/s |
| Height where level flight is no longer possible | none below 11 km | between 8 and 10.5 km |

The relation is an empirical fit for piston engines, not a model of this or any specific engine. Propeller efficiency is still a constant 0.8, which is optimistic at low speed and at height.

## Rendering

Terrain is drawn on the graphics card with WebGL 2 when a hardware renderer is present, and by the original software renderer otherwise. The two were compared by screenshot on the same view and agree by eye. No pixel-difference figure was computed. The graphics card path was exercised only on software-emulated WebGL, where it is slower than the software renderer, so the app refuses emulated renderers by name and by timing the first frames. Its speed on real graphics hardware was not measured.

| Measurement, headless Chromium without a graphics card, 1132 by 378 view | Before | After |
|---|---:|---:|
| Replay frame time, software renderer | about 93 ms | 36 to 52 ms |
| Aircraft model draw | 11.1 ms | 9.2 ms |

## Browser checks

With Chromium and Playwright available, `npm run test:browser` runs 33 checks at 1440 by 900 and 390 by 844 over every route, the dialogs, schematic labels, CAD linked mass, design review preview and undo, project round trip, invalid imports, storage failures, two tabs and snapshots. It is separate from `npm test` because continuous integration has no browser. Chromium only. No real printer, touch device or STEP import was tested.

## World checks

Run `node tests/world.test.cjs`. It checks the World and atmosphere code against its own expected values. No flight data was involved.

The Bench rectifier preset (`D1 anode out 1p`) runs on the diode solver described above. On ngspice 42 it differs by 3.29 µV RMS and 31.0 µV peak over 2,000 samples. This is one ideal diode circuit compared with another simulator. Hardware accuracy remains unmeasured.
