---
name: flighttrace
description: Run SWORT FlightTrace models without the browser. Use for light aircraft sizing and trim, point-mass flight simulation, accessory power bus margin, worksheet formulas over flight samples, netlist circuit solving, and reading or scanning CSV and PX4 ULog flight logs. Results are simulations or post-flight statistics, never operational guidance.
---

# FlightTrace skill

FlightTrace exposes its browser models as ten commands with JSON in and JSON out. Use the command line when you have a shell in a checkout of the repository. Use the HTTP server when you only have HTTP access to a machine that runs it.

## Setup

Requires Node.js 22 or newer and a checkout of `andrefp-co/flighttrace`. There are no packages to install.

```bash
node api/cli.cjs
```

That prints the live catalogue: every command, what it does and each input it reads. Read it first. It is the contract, and it is always current.

## Calling a command

Command line, input from a file, from standard input, or as `key=value` pairs:

```bash
node api/cli.cjs simulate
```

```bash
echo '{"bus":{"limit":2.2},"rows_out":false}' | node api/cli.cjs bus -
```

```bash
node api/cli.cjs log flight.csv
```

```bash
node api/cli.cjs scan flight.ulg "channel=Battery · V" threshold=6
```

HTTP, after `node api/server.cjs` (listens on `http://127.0.0.1:8787` only):

```bash
curl -s http://127.0.0.1:8787/v1
```

```bash
curl -s -X POST http://127.0.0.1:8787/v1/simulate -H 'content-type: application/json' -d '{"duration":60}'
```

In Node:

```js
const ft = require('./api/flighttrace.cjs')
const flight = ft.run('simulate', { duration: 60 })
```

Errors come back as `{ "error": "..." }` with a non-zero exit code or an HTTP 400. The message names the bad field or the script line.

## Commands

| Command | Use it to |
| --- | --- |
| `aircraft` | Check an aircraft definition. Returns wing area, aspect ratio, stall speed, level trim and peak lift to drag. `polar: true` adds the speed polar. |
| `simulate` | Fly a point-mass simulation: `level`, `banked-turn` or your own `controls` timeline. Returns sampled state and loads. |
| `bus` | Run the accessory power bus and its monitor script against a flight. Returns flagged frames, peak current and minimum bus voltage. |
| `worksheet` | Evaluate formulas on every flight sample. Returns statistics per output and, with `cpp: true`, a C++17 header. |
| `circuit` | Solve a netlist, transient or DC, with an optional motor load and controller script. |
| `ecad` | Pick generic library parts for a netlist, check their ratings against the solved run and return a KiCad netlist, a bill of materials and a SPICE deck. Parts are starting points, not qualified components. |
| `log` | Parse a CSV or PX4 ULog recording and summarize every channel. |
| `scan` | Scan one channel of a recording for statistical outliers. |

## Chaining

`bus` and `worksheet` accept either `rows` from an earlier `simulate` call or the simulate settings directly, so one call is usually enough:

```bash
echo '{"aircraft":{"mass":1000},"bus":{"limit":2.4},"rows_out":false}' | node api/cli.cjs bus -
```

To study a design change, call `aircraft` to confirm it trims, `simulate` to fly it, then `bus` or `worksheet` with the same aircraft. Pass `rows_out: false` unless you need per-sample data. A 60 second flight at 10 Hz is 601 rows.

For logs, call `log` first to get the exact channel names, then `scan` with one of them.

## Rules for reporting results

- Say that flight, bus and circuit results are simulated. The accessory loads are assumed values and the servo load that follows bank angle is illustrative.
- `simulate` flies over a flat datum. The browser app adds terrain. Do not describe terrain clearance from this command.
- A `scan` finding is a statistical outlier against recent history. It is not a diagnosed fault. If the result carries a `note` that nothing was evaluated, report that the scan could not run, not that the channel is clean.
- Quote numbers as returned. Do not infer component ratings, certification status or flight readiness.
- Do not use any output for operational or safety decisions.

## Limits

- `simulate`: up to 600 s, sample rates 1, 2, 5, 10, 25 or 50 Hz, up to 1000 control steps.
- `rows`: up to 100000 samples, each with a numeric `t`.
- HTTP bodies: up to 32 MB. The server keeps no state and writes no files.
- Worksheet and monitor scripts are one assignment per line. Functions and channel names are listed in `docs/STUDIO.md`.

## Compare an electromechanical design

Run `node api/cli.cjs review` for the default motorized slide comparison. For custom reviews use a JSON input containing request, limits and optionally a full base configuration. Follow docs/API.md. Report the exact baseline, changed fields, nominal and refined results, and failed margins. Do not claim validation against hardware. Keep proprietary configurations and logs local.

## Evidence and design review

Use `node api/cli.cjs diagnose flight.BIN` for selected DataFlash channels, PX4 ULog or time-series CSV. Use only recordings the user selected. Optional minV and maxA come from the user. Report missing measurements, integration coverage and skew. No threshold or anomaly result establishes safe operation. See docs/BENCHMARKS.md for the low onset recall.

Use `review` with a request such as “Increase payload by 30%” and optional tune set to true. Report assumptions, both resolutions and all failed checks. Keep proposals separate until accepted. See docs/API.md.
