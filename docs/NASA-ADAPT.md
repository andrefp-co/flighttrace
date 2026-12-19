# Electrical fault timing on NASA ADAPT-Lite

19 December 2026 · [Detector](../adapt-monitor.js) · [Runner](../tools/nasa_adapt.py) · [Results](../data/nasa-adapt.json)

**Question.** In a nominally steady electrical testbed, how often does the first sustained change begin within ten seconds of a fault injection? Can a second reference and cross-channel checks catch changes the fixed reference misses?

## Results

The 39 public sample scenarios informed development. The revised competition set supplied 152 additional scenarios with 72,911 aligned observations. We fixed the detector and alarm margins before scoring the competition set. This retrospective replay is not an official competition entry. The outcome is first-alarm timing, with no requirement that the alarm identify the correct component or failure mode.

| Split | Method | Within 10 s | Later | Before injection | No alarm | False alarms on nominal runs | Median delay among post-injection alarms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Sample | Fixed reference | 26/34 | 6 | 0 | 2 | 0/5 | 0.703 s |
| Sample | Two references and cross-channel checks | 26/34 | 6 | 0 | 2 | 0/5 | 0.703 s |
| Competition | Fixed reference | 86/132 | 32 | 0 | 14 | 1/20 | 0.797 s |
| Competition | Two references and cross-channel checks | 90/132 | 30 | 0 | 12 | 1/20 | 0.797 s |

Four competition runs gained a timely alarm, with no losses. The fixed detector missed the two DC485 resistance offsets in Exp_1285 and Exp_1286. It was late on Exp_1230_002f2 (E240 drift) and Exp_1298 (DC485 resistance drift). Both methods raised a false alarm at 188.359 s on nominal Exp_1231_011. Each scenario counts once, even if several sensors cross the threshold.

**Weakness.** The enhanced check caught only 5 of 37 gradual changes within ten seconds, compared with 85 of 95 other changes. The fixed comparison caught 3 and 83 respectively. Drift includes the catalog modes Drift and ResistanceDrift. This exploratory split helps explain why a conditional median under a second can coexist with many slow or missed detections.

## What the monitor sees

1. Read only rows marked `sensors` from the `.scn` files, using their native millisecond timestamps. Pass synchronized readings of E240, E242, E265, E281, IT240, IT267, IT281, ST516, ESH244A and ISH236 to the same JavaScript detector for each run. Simultaneous complete frames occur at about 2 Hz. No interpolation, temperature input or labels. The two duplicated final timestamps in Exp_1272 and Exp_1296 cannot by themselves confirm persistence.
2. For each channel, freeze the median of samples from 0 to less than 15 s. Require at least 20 startup observations. This assumes a healthy start. The earliest labeled fault across the two archives occurs after 29 s. Use a decision margin equal to the larger of the fixed channel floor and seven times 1.4826 times the median absolute deviation. Floors are explicit engineering heuristics in the detector. They are neither calibrated probabilities nor equipment ratings.
3. The baseline divides absolute departure from the frozen median by that margin. The enhanced method also compares against the median of the preceding ten complete observations. Use the larger departure. Apply the same checks to E240 minus E242, E242 minus E281 and E281 divided by IT281. Omit the ratio when absolute IT281 is below 0.25 A to avoid division near zero. The ratio is apparent load resistance under the model and should not be interpreted as an isolated component measurement.
4. Require the same check to reach or exceed 1.0 twice in succession within 0.8 s. Use the time of confirmation. Reset persistence on a longer gap or duplicate time. The plotted statistic is the maximum across checks of the smaller of two consecutive scores. Each example is the first alphabetically ordered fault run with an alarm, regardless of delay. The published timeline contains that derived statistic only.
5. Parse `faultInjection` after scoring. No filename, event metadata, class or onset reaches the JavaScript detector. Count only the first alarm. A pre-injection alarm is an early error even if a subsequent alarm is timely. For a fault scenario, timely means 0 to 10 s inclusive after injection. A later alarm before the end is late. If no alarm occurred, count a miss. Nominal scenarios contribute only to the false-alarm denominator. The median delay excludes misses and early alarms.

The two algorithms change both the reference and the set of checks. This comparison does not attribute improvement to either one individually. Some scenarios share underlying traces, and a scenario count is not an independent hardware count. Neither this timing study nor a small number of nominal runs establishes a population false-alarm rate, reliable isolation, fast regulator transient performance, flight safety or production CSIA performance. A next evaluation should hold out entire physical units and compare against preselected methods on independent recordings.

## Reproduce

Use Python 3.10 or later with its standard library and Node.js 22 or later. From the repository root, choose an empty local data folder outside the public site.

```sh
python3 tools/nasa_adapt.py ../adapt-data --fetch --output ../adapt-replay.json --cases ../adapt-cases.json
```

The optional `--fetch` reads archived copies of the NASA downloads and checks each SHA-256 digest before saving. If the archive service is unavailable, put the two original ZIP files below in the chosen directory and omit that flag. The script reads ZIP members in memory. Compare the output JSON with `data/nasa-adapt.json`. Per-scenario results stay outside the public build. The automated tests run on synthetic inputs and the shipped summary without downloading anything.

| NASA Ames source | Archive used | Scenarios |
| --- | --- | ---: |
| [DXC’10 Industrial Track Sample Data](https://data.nasa.gov/dataset/dxc10-industrial-track-sample-data) | [DXC10_DPI-SampleData.zip](https://web.archive.org/web/20210514030304id_/https://c3.nasa.gov/dashlink/static/media/dataset/DXC10_DPI-SampleData.zip) | 39 |
| [DXC’10 Industrial Track Competition Data](https://data.nasa.gov/dataset/dxc10-industrial-track-competition-data) | [DXC10_DP1Comp20110401.zip](https://web.archive.org/web/20241217110710id_/https://c3.ndc.nasa.gov/dashlink/static/media/dataset/DXC10_DP1Comp20110401.zip) | 152 |

We used the revised 2011 release of Diagnostic Problem I only. Injection component, fault mode and time were cross-checked against the accompanying PDF tables for all 191 scenarios, with at most 1 ms timestamp discrepancy. The [industrial track description](https://c3.ndc.nasa.gov/dashlink/static/media/dataset/DXC10_IndustrialTrackDescription.pdf) documents the sensor groups. The [AeroDiag-MAS retrieval notes](https://github.com/Denuwan392/aerodiag-mas/blob/4c43207b647f0e8b6c07743b65374ad0d3efe35e/data/README.md) provided a lead to the archived sample file. No raw NASA recordings are bundled with FlightTrace.

## Inspect a single scenario

Use the local file control in the FlightTrace diagnostic benchmarks or run the CLI from a repository checkout after extracting the chosen file from the ZIP.

```sh
node tools/adapt-scenario.cjs ../adapt-data/Exp_1127_001f_pb_ADAPT-Lite.scn
```

The browser and CLI accept one DXC’10 ADAPT-Lite scenario up to 1 MiB. Both use the same JavaScript parser. A missing annotation yields a null reference onset. With arbitrary local files, an absent annotation is insufficient evidence of healthy hardware. The raw NASA releases include labels, so only the controlled archive runner uses absence to count nominal scenarios. The example above has a 72.000 s annotation and a 72.735 s first IT240 alarm.

For this report the JavaScript file parser independently reproduced the archived benchmark's timings and injection labels across all 191 recordings. This cross-check verifies ingestion. Both ingestion paths invoke the same detector.
