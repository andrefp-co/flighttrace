# FlightTrace verification record

These tests measure different things. Binary agreement, onset localization and circuit simulation have separate denominators. The public examples contain no customer recordings.

## Decoding

The reference script computes roll independently from quaternions, signed height from valid local z, and acceleration magnitude from the primary combined sensor. It also compares one field each from ATT, IMU, BARO, GPS, BAT and VIBE in the DataFlash fixture. The check requires the same sample count and order per selected channel and maximum absolute difference below 0.000001 in each channel's native display units.

| Fixture | Origin | Selected readings | Largest absolute difference |
|---|---|---:|---:|
| [sample.ulg](https://raw.githubusercontent.com/PX4/pyulog/master/test/sample.ulg) | AUAV_X21 hardware log | 24,209 | 8.89e-15 |
| [sample_px4_events.ulg](https://raw.githubusercontent.com/PX4/pyulog/master/test/sample_px4_events.ulg) | PX4 SITL simulation | 8,713 | 1.78e-15 |
| [test.BIN](https://raw.githubusercontent.com/ArduPilot/pymavlink/master/tests/test.BIN) | 64 KiB partial fixture, under one second | 113 | 1.14e-13 |

The 33,035 readings cover these fields only. The comparison excludes timestamps, events, other sensor instances and undocumented dialects. Hardware identification alone does not establish airborne operation. A partial last DataFlash record triggers a note. Unknown layouts for selected records fail closed. Fields such as FMTU unit overrides and buffered IMU batches are outside this decoder.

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
- The model has no series resistance, junction capacitance, breakdown or temperature dependence. SPICE source and gmin stepping are not implemented, so a circuit that needs them fails with the convergence error.

`node --test tests/nonlinear.test.cjs` checks the DC table and eight rectifier samples against these recorded ngspice 42 values without needing ngspice, and asserts that every linear preset still produces bit-identical rows.

## Known signals

`npm test` includes a synthetic 200 Hz signal, 50 mΩ source impedance and a 37 Hz sinusoid. The selected bin is 37.109375 Hz at 0.390625 Hz spacing. An 11 A pulse starting at 10 s crosses the illustrative 8 A and 15.5 V limits for 50 readings each. This checks code behavior under known conditions. The fixtures above lack adequate load steps to validate resistance on a physical battery.
