# Branching an XR flight

In the local XR pilot, run the 12-second trim example. Pause and move the timeline back to a point before touchdown. Open the side panel and choose **Fly from here**. Set the new controls and step or resume. **Restore original flight** returns to the previous recording at its last sample. There is one undo level. Resetting, applying new flight settings or leaving the current recording clears both paths. Save a CSV before doing so if you need the history.

## What changes

The 6-DOF integrator records an in-memory checkpoint every 50 steps. This is half a second at the pilot's 100 Hz. The checkpoint captures the solver state, clock, control law, gust generator and filter coordinates, battery state when coupled, touchdown, rolling state, and terminal events. A restore function belongs to its original solver. No file or peer supplies the internal solver state.

For a changed command at zero-based index `i`, frames 0 through `i` remain valid. Restore the checkpoint at `k = 50 floor(i / 50)`, recompute the bridge of at most 49 steps and require its outputs to match the retained frames exactly. Then run the original integrator on the changed suffix. For example, stepping from frame 829 resumes from checkpoint 800, rechecks 29 old frames and skips the first 800 integration steps. A failed comparison aborts the rewind. An unchanged history needs no additional integration. Finding the first changed input and returning the frame list still take linear time.

This works because one deterministic step depends only on the full current solver state, current command and fixed setup. Starting at the same initial state with identical commands produces identical successive states by induction. The claim assumes the same trusted simulator, runtime and environment with intact memory. It does not establish aerodynamic model validity, robustness to corrupted cached state or independent certification.

## Using it in code

```js
const Replay = require('./replay91') // FTReplay91 in the local Studio
const history = Replay.create()
const controls = Array.from({length: 1200}, () => ({}))
const setup = {scenario: 'gust', dt: 0.01, seed: 75}
const first = history.run(model, setup, controls) // R14Properties.compute result
controls[829] = {roll: 0.12, pitch: 0.04}
const changed = history.run(model, setup, controls)
console.log(changed.audit)
history.reset()
```

Use plain model and setup records. Commands support pitch and roll in −1 to 1, throttle in 0 to 1 and a Boolean assist flag. Invalid inputs discard the batch cache. All results are local to this process, with a 180-second cap. Recording and retaining a branch increase memory use.

The batch interface compares a fresh copy of the model, settings, scenario, airfield objects or elevation grid as applicable. Changing these restarts the simulation. External wind or control callbacks bypass reuse. The live pilot instead pins the model and settings when a flight starts. It refuses callbacks in record mode. Disabling Continuum before launch selects the regular solver.

## XR comparison

Five fresh Node.js 24.24.0 processes on Linux x64 compared the local build against the direct FlightTrace 90 solver. Each process loaded the 96-part, 520,842-triangle XR assembly and exercised calm, gust, crosswind, power loss, approach, touchdown, ridge and manual control, each with and without coupled propulsion. The edit begins 85% through the original flight or airborne portion and lasts 20 commands at 100 Hz or 200 Hz.

| Mean time per 16-case suite | FlightTrace 90 direct | FlightTrace 91 history |
| --- | ---: | ---: |
| Construct initial histories | 809.81 ms | 804.53 ms |
| Run edited histories | 643.62 ms | 171.36 ms |
| Repeat identical edited histories | — | 24.82 ms |

Aggregating all five paired edit suites gives **3.76×**. The paired median was 3.79×, range 3.51–3.93×. All 80 individual edit timings favored replay. The 16 edited trajectories each suite required 38,126 steps from scratch. Replay skipped 31,200 and ran 6,926, including 312 bridge steps. First-run timings varied, with history slower in three of the five suites. Early edits and changed flight setups can lose the benefit. Timings include solver setup where required, command ingestion, checkpointing, restore, bridge checks and frame collection. CAD loading, command generation, rendering and comparison against the reference are outside the timer. These measurements do not measure Mac energy, temperature or battery life.

Each process checked 48 results comprising 114,422 frame comparisons and 5,246,810 finite numeric comparisons. Every field matched, including trim, metadata, discrete events, and signed zeros. Repeats exercised the same cases. [Raw timings](replay91.json) contain no aircraft geometry.

## Reproduce from the package root

```sh
node --test tests/xr-replay91.test.cjs
node tools/replay91.cjs ../FlightTrace-90
node tools/replay91.cjs ../FlightTrace-90 --uncached-reference
python3 tools/check-replay91.py
```

Pass only a trusted local directory as the reference. Omitting the path compares against a fresh direct solve from this build. The optional uncached check disables Continuum and clears wing reuse before each reference solve. The timings above use production defaults on both builds. The last command needs Playwright and Chromium. It runs the isolated local pilot with real XR data at desktop and touch viewport sizes. An existing Chromium executable can be selected with `--chromium /path/to/chromium`.
