# FlightTrace API

The studio's models also run without a browser. One library, one command line and one local HTTP server share the same commands, with plain JSON in and out. Nothing is installed and nothing leaves your computer.

| File | What it is |
| --- | --- |
| `api/flighttrace.cjs` | The library. `run(name, input)` and `describe()` |
| `api/cli.cjs` | Command line that prints JSON |
| `api/server.cjs` | HTTP server bound to `127.0.0.1` |
| `skills/flighttrace/SKILL.md` | Instructions an AI agent can load to use the commands correctly |
| `tests/api.test.cjs` | Tests, run by `npm test` |

## Quick start

```bash
node api/cli.cjs
```

```bash
node api/cli.cjs simulate
```

```bash
npm run api
```

The first prints the catalogue of commands and inputs. The second flies the default 60 second example. The third starts the server on `http://127.0.0.1:8787`. Set `PORT` to change the port. The server prints the path to a private header file under your home directory. It contains the bearer credential for this launch. Protect it like a password. Never paste the contents into chat, source files, logs or shell arguments. Each restart generates a new credential.

## Commands

| Command | Reads | Returns |
| --- | --- | --- |
| `aircraft` | `aircraft`, `polar` | Checked definition, area, aspect ratio, stall speed, trim, peak lift to drag |
| `simulate` | `aircraft`, `duration`, `maneuver`, `bank_deg`, `controls`, `sample_hz`, `ground_m`, `rows_out` | Sampled state and loads, summary, why the flight ended if it did |
| `bus` | `bus`, `monitor`, `rows` or simulate settings, `rows_out` | Flagged frames, first flag time, peak current, minimum bus voltage, remaining capacity |
| `worksheet` | `script`, `rows` or simulate settings, `cpp`, `rows_out` | Statistics for each output, optional C++17 header |
| `circuit` | `preset` or `net`, `code`, `analysis`, `duration`, `steps`, `mass`, `friction`, `spring`, `rows_out` | Node list, final values, extrema, per-step rows |
| `ecad` | `preset` or `net`, `check`, `tolerance`, `duration`, `steps`, `date` | Library part for each line, rating check against the solved run, KiCad netlist, bill of materials CSV, SPICE deck, optional tolerance span of one signal |
| `review` | `base`, `request`, `limits`, `tune` | Two-resolution comparison and optional controller study |
| `diagnose` | log input, optional `minV`, `maxA`, `compare` | Diagnostic evidence and matched residuals |
| `log` | `csv`, `dataflash_base64` or `ulog_base64` | Source, duration, events and a summary of every channel |
| `scan` | `csv`, `dataflash_base64` or `ulog_base64`, `channel`, `threshold`, `floor` | Outlier episodes with time, direction and score |
| `drag` | `areaM2`, `cd0`, `massKg`, `spanM`, `speedMps`, `items` | Drag area, drag, power and lift to drag before and after external parts are added or faired |
| `mask` | `originM`, `forward`, `right`, `azDeg`, `elDeg`, `meshes` | Directions of a sensor view blocked by geometry, and what an add-on newly blocks |
| `bay` | `powerW`, `ambientC`, `flowM3s`, wall and film inputs, `parts`, `limitC` | Steady bay air temperature, part case temperatures and margin |
| `radome` | `frequencyHz`, `permittivity`, `lossTangent`, `angleDeg`, `thicknessM`, `minPrintableM` | Wall thickness windows under a loss limit and the worst case for a given wall |
| `heights` | `sources`, `estimator`, `gateM`, `biasM` | Shared error causes between height sources and which ones a cross-check cannot catch |
| `altimeter` | `track`, `ground`, `halfAnglesDeg`, `mode`, `other`, `gateM` | Simulated radar altimeter readings over terrain and their disagreement with a second source |
| `camera` | `aglM`, `focalMm`, sensor size and pixels, `speedMps`, `exposureS`, `frameHz` | Footprint, ground sample distance, motion blur and forward overlap |

`node api/cli.cjs` and `GET /v1` return the same list with a description of every input. Treat that output as the reference. This table is a summary.

## Flight timing and controls

The point-mass solver integrates in steps of up to 20 ms. Set `duration` in seconds, greater than zero and at most 600. Use `sample_hz` of 1, 2, 5, 10, 25 or 50 for the output cadence. The first row is the initial state. The final row is the requested end or an earlier stop, even between scheduled samples. Integrate using actual row times because the last interval can be shorter. For ground contact the solver refines the crossing within the step. At or below the ground on entry, the simulation stops at time zero.

