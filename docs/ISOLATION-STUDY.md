# Revision-aware fault isolation under partial observability in electrical power systems

**Andres Pena** · SWORT Aerospace

19 December 2026 · Preliminary research manuscript · Not peer reviewed

## Abstract

An electrical system can retain its ability to detect a disturbance while losing the ability to distinguish competing causes. We study how an engineering review can identify this loss across revisions. We define coverage for a specified pair of hypotheses, a set of available measurements and bounded prediction errors. In a simulated power network, two resistance allocations produce identical load-side readings across 601 samples. An additional observation would yield a predicted separation of 91.486 mV at peak load. We separately evaluate first-alarm timing on NASA’s revised DXC’10 ADAPT-Lite competition archive. A combined monitor detected 90 of 132 injected changes within ten seconds, compared with 86 for a fixed-reference monitor. Each produced one alarm in 20 nominal scenarios. The combined monitor caught only 5 of 37 gradual changes within ten seconds. Additional experiments with 22 laboratory cells show that a reference with low replay error can absorb persistent changes. The evidence supports testing measurement coverage explicitly. It does not establish improved physical fault isolation, shorter repair time or fitness for operational use.

## 1. Research question

Consider a board revision that preserves a voltage monitor at the load but removes access to a connector upstream. The revised design may still report every overload. Can an engineer still distinguish a source problem from a wiring problem?

We separate three questions. **Detection** asks when a signal first departs from a reference. **Isolation** asks which candidate causes are compatible with all accepted evidence. **Coverage** asks whether the available observations could distinguish a specified pair before acquiring more evidence. The principal empirical endpoint here is detection time. Only the simulation and the algebraic analysis address isolation directly.

Shen et al. used interleaved voltage measurements to distinguish connection faults from cell resistance changes [1]. Wen and Schröder examined which battery parameters voltage observations can identify [2]. Guo et al. studied multistep experiment selection under constraints [3], and Ni et al. studied model discrimination using reachable sets under uncertainty [4]. Our implementation uses a two-hypothesis, single-observation calculation. It does not implement those papers’ nonlinear solvers or multistep policies.

## 2. Comparing measurements across revisions

### 2.1 Identifiability in a series network

Assume a known open-circuit voltage, a source resistance $R_p$, a harness resistance $R_h$ and a common discharge current $I$. For each load condition,

$$
V_{bus}=V_{oc}-I(R_p+R_h), \qquad V_{pack}=V_{oc}-IR_p.
$$

The load-side observation depends on the sum. Moving resistance from one term to the other preserves the observation, including when the current is obtained from a fixed-power load on the same solution branch. The two resistance sensitivities are identical at the bus. Additional bus samples at different currents cannot resolve the split under these assumptions. A synchronized voltage across the harness gives $V_{pack}-V_{bus}=IR_h$ and supplies an independent constraint at nonzero current.

For candidates A and B, let $d_j$ denote the absolute separation of their predictions for observation $j$. Let $e_j$ bound the combined instrument and model error on either prediction. With accessible observations $S_r$ for revision $r$, our pairwise coverage indicator is

$$
C_r(A,B)=\mathbf{1}\left[\exists j\in S_r:\ d_j>2e_j\right].
$$

A change from one to zero warrants review. Touching intervals count as overlapping. Coverage describes a guarantee of distinct intervals under the stated model, not the probability of a correct repair. An individual reading may still exclude a hypothesis when coverage is zero. A reading outside both intervals requires reconsidering the model or evidence.

With equal prior probabilities and equally wide uniform error distributions, the overlap fraction is the probability that the observation leaves the two hypotheses equally likely. The expected information gain in bits is $\min(1,d_j/(2e_j))$ for positive bounds. At zero error a distinct prediction yields one bit and identical predictions yield zero. The planner ranks accessible observations by this gain divided by estimated setup minutes. These illustrative priors, distributions and costs are assumptions. In particular, an informative test may leave some outcomes unresolved.

### 2.2 Teton simulation and a controlled loss of coverage

We replayed the [601-sample Teton project](../teton-project.json) using the [FlightTrace electrical solver](../compute.js), a 24 V fixed source and a 2.2 A monitor threshold. The pack and harness resistances were respectively 60 and 20 mΩ in A, and 20 and 60 mΩ in B. We held the load trace, monitor and other solver inputs constant.

| Result | A | B |
| --- | ---: | ---: |
| Over-limit samples | 199 | 199 |
| First over-limit time | 13.2 s | 13.2 s |
| Peak current at 41.8 s | 2.2871486 A | 2.2871486 A |
| Bus voltage at peak | 23.817028 V | 23.817028 V |
| Pack-terminal voltage at peak | 23.862771 V | 23.954257 V |

The solver returned identical current and bus voltage at every sample. The 199 indications are repeated samples, not independent failures. At peak load, the pack-terminal separation was 91.486 mV. At an assumed ±20 mV bound, the closest interval edges were 51.486 mV apart. Removing both pack-terminal and harness-drop access left only the bus and changed coverage from one to zero. Retaining access but increasing both bounds to ±50 mV also removed coverage at this load.

