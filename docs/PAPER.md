# How much does the end of a flight clip reveal?

**A three-pick audit of fault localization on ALFA, with a separate study of temporal order on NASA DASHlink**

Andres Pena · FlightTrace working paper 01 · December 12, 2026  
Exploratory manuscript for technical review. No peer review or agency affiliation implied. AI assistance was used for implementation, analysis and drafting. Author verification and independent replication remain pending.

[Inspect the predictions](https://andrefp-co.github.io/flighttrace/research.html) · [Reproduction instructions](#reproduction)

## Abstract

How many recorded fault onsets can a reviewer find by inspecting three moments per clip? On 36 ALFA fault segments, a predictor using only time before the end of a clip located 21 first status messages within two seconds. A supervised Extra Trees ranker using four telemetry channels located 29. Seven of the eight additional net hits came from engine cases. Removing throttle reduced the total to 20. Relaxing the tolerance from two to three seconds reduced the advantage over the clock from eight hits to two. These observations motivate reporting the advantage over an endpoint control by fault family and tolerance. In a separate experiment on 99,837 NASA DASHlink approaches, retaining the order of 20-second channel means improved macro F1 from 0.832 to 0.853 over a sorted control. A conspicuous held-out record group exposed poor Speed High recall. Neither experiment establishes online detection capability.

## 1. Research question

A timestamp at the end of a curated clip can be informative even if the aircraft signals are hidden. A signal model can also learn the signature of a particular intervention. A high retrieval rate alone cannot distinguish these explanations. We ask how much localization remains beyond a clock-only predictor and whether the answer changes across fault families.

[Keipour, Mousaei and Scherer](https://doi.org/10.1177/0278364920966642) provide real fixed-wing flights with intentionally induced failures. [Liu, Ting and Zhou](https://doi.org/10.1109/ICDM.2008.17) introduce Isolation Forest, used here as the existing application baseline. [Geurts, Ernst and Wehenkel](https://doi.org/10.1007/s10994-006-6226-1) describe extremely randomized trees. For approach classification, [Milton and Zhou](https://papers.phmsociety.org/index.php/phmconf/article/view/5060) compare summaries and learned representations on DASHlink. Our splits, inputs and endpoints differ. We make no leaderboard comparison.

The proposed contribution is a paired audit of timing shortcuts under a fixed review budget. The algorithms are established. Priority for this particular evaluation protocol remains unverified.

## 2. Fixed-wing onset retrieval

### 2.1 Data and target

We verified the [ALFA processed archive](https://doi.org/10.1184/R1/12707963.v1) against the publisher's MD5. Of 47 segments, one lacks ground truth. The remaining 46 include 36 with nonzero failure status and ten no-failure controls. We retained 11,956 MAVROS VFR HUD samples spanning 4,695 summed segment seconds. A common source timestamp in the folder name groups sibling clips into 30 parent identifiers, 27 with events. These identifiers approximate recording provenance. They do not imply independent aircraft.

Time zero is the first HUD bag timestamp. The target is the earliest nonzero failure-status bag timestamp across topics. This choice collapses multiple interventions and includes logging latency. Physical onset could differ. No status values, filenames, dates or absolute time enter the telemetry features.

For each event clip, a hit requires at least one of at most three picks within ±w seconds of the target. The main tolerance is two seconds. Each clip contributes at most one hit. For method M the endpoint-adjusted estimate is the mean of paired hit differences, hit(M) minus hit(clock). No-failure clips contribute negative training examples and are excluded from the hit denominator. The rankers have no alarm threshold.

### 2.2 Comparators

- **Clock only.** Leave out all sibling clips. Among other event clips, count how many end-to-onset offsets fall within two seconds of each candidate offset on a quarter-second grid. Choose the offset covering the most, breaking ties toward smaller offsets. Remove covered cases and repeat twice. Subtract the offsets from the held-out clip duration. No telemetry is read for ranking. The tolerance sweep keeps these picks fixed.
- **Isolation Forest.** Fit 96 trees within each segment using airspeed, ground speed, throttle and climb. Sample every 250 ms with a 125 ms nearest-sample tolerance and reject gaps over 0.5 s. Rank by isolation score and suppress picks closer than two seconds.
- **Median shifts.** Compare neighboring blocks of 3, 6 and 12 accepted frames on each side. Reject spans longer than three block widths in grid time. Convert absolute median differences to strict empirical ranks divided by the number of other valid centers. Average the largest two channel ranks, then average across the three required scales. Fusion uses 80% of this score and 20% isolation rank.
- **Supervised ranker.** Leave one parent out. At quarter-second centers with four seconds of context on both sides, interpolate each channel at offsets −4, −2, −1, 0, 1, 2 and 4 seconds. Concatenate the 28 values and 24 successive differences. Train 64 class-balanced Extra Trees with minimum leaf size three and seed 7319. Positive centers lie within one second of the training status. Rank by mean leaf score, break ties toward earlier times and suppress picks closer than two seconds. No tuning on an independent validation set was performed. The model uses future samples.

The baselines have different information, alignment and edge eligibility. This comparison evaluates complete review procedures. It cannot isolate architecture effects. The supervised design followed inspection of earlier baselines. All estimates are exploratory.

### 2.3 Results

| Method | One pick ±2 s | Three ±1 s | Three ±2 s | Three ±3 s | Placebo ±2 s |
|---|---:|---:|---:|---:|---:|
| Isolation Forest | 2 | 5 | 5 | 6 | 0 |
| Median shifts | 2 | 4 | 5 | 8 | 6 |
| Fusion | 3 | 4 | 5 | 10 | 7 |
| Clock only | 14 | 12 | 21 | 27 | 0 |
| Supervised | 25 | 26 | 29 | 29 | 2 |

All columns use 36 clips. The placebo moves the target 30 seconds earlier without reranking. It tests one particular offset and cannot estimate the false-alarm rate. The supervised method produced three suggestions on all ten no-failure controls. A pick by itself provides no evidence that a fault occurred.

| Group | Clips | Clock | Supervised | Without throttle | Held-out day |
|---|---:|---:|---:|---:|---:|
| Engine | 23 | 16 | 23 | 16 | 23 |
| Other | 13 | 5 | 6 | 4 | 4 |
| Total | 36 | 21 | 29 | 20 | 27 |

The main paired advantage was 22.2 percentage points over the clock, with a descriptive 95% percentile interval of 6.1 to 41.7 points from 2,000 paired resamples of the 27 event parents. We resampled fixed out-of-fold predictions without refitting, so shared training sets and model-selection uncertainty are unaccounted for. The interval against Isolation Forest was 50.0 to 83.3 points. Removing throttle gave a difference of −2.8 points against the clock (interval −23.7 to 21.9). Day grouping held out one of five dates at a time. Engine membership came from folder descriptions for reporting only.

The clock alone reached 75% at three seconds. Throttle may reflect the experimental intervention, pilot response or vehicle dynamics. The evidence cannot separate them. The most useful follow-up is to obtain untrimmed recordings with independently timed interventions, then compare the same methods with randomized clip boundaries and matched sampling rules.

## 3. Separate approach classification experiment

[NASA DASHlink resource 1018](https://c3.ndc.nasa.gov/dashlink/resources/1018/) labels entire 160-second windows. Because there is no equivalent onset target, this analysis tests whether retaining temporal order helps approach classification. It provides no external validation of the ALFA model.

The NASA download endpoint was unavailable during retrieval. We used [Jung Woo Hong's v1 mirror](https://github.com/jungwoo-hong/dashlink-fourclass-mirror/releases/tag/v1), matching SHA-256 against the mirror release. Original NASA byte identity could not be independently checked. We checked alignment of every NPZ label with the metadata, uniqueness of record IDs and finiteness of all 319,478,400 signal values.

The first three digits of flight_record define proxy groups. We avoid asserting that they uniquely identify aircraft. After inspecting label counts we quarantined prefix 657 because of its high Speed High concentration. Seven other prefixes divisible by five form the main test set (655, 660, 665, 670, 675, 680, 685). The remaining 77,241 windows train each model. No metadata enters the model. This split is metadata-informed and does not guarantee airport, date or fleet independence.

Each classifier uses the same 64-tree settings as above. The baseline uses per-channel mean, population SD, minimum and maximum. Ordered features add eight successive 20-second means per channel. The post hoc sorted control sorts these eight means separately within each channel. Sorting retains marginal block values while destroying order and cross-channel simultaneity. Therefore the difference measures their combined contribution.

| Features | Test accuracy | Balanced accuracy | Macro F1 | Stress macro F1 |
|---|---:|---:|---:|---:|
| Global, 80 | 94.57% | 64.14% | 0.691 | 0.326 |
| Global + sorted, 240 | 96.16% | 80.82% | 0.832 | 0.376 |
| Global + ordered, 240 | 96.51% | 83.83% | 0.853 | 0.432 |

Macro F1 equally averages the four class F1 scores. Balanced accuracy averages recalls. Resampling the seven paired test-group confusion matrices 2,000 times gave a descriptive 95% interval of 0.1490 to 0.1816 for ordered minus global macro F1, and 0.0133 to 0.0266 for ordered minus sorted. Only seven groups inform these intervals.

| Actual class | Nominal | Speed High | Path High | Flaps Late |
|---|---:|---:|---:|---:|
| Nominal | 18,125 | 221 | 48 | 6 |
| Speed High | 245 | 739 | 16 | 6 |
| Path High | 134 | 10 | 315 | 5 |
| Flaps Late | 6 | 1 | 2 | 190 |

Columns are ordered-model predictions for 20,069 test windows. In the 2,527-window stress group, Speed High recall fell from 739/1,006 to 133/2,237. Overall accuracy fell to 16.58%. Only seven Path High and four Flaps Late examples occur there. The group may differ in measurement, labeling, or operations. This result alone identifies no cause. Some inputs directly describe the labeled conditions. Retrospective classification does not imply advance warning.

## 4. Before submission

Freeze the primary metric, fit and evaluation code before collecting a new aircraft cohort. Use independent status annotations, report inter-annotator disagreement, and test a simple throttle-change rule alongside learned models on exactly the same centers. Report event-family uncertainty and false suggestions per hour after calibrating an abstention threshold on separate nominal data. For DASHlink, repeat across all held-out groups and investigate prefix 657 with dataset maintainers. A focused paper should center on the ALFA endpoint control and reserve DASHlink for a separate replication study.

## Reproduction

Use Python 3.12, NumPy 2.3.5, pandas 2.2.3, scikit-learn 1.8.0 and Node 24. Download [processed.zip](https://ndownloader.figshare.com/files/24095870) and the mirror release NPZ and metadata CSV outside the repository. Run from a clean checkout with DATA set to that directory. Input digests are pinned in the scripts.

```sh
python tools/alfa.py "$DATA/processed.zip" > /tmp/alfa.json
node tools/alfa.cjs /tmp/alfa.json > /tmp/a.json
python tools/onset.py /tmp/alfa.json /tmp/a.json > data/alfa-results.js
python tools/onset.py /tmp/alfa.json /tmp/a.json motion > /tmp/motion.js
python tools/onset.py /tmp/alfa.json /tmp/a.json day > /tmp/day.js
python tools/nasa.py "$DATA/DASHlink_full_fourclass_raw_comp.npz" "$DATA/DASHlink_full_fourclass_raw_meta.csv" > /tmp/nasa.json
printf 'const nasa = ' > data/nasa-results.js
cat /tmp/nasa.json >> data/nasa-results.js
node tests/evidence.cjs /tmp/alfa.json
```

The default onset run also exports data/model.js, a full-data refit for new local CSV files. Its in-sample scores are excluded from every result table. The [viewer](../research.html) uses held-out picks for archived clips. [ALFA results](../data/alfa-results.js) include relative times and rounded four-channel traces derived from Keipour, Mousaei and Scherer, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [DASHlink results](../data/nasa-results.js) contain aggregates only.
