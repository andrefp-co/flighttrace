# When a battery reference learns the change it should flag

Exploratory study · 19 December 2026 · [Reproduction script](../tools/cell-replay.py) · [Numeric results](../data/cell-replay.json)

## Question

Can the reference that best estimates a cell's next voltage drop also retain evidence of a persistent change? This study separates two tasks. The first uses laboratory measurements to estimate a voltage response. The second uses synthetic changes to test what happens when a reference keeps updating.

## 1. Measured response

The [eVTOL Battery Dataset, version 2](https://doi.org/10.1184/R1/14226830.v2), by Alexander Bills and coauthors, contains laboratory cycling records for 22 lithium-ion cells. The profiles simulate takeoff, cruise and landing power demands. See the [dataset paper](https://doi.org/10.1038/s41597-023-02180-5) and the publisher's README for protocol and tester anomalies. Three cells follow the baseline protocol. The others vary power, temperature, charge or duration.

The script scanned 15,309,317 rows, retained 20,836 complete three-stage profiles, and scored 20,726 transitions after reserving each cell's first five for initialization. The median of cell-level median landing-to-cruise current ratios was 4.19. The corresponding medians of cruise and landing current were 4.265 A and 17.855 A.

At the last cruise sample and approximately 10 s into landing, calculate

```text
ΔI = Ilanding − Icruise                    [A, discharge positive]
ΔV = 1000 × (Vcruise − Vlanding)          [mV]
k  = ΔV / ΔI                              [mΩ]
absolute error = |ΔV − k_reference × ΔI|   [mV]
```

The measured change in current is available at evaluation time. This is conditional replay. The apparent response coefficient k includes polarization, state of charge and thermal effects. The experiment cannot separate those effects from ohmic resistance or predict the future load.

| Reference within the same cell | Median cell MAE | Range of cell MAEs |
| --- | ---: | ---: |
| Median of first five profiles, held constant | 59.55 mV | 6.55 to 92.26 mV |
| Median of preceding five profiles | 1.51 mV | 0.44 to 2.31 mV |
| Immediately preceding profile | 0.85 mV | 0.20 to 1.39 mV |

Each mean absolute error (MAE) uses all scored profiles within one cell. Cells receive equal weight in the summary. All 22 cells had their lowest MAE with the immediately preceding reference. This result concerns repeated laboratory loads, with strong temporal dependence and no held-out hardware generalization claim.

### Selection rules

- Group contiguous tester steps by changes in `Ns`. The publisher reports that cycle numbers can restart across files. Require steps 4, 5, 6 in order.
- Require takeoff and landing durations within 10 s of 75 s and 105 s respectively, and cruise within 10 s of 400, 600, 800 or 1,000 s. Minimum sample counts are 7, 35 and 10 respectively. Require median sampled discharge powers of 35 to 60 W, 10 to 20 W and 35 to 60 W.
- Reject profiles containing nonfinite time, gaps outside 0 to 12 s after the first takeoff sample, current outside 0.1 to 30 A, or voltage outside 2 to 4.5 V. Use medians of the sampled currents within each phase. Do not time-weight them.
- Find the closest of the first eleven landing samples to 10 s. Require a timing difference at most 0.25 s, a cruise-to-landing boundary gap at most 0.25 s and ΔI greater than 1 A. All profiles surviving the earlier checks passed these final checks in version 2.
- Retain the published order within each cell. Adjacent accepted profiles can span an omitted record.

## 2. Counterfactual changes

Use each possible window of eleven accepted profiles within a cell. The first five initialize local history. The following six are scored. Each window restarts from the measured series. The 20,616 windows overlap and reuse observations.

Apply one of four treatments to those six k values, holding the measured current inputs fixed.

1. Keep the original series.
2. Add 10 mΩ to the first observation only.
3. Add 10 mΩ to all six.
4. Ramp from +10/6 mΩ at the first observation to +10 mΩ at the sixth in equal increments.

Flag a positive residual when the current coefficient exceeds its reference by **strictly more** than the threshold. The fixed reference always uses the cell's original five observations. The previous-profile and rolling references update after every evaluation. The guarded rolling reference keeps the five most recent accepted coefficients. It skips any observation above the threshold. This one-sided rule can absorb decreases, slowly evolving changes and some subthreshold shifts. It can also freeze on an ordinary operating change.

### Sixth observation at an illustrative 5 mΩ threshold

| Reference | Unmodified | Isolated offset | Sustained offset | Gradual ramp |
| --- | ---: | ---: | ---: | ---: |
| Fixed initial median | 10,695 | 10,695 | 20,616 | 20,616 |
| Previous profile | 0 | 0 | 0 | 0 |
| Rolling median | 0 | 0 | 0 | 14,295 |
| Guarded rolling median | 0 | 0 | 20,616 | 19,063 |

Each entry counts windows exceeding the threshold at that position. Counts are pooled across cells, so longer records contribute more windows. For the ramp at position six, the median of the 22 within-cell fractions was 92.79% for the guarded median and 65.69% for the ordinary rolling median. The guarded fraction was higher in all 22 cells.

For the sustained offset, the prior-profile rule retained the step only on the first observation. The ordinary rolling median retained it for three observations. The guarded reference retained it through all six. For the gradual ramp, the guarded sixth-position count changed from 20,616 to 19,063 to **8** as the threshold moved from 3 to 5 to 7 mΩ. This sensitivity argues against a universal threshold. A persistent offset cancels algebraically once it is included in both the observed and reference signals.

### Interpretation and limitations

These counts quantify reference behavior on artificial changes in a derived coefficient. The data contain no corresponding labeled harness failures. An unmodified exceedance may arise from aging or a different operating condition. Neither sensitivity nor false-alarm rates on physical faults follow from this comparison. The overlapping windows cannot be counted as independent experiments.

A practical next study would record temperature, state of charge and independently verified component condition, lock the reference and threshold policy on separate development units, and test on unseen units and protocols. Retain the signed-off reference alongside short-term estimates. Investigate disagreement before accepting an updated baseline.

## Reproduce

Use Python 3.11 or newer, NumPy, pandas and curl. The recorded run used Python 3.12.16, NumPy 2.3.5 and pandas 2.2.3. From the repository root, choose a cache outside the checkout. The first command downloads about 1.54 GB of source CSVs into that cache. Omit `--download` for an existing copy.

```sh
python3 tools/cell-replay.py ../cmu-cells --download > ../cell-replay.local.json
diff -u data/cell-replay.json ../cell-replay.local.json
node --test tests/cell-replay.test.cjs
```

The script checks the SHA-256 digest of every input before analysis. The JSON includes per-cell errors, cohort statistics and six-position exceedance counts at three thresholds for every treatment. The Node tests check consistency and published values without downloading any files.

The [original data](https://doi.org/10.1184/R1/14226830.v2) are by Bills et al., Carnegie Mellon University, distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). FlightTrace derived the filters, summary statistics, replay comparisons and synthetic treatments. The original CSVs remain at the source.