The [revision comparison](../isolation.js) checks the same resistance pair across two reports. To attribute a difference to a removed test point, the analyst must also hold current and uncertainty constant. Access is declared by the analyst. The exercise does not establish physical reachability of a test point or identify the cause of a real overload.

## 3. NASA ADAPT-Lite replay

### 3.1 Data and protocol

NASA’s DXC’10 Diagnostic Problem I archives contain electrical testbed recordings and annotated fault injections [5, 6]. We used the 39 public sample scenarios for development and the revised 152-scenario competition archive for evaluation. We excluded the earlier competition release to avoid counting both versions. These archives supplied 18,712 and 72,911 complete aligned frames respectively.

The runner forwards only simultaneous sensor observations to the detector. It scores decisions against injection annotations afterward. The annotations matched the accompanying PDF tables for component, mode and onset to within 1 ms. The JavaScript file reader reproduced all 191 scenarios’ first-alarm results and labels from the separate Python import path. Both readers call the same detector. This cross-check addresses ingestion errors, not independent validation of the algorithm.

At approximately 2 Hz we retain complete frames for ten channels without interpolation. Both monitors use a median reference from the first 15 seconds. All labeled injections in these archives occur after that interval. Each margin is the larger of a channel-specific floor and seven times 1.4826 times the startup median absolute deviation. The floors are heuristic. The enhanced monitor adds a trailing median of ten preceding observations and three cross-channel quantities, E240 minus E242, E242 minus E281, and E281 divided by IT281 when the absolute current reaches 0.25 A. Each check uses the larger standardized deviation from the available references. Two successive exceedances on the same check, at most 0.8 seconds apart, trigger an alarm at the second observation. The fixed comparison uses only the original channels and frozen references.

The primary endpoint is a first alarm between injection and ten seconds afterward, inclusive. A premature alarm is an error even if a later crossing occurs. We report late alarms, misses and nominal alarms separately. Delays are conditional on an alarm at or after injection. This is a retrospective timing benchmark with a locally defined endpoint, distinct from the original competition’s diagnosis and recovery objectives. The [full protocol](NASA-ADAPT.md) documents thresholds, data provenance and reproduction.

### 3.2 Results

| Split and method | Timely | Late | Early | Missed | Nominal alarms | Median delay among detections |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Development, fixed | 26/34 | 6 | 0 | 2 | 0/5 | 0.703 s |
| Development, enhanced | 26/34 | 6 | 0 | 2 | 0/5 | 0.703 s |
| Competition, fixed | 86/132 | 32 | 0 | 14 | 1/20 | 0.797 s |
| Competition, enhanced | 90/132 | 30 | 0 | 12 | 1/20 | 0.797 s |

The competition difference was 4/132, or 3.03 percentage points (68.18% versus 65.15%). Among the four discordant pairs, all four favored the enhanced monitor. It recovered two missed DC485 resistance offsets and moved an E240 drift and a DC485 resistance drift inside the deadline. Both methods alarmed on the same nominal run, Exp_1231_011, at 188.359 s.

Under a hypothetical independent, symmetric null for discordant outcomes, the two-sided exact sign test gives $2(1/2)^4=0.125$. Repeated traces undermine the independence assumption. The 152 competition files have only 123 distinct sequences of sensor records in the first 15 seconds when compared as exact text. Different prefixes also need not indicate different hardware. We treat the calculation as descriptive and make no superiority claim.

| Competition subgroup | Injected runs | Timely, fixed | Timely, enhanced | Late, enhanced | Missed, enhanced |
| --- | ---: | ---: | ---: | ---: | ---: |
| Drift or resistance drift | 37 | 3 | 5 | 29 | 3 |
| All other modes | 95 | 83 | 85 | 1 | 9 |

The median detected drift delay was 33.516 s for the enhanced monitor. A pooled median of 0.797 s therefore conceals poor response to gradual changes. The subgroup analysis was exploratory. The combined method changed two design choices together, so the four gains cannot be assigned to cross-channel features alone. An alarm identifies an unusual observation. It need not identify the injected component.

## 4. Reference adaptation in laboratory battery data

We applied a separate [cell-level analysis](CELL-REPLAY.md) to the 22-cell Carnegie Mellon eVTOL dataset [7]. Filters retained 20,836 three-phase laboratory profiles from 15,309,317 rows. Each cell’s first five profiles initialized its reference. We scored 20,726 subsequent transitions. Using the last cruise observation and a measurement approximately ten seconds into the landing load, we estimated an apparent response coefficient $k=\Delta V/\Delta I$, taking voltage drop and discharge current increase as positive. We evaluated $|\Delta V-k_{ref}\Delta I|$ conditional on measured current. Polarization and thermal and charge-state effects contribute to this coefficient.

