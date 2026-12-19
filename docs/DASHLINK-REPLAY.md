# NASA DASHlink replication and site holdout

We reran [the original analysis](../tools/nasa.py) using both pinned files from [Jung Woo Hong's v1 mirror](https://github.com/jungwoo-hong/dashlink-fourclass-mirror/releases/tag/v1) of [NASA resource 1018](https://c3.ndc.nasa.gov/dashlink/resources/1018/). Both checksums matched the published mirror digests. The NASA host returned HTTP 503 during retrieval, so direct byte comparison with NASA's original was unavailable. All 99,837 labels matched the metadata. All 319,478,400 input signal values were finite. Following the exact commands in [the study](PAPER.md#reproduction) produced a byte-identical copy of data/nasa-results.js.

The ordered model scored 0.8528 macro F1 across 20,069 main test approaches and 0.4319 on the 2,527 held-out prefix-657 approaches. Speed High recall fell from 739/1,006 (73.46%) to 133/2,237 (5.95%). The prefix was selected for its unusual label mix after inspection. It is a stress case, not a random sample of prospective performance.

## How much do overlapping airports matter?

Of the 20,069 test approaches, 20,068 arrived at an airport represented in training. For a follow-up experiment, we chose the two highest-volume arrival airports in the training split (KMSP and KDTW). We scored the same 8,921 held-out-prefix approaches arriving at those airports in all three comparisons. The site-excluded model omitted both destinations from training. A control sampled an equal count from each training class without restricting destination. All models used the original ordered features and 64-tree settings. Airports and flight identifiers were used only to split the data.

| Training set | Train windows | Pooled macro F1 | KMSP macro F1 | KDTW macro F1 | Pooled balanced accuracy |
|---|---:|---:|---:|---:|---:|
| Original | 77,241 | 0.8895 | 0.8816 | 0.8937 | 86.95% |
| Matched class counts | 43,143 | 0.8804 | 0.8764 | 0.8781 | 87.96% |
| Both arrivals excluded | 43,143 | 0.8764 | 0.8690 | 0.8761 | 84.92% |

This exploratory follow-up uses two airports and one matched sample. It cannot estimate generalization to all sites. Flight-record prefixes are proxies, so this does not guarantee aircraft independence. The benchmark classifies 160-second approach windows. It has no power-system diagnostic ground truth and cannot validate electrical fault isolation or in-flight safety.

Repeat with the same inputs and Python versions as the main study.

```sh
python tools/nasa-airport.py "$DATA/DASHlink_full_fourclass_raw_comp.npz" "$DATA/DASHlink_full_fourclass_raw_meta.csv" > /tmp/nasa-airport.json
```