`duration_s` is the final timestamp. Summary extrema include every integration endpoint. A short transient can appear in the summary even if a low-rate export misses its peak. Set `rows_out` to false to suppress rows without changing the summary or sample count.

For `maneuver: "controls"`, provide 1 to 1,000 commands. Each needs a nonnegative elapsed time `t` in seconds, bank from -65° to 65°, angle of attack `alpha` from -7° to 23° and `throttle` from 0 to 1. Times must strictly increase. The aircraft holds initial trim before the first command and follows each command until the next one, subject to actuator rates. A command outside the run has no effect. The automatic banked turn uses a signed `bank_deg` in the same bank range and reduces the requested amplitude near stall.

```bash
echo '{"duration":2.8,"sample_hz":1,"maneuver":"controls","controls":[{"t":1.25,"bank":12,"alpha":3,"throttle":0.6}]}' | node api/cli.cjs simulate -
```

This returns rows at 0, 1, 2 and 2.8 s. The bank command starts at 1.25 s.

## Examples

The bus margin study from the README, in one call:

```bash
echo '{"bus":{"limit":2.2},"rows_out":false}' | node api/cli.cjs bus -
```

It returns 199 flagged frames out of 601, first at 13.2 s. A test in `tests/api.test.cjs` holds those numbers so the API and the browser app cannot drift apart unnoticed.

A formula over a heavier aircraft:

```bash
echo '{"aircraft":{"mass":1000},"script":"kmh = v * 3.6\nlift_kn = lift / 1000","rows_out":false}' | node api/cli.cjs worksheet -
```

A voltage divider at DC:

```bash
echo '{"net":"V1 in 0 10\nR1 in out 1k\nR2 out 0 1k","analysis":"dc"}' | node api/cli.cjs circuit -
```

A diode operating point. The netlist accepts `D1 anode cathode IS=amps N=coefficient RS=ohms`, solved by Newton-Raphson. The result is 0.6928878 V across the diode at 4.307112 mA. A step that does not converge returns an error, not numbers:

```bash
echo '{"net":"V1 in 0 5\nR1 in a 1k\nD1 a 0 IS=1e-14 N=1","analysis":"dc"}' | node api/cli.cjs circuit -
```

