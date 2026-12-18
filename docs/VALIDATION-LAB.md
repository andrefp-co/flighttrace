# Measurement and simulation comparison

[Open the validation lab](../validate.html). The built-in example is synthetic. It compares two generated bus-voltage traces and includes a deliberate discrepancy. Loading your first file clears both tutorial traces and both sample uncertainties. No recording is uploaded by this page.

## Run a comparison

1. Open a simulated run and a measured recording. Each can be a CSV, TSV, PX4 ULog or ArduPilot DataFlash BIN file up to 24 MiB. Binary logs use the same supported channels and parser as Log analysis.
2. Select the same physical quantity on both sides. Check units, sign convention, sensor location and reference frame even if names match. Different names require confirmation. Convert units, unwrap angles and handle coordinate changes before importing.
3. Use a known synchronization event to set the measurement shift. Each recording starts at its own first timestamp. If a pulse appears at 2.3 s on the bench and 2.0 s in simulation, enter −0.3 s. On a phone, expand **Alignment and uncertainty**.
4. Enter independent standard uncertainty estimates in the same units as the channel. Leave a field blank if its uncertainty is unknown. Zero explicitly asserts no uncertainty for that source.
5. Inspect both plots using the pointer or the sample slider. **Largest error** returns to the first maximum absolute deviation. The amber markers show samples beyond the reference band.
6. Save **Aligned CSV** for the paired samples and **Report JSON** for settings, filenames, channel names, parser notes, exclusions and statistics. Retain the original recordings to reproduce the comparison.

A minimal CSV uses an elapsed time column and at least one numeric channel. The parser also understands time_ms and timestamp_us. Use unique column names and strictly increasing timestamps.

```csv
time_s,bus_v,current_a
0,12.5,1.9
0.02,12.46,2.2
0.04,12.44,2.4
```

## Method and limits

The comparison time equals the measurement time plus the selected shift. The predicted value is a linear interpolation of the two adjacent simulation samples. Exact simulation observations remain available at either side of a gap. The method never extrapolates. The maximum interpolation span defaults to five times the lower median of the first 1,999 simulation intervals. A manual span in seconds overrides this value. Visual breaks also mark gaps in the measured series.

Every matched measurement receives equal weight. Variable sampling rates affect the metrics. Residuals equal measured minus simulated. Bias is the arithmetic mean residual, MAE is the mean absolute residual, and RMSE is the square root of the mean squared residual. The CSV preserves the original and shifted measurement times. An empty uncertainty or outside-band flag indicates missing estimates.

Given independent standard uncertainties `u_sim` and `u_meas`, the reference half-width is `2 × sqrt(u_sim² + u_meas²)`. The count includes samples whose absolute residual strictly exceeds this value. This calculation assumes constant uncertainties and omits correlation, timing error and interpolation error. It carries no guaranteed probability coverage. Repeated samples may be correlated. Establish acceptance criteria separately and reserve independent measurements for validation if you tuned the model using these data.

## Integration

Studio can put JSON shaped like `{ "name": "Studio run", "csv": "time_s,bus_v\n0,12.5\n1,12.4" }` into the same tab's session storage under `swort.flighttrace.validation` and navigate to `validate.html?v=59#run`. The lab treats that run as the simulation and waits for a measurement. If storage is unavailable or the payload is invalid, the lab shows an error and keeps local file import available.

Run `node --test tests/validation-lab.test.cjs` to verify the calculations. For the synthetic voltage tutorial, the two standard uncertainties of 0.035 V and 0.025 V produce a half-width of approximately 0.0860 V. Of 401 matched samples, 68 fall outside. The largest absolute discrepancy is 0.27327 V at 10.84 s. These are software regression checks.

## PX4 consistency exercise

[PX4 check](../validate.html#px4) uses the existing [numeric excerpt](../data/fixture.js) of the PX4/pyulog sample_px4_events.ulg test log. See [the attribution](../PX4-LICENSE.md) and [fixture builder](../tools/fixture.cjs).

The reconstruction begins at the first logged local height, then integrates climb rate using the trapezoidal rule and actual sample intervals. Both signals come from the same source. The lab disables the independent uncertainty calculation here because the two traces can share estimator errors. This exercise establishes neither sensor accuracy nor independent flight model validation.

On the pinned excerpt, the zero-shift comparison covers 308 points from 0.624 to 31.328 s. The root mean square difference is 0.43134 m and the maximum absolute difference is 1.51111 m at 31.328 s. The excerpt uses the first sample in each 100 ms bin. Decimation and estimator corrections can both affect the result.