Across cells, median within-cell mean absolute errors were 59.55 mV for a frozen initial median, 1.51 mV for the preceding five-profile median and 0.85 mV for the preceding profile. The latter had the lowest error for each cell. The data contain repeated laboratory loading within cells. These results do not measure prediction on unseen hardware.

We then added synthetic offsets to the derived coefficients, keeping measured currents fixed. Each of 20,616 overlapping windows had five initialization and six evaluation profiles. At a one-sided threshold strictly above 5 mΩ, a sustained +10 mΩ offset remained flagged at the sixth evaluation in zero windows under the preceding-profile and ordinary rolling rules. A rolling rule that withheld above-threshold coefficients from its update retained the offset in all 20,616 windows. The frozen initial reference also flagged 10,695 unmodified windows at that position.

For a six-step ramp ending at +10 mΩ, the guarded rule flagged 19,063 windows at the sixth observation at 5 mΩ. Raising the threshold to 7 mΩ reduced the count to eight. This sensitivity precludes recommending either threshold for field use. The windows overlap. Their counts describe arithmetic behavior under artificial perturbations, not sensitivity or specificity against confirmed harness failures.

## 5. Sensor evidence and missing observations

The [state-log importer](../isolation.js) treats sensor trust as an eligibility check for an explicitly paired recording. A stale observation cannot eliminate a hypothesis. A missing measurement is neither evidence of good health nor an independent second vote for a failure. The public fixture uses artificial inputs and no operational telemetry. The numerical studies above do not evaluate CSIA performance.

## 6. Prospective evaluation

The next test should ask whether preserving access to discriminating observations reduces the time to independently confirmed cause. Before collecting test outcomes, fix the candidate fault sets, instrumentation bounds, setup costs and abstention policy using separate development units. Reserve entire board revisions, serial numbers and fault families for evaluation. Include nominal runs, confounded sensor errors, multiple simultaneous changes and out-of-model conditions.

Compare experienced engineers using their existing procedure, a fixed measurement sequence and the proposed coverage-guided workflow on matched incidents. Randomize assignment and prevent the same investigator from learning the answer on a repeat case. A separate reviewer should establish ground truth from controlled bench conditions and verification after repair. Measure elapsed technician time including setup, report unresolved cases at a fixed time budget, and count incorrect confident decisions. Analyze differences by independent hardware unit. Predefine a minimum worthwhile time reduction and acceptable error margins with the engineering team.

Until that study is complete, the defensible result is narrower. In the modeled network, preserving total resistance preserved every bus observation while the availability of one independent voltage measurement determined coverage. In NASA’s recordings, most gradual changes missed the ten-second deadline. Detection speed alone cannot establish isolation capability.

## Reproducibility and disclosure

The [electrical model](../compute.js), [decision rules](../isolation.js), [NASA results](../data/nasa-adapt.json) and [battery results](../data/cell-replay.json) are versioned with this manuscript. The [NASA protocol](NASA-ADAPT.md) and [battery protocol](CELL-REPLAY.md) provide the reproduction commands and data requirements. SWORT develops the software under study. The author affiliation reflects that interest. The study includes no certification finding, operational safety assessment or independently validated field repair.

## References

1. D. Shen, C. Lyu, D. Yang, G. Hinds, S. Xu and M. Bai (2025). [Detection of connection faults and estimation of contact resistance in lithium-ion battery packs with canonical variable analysis and local Mahalanobis distance](https://doi.org/10.1016/j.energy.2025.134625). *Energy*.
2. Y. Wen and D. Schröder (2026). [Understanding the Limits of Voltage-Based Parametrization of DFN Models](https://doi.org/10.1149/1945-7111/ae9df5). *Journal of The Electrochemical Society*, 173, 170506.
3. Y. Guo et al. (2026). [Constrained Bayesian Experimental Design via Online Planning](https://proceedings.mlr.press/v306/guo26g.html). *Proceedings of the 43rd International Conference on Machine Learning*, 306, 37961–37984.
4. X. Ni, M. Ornik, G. Chou and S. Coogan (2026). [Safe, Real-Time Active Model Discrimination and Fault Diagnosis for Nonlinear Systems via Differentiable Reachability](https://doi.org/10.1109/LRA.2026.3747586). *IEEE Robotics and Automation Letters*.
5. NASA Ames Research Center. [DXC’10 Industrial Track Sample Data](https://data.nasa.gov/dataset/dxc10-industrial-track-sample-data). Diagnostic Problem I.
6. NASA Ames Research Center. [DXC’10 Industrial Track Competition Data](https://data.nasa.gov/dataset/dxc10-industrial-track-competition-data). Revised Diagnostic Problem I archive, 1 April 2011.
7. A. Bills et al. (2023). [A battery dataset for electric vertical takeoff and landing aircraft](https://doi.org/10.1038/s41597-023-02180-5). *Scientific Data*. [Laboratory data, version 2](https://doi.org/10.1184/R1/14226830.v2).