Parts, rating check, KiCad netlist and bill of materials for a rectifier. The parts are generic classes, not qualified components, and KiCad itself was not part of the tests (see [Benchmarks](BENCHMARKS.md#electrical-cad-export)):

```bash
echo '{"net":"V1 in 0 SIN 10 50\nD1 in out IS=2.52e-9 N=1.752 // part=1N4148\nC1 out 0 100u\nR1 out 0 1k","duration":0.1,"steps":2000}' | node api/cli.cjs ecad -
```

A recording:

```bash
node api/cli.cjs log example.csv
```

For HTTP, set `FT_HEADER` to the path printed at startup. The file contains the complete authorization header.

```bash
export FT_HEADER="/path/from/terminal/api-header.txt"
curl -s -H "@$FT_HEADER" http://127.0.0.1:8787/v1
curl -s -H "@$FT_HEADER" -X POST http://127.0.0.1:8787/v1/bus -H 'content-type: application/json' -d '{"bus":{"limit":2.4},"rows_out":false}'
```

From Python, with the server running:

```python
import json, os, urllib.request
from pathlib import Path
auth = Path(os.environ["FT_HEADER"]).read_text().strip().split(": ", 1)[1]
req = urllib.request.Request(
    "http://127.0.0.1:8787/v1/simulate",
    data=json.dumps({"duration": 30, "rows_out": False}).encode(),
    headers={"content-type": "application/json", "Authorization": auth},
)
print(json.load(urllib.request.urlopen(req))["summary"])
```

## Errors and limits

The command line exits with status 1 on invalid input and prints a local diagnostic. HTTP errors return `error`, a stable `code` and a `requestId`. Set `FLIGHTTRACE_DIAGNOSTICS=1` to log these IDs, status numbers and codes locally. The server leaves out submitted content, stack traces and native tool output.

| HTTP status | Meaning |
| --- | --- |
| 400 | Check JSON and command inputs |
| 401, 403 | Missing or expired launch credential, unsupported host or browser request |
| 404, 405, 415 | Unknown command, wrong method or unsupported content type |
| 413 | Input, estimated workload or output too large |
| 429 | Queue full. Respect the Retry-After header |
| 503, 504 | Worker failure or time limit. Reduce the workload before retrying |

## Server safety

- Keep the listener on `127.0.0.1` and off public proxies. Every request requires the private header, including the catalogue. The API accepts native clients only. Requests with Origin or Sec-Fetch-Site headers are rejected.
- The server admits two running jobs and two waiting jobs. Commands run in disposable threads with V8 heap limits, an 8-second sampled CPU budget and a 12-second wall limit. Older Node versions use an 8-second wall limit. Worker limits do not cap all process memory. Use the CLI on trusted inputs for larger studies.
- Body limits are 8 MiB for most commands and 32 MiB for log, scan, diagnose and mask. Results are capped at 16 MiB. Use `rows_out: false` for summaries. Rows are limited to 100,000, 128 channels per row and 1.2 million total fields. Tolerance sweeps have an additional 250,000-step estimate limit.
- The header file is removed on normal process exit. A forced shutdown may leave an obsolete file. Limit access to the account running the server. The HTTP and Studio pairing credentials are separate.
- Worksheet C++ export accepts up to 128 unique ASCII channel identifiers of 1 to 64 letters, digits and underscores, starting with a letter or underscore. Use `cpp_inputs` to map generated parameter IDs in `cpp_header` back to channel names.

## Using it from an AI agent

Point the agent at `skills/flighttrace/SKILL.md`. In Claude Code, copy or link the `skills/flighttrace` folder into `.claude/skills/`. Other agents can read the same file as plain instructions, or call `GET /v1` and build their tool list from the catalogue.

## What it does not do

- `simulate` uses a flat datum. Terrain, the 3D view and CAD mass properties from imported parts are browser features.
- The accessory loads in `bus` are assumed values. The servo load that follows bank angle is illustrative.
- `scan` reports statistical outliers. It does not diagnose faults. With fewer than about 12 time bins of history it evaluates nothing and says so in `note`.
- The review checks (`drag`, `mask`, `bay`, `radome`, `heights`, `altimeter`, `camera`) are single calculations with stated assumptions. None is validated against a test article. [Review checks](REVIEW-CHECKS.md) gives the equations, worked examples and limits of each.
- Results are simulations and post-flight statistics. They are not for operational decisions.

## Review a proposed change

Run `node api/cli.cjs review` or POST JSON to `http://127.0.0.1:8787/v1/review` from a native client. The server accepts loopback host names only and rejects requests with an Origin header. The web app runs the same module in the browser.

```json
{
  "request": "Set payload to 5 kg, R1 to 3 ohm",
  "limits": {"peakA": 5.5, "travelMm": 60, "atMs": 100}
}
```

By default the baseline is the Motorized slide. Pass the complete Bench configuration in `base` to replace it. Supported absolute edits include mass (kg or g), damping (N s/m), spring stiffness (N/m), resistor values (ohms) and voltage magnitudes (V). No circuit topology changes are accepted. The controller changes only through the gains form described below. The optional on-device browser interpreter can translate other phrasing into this restricted grammar. Review the interpreted edits before applying.

Travel is signed position interpolated at the check time. Peak current is the largest absolute sampled motor current. Energy is the signed net energy from all sources over the complete run. Limits are inclusive. A second simulation doubles the step count up to 10,000 steps. Each result also carries `extrapolated`, the first order estimate 2 x refined - nominal for peak current, travel, speed and temperature rise, with its own pass flag. A verdict that differs between the two runs or the estimate is labeled step sensitive. Above 5,000 original steps the verdict is unconfirmed. Agreement at two resolutions cannot establish hardware performance.

Exported JSON contains both configurations, including controller source. Only share it with trusted recipients. Open review checks the baseline and recalculates the proposal locally. Undo lasts until the next applied proposal, a conflicting edit or page reload. The review acts on the Bench mass copy, leaving the CAD draft unchanged.

## Diagnostic evidence

Run `node api/cli.cjs diagnose flight.BIN minV=15.5 maxA=8` or use CSV, TSV, ULG or ULOG. Example thresholds are illustrative only. The loopback endpoint is POST /v1/diagnose. Supply one of csv, ulog_base64 or dataflash_base64. Add an optional compare object with the same input fields. The output includes stats, power, low, high, findings, anomalies, spectra, correlations and matched differences. The second recording minus the first defines bias. Matching uses elapsed time, not a common wall clock.

The review command accepts a relative payload change and an optional controller study.

```sh
echo '{"request":"Increase payload by 30%","tune":true}' | node api/cli.cjs review -
```

On the stock motorized slide, tune tests proportional gains 16, 24 and 32 crossed with velocity gains 2, 3 and 4. Candidates must pass at both resolutions and in the first order estimate. With the default 5.5 A limit a 30 percent payload increase returns an empty list, because the estimated peak current is 5.51 A. The returned list is ordered by nominal positive source energy. Apply a selected pair explicitly with a request such as `Increase payload by 30%, gains 24 4`. The solver accepts this controller syntax only for the default controller.

Additional limits include minSpeed in m/s at the check time, radiusMm for ideal torque and reflected inertia, usableWh for an equivalent repeated energy budget, heatCapacity in J/K and maxRise in K. Defaults are 0, 10, 50, 20 and 50 respectively. These are illustrative inputs. See [verification and limitations](BENCHMARKS.md).

## Atmosphere and diode studies

```sh
echo '{"altitude":35000,"speed":1750}' | node api/cli.cjs atmosphere -
```

Geometric altitude in metres and true airspeed in m/s give Mach 5.67630 and dynamic pressure 12959.51 Pa for this example. Density is kg/m³ and sound speed is m/s. See [assumptions](STUDIO.md#aircraft-references-and-world).

For circuit analysis, `D1 in out 1e-12` sets the anode, cathode and saturation current in amperes. The exponential model uses ideality 1 at 27 °C with bounded Newton iterations. Optional RS sets series resistance in ohms. Reverse breakdown and junction capacitance are excluded.

## Hardware and verification

```sh
node api/cli.cjs board
echo '{"pin":6,"on":7,"off":3}' | node api/cli.cjs board -
echo '{"kind":"beam","length":0.25,"depth":0.005,"width":0.025,"E":69000000000,"force":10}' | node api/cli.cjs study -
echo '{"kind":"channel","n":32}' | node api/cli.cjs study -
```

Board placement coordinates are in 0.635 mm grid units. The third entry is a quarter-turn count from zero to three. Study uses SI and returns the profile, computed and analytical values and relative error. See [hardware notes](HARDWARE.md).

## Fault isolation and test coverage

Use the same post-test functions as [Fault isolation](https://swort.org/diagnosis.html). These commands work locally. No hardware actions or signal streams are sent to SWORT.

```sh
echo '{"current":2.2871486,"total":80,"a":20,"b":60,"error":20,"minutes":{"pack":5,"path":8}}' | node api/cli.cjs isolation -
node api/cli.cjs isolation measurements.csv
node api/cli.cjs csia run.jsonl
node api/cli.cjs adapt run.scn
node api/cli.cjs coverage revisions.json
```

The first command scores observations for a pair of series-path models. Specify total series resistance and each harness contribution in mΩ, current in amperes and combined error in mV. Available inputs include `available.pack`, `available.path` (booleans) and `pathError` (mV, defaults to error). Expected bits per minute assumes equal priors and uniform bounded errors with a common width for both hypotheses at that point. It does not model transition costs or plan a sequence. Change setup times and bounds for your instrumentation.

For measured input use a CSV with **exactly** `t,current_a,bus_v,pack_v`. Use elapsed seconds, increasing timestamps and positive discharge current. Samples must describe the same branch and share a common clock. In JSON requests supply CSV text as `csv`. Here `error` bounds the complete measured differential including both instruments and model error. Explicitly supplying `jsonl` associates that log with the measurement clock. An earlier CSIA tick within 60 ms and a battery score at or above `floor` (default 0.7) are required. Health errors and absent health fields exclude evidence. Use `rowsOut:true` for row verdicts. Neither a score nor a plausible fit demonstrates independence or uniquely identifies the real fault.

For a revision comparison, pass the two exported report objects as `before` and `after`. The check recomputes coverage rather than trusting saved verdicts. It assumes user-declared tap availability. Compare the same failure pair at comparable loads before attributing any change to a design revision. Pinning does not change the project or certify the hardware.

### Replaying CSIA

Import a state log generated by a separate, authorized CSIA installation. FlightTrace reads timestamps, per-sensor trust, monitor health, levels and reported cause scores. It ignores all action fields. Use one monotonic session per file. The two tutorial inputs are invented locally for exploring the controls. They do not run CSIA or contain captured telemetry. Only an explicitly linked, user-imported log can participate in a measurement comparison.

See the [NASA electrical replay](NASA-ADAPT.md), [battery study](CELL-REPLAY.md), [approach replication](DASHLINK-REPLAY.md) and [working paper](ISOLATION-STUDY.md) for methods and evidence limits.
