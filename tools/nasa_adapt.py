"""Reproduce the FlightTrace NASA DXC'10 ADAPT-Lite anomaly timing benchmark.

Python 3.10+ standard library, Node 22+. See docs/NASA-ADAPT.md for definitions.
The detector sees only sensor data. The runner scores its output against the
scenario's faultInjection record after the detector finishes.
"""

import argparse
import hashlib
import json
import re
import statistics
import subprocess
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SETS = {
    "sample": (
        "DXC10_DPI-SampleData.zip",
        "2ddd1a11cbbc65ea7f591de2e93cdbd6828a727116f1181ebd3be75fc53cc03b",
        "https://web.archive.org/web/20210514030304id_/https://c3.nasa.gov/dashlink/static/media/dataset/",
        39,
    ),
    "competition": (
        "DXC10_DP1Comp20110401.zip",
        "3227d1c21d8afa88073ee47a2a71225bc8667e77d6685ebd07a1be7d42281e5a",
        "https://web.archive.org/web/20241217110710id_/https://c3.ndc.nasa.gov/dashlink/static/media/dataset/",
        152,
    ),
}

# Bounded chunks. No scenario names, outcomes, labels, or fault times are passed.
NODE = """
const detect = require('./adapt-monitor.js').analyze
const batch = JSON.parse(require('node:fs').readFileSync(0,'utf8'))
process.stdout.write(JSON.stringify(batch.map(rows=>({
  baseline:detect(rows,false).alarm, monitor:detect(rows,true)
}))))
"""
SENSORS = re.compile(r"sensors @(\d+) \{ (.*)\};")
ANNOTATION = re.compile(
    r"faultInjection @(\d+) isInjection = true, fault = \{ (\w+) = (\w+) \}"
)
VALUES = re.compile(r"(\w+) = ([^, }]+)")
OUTCOMES = ["timely", "late", "early", "misses", "falseAlarms", "quiet"]


def acquire(path, expected, source, fetch):
    if not path.exists() and fetch:
        with urllib.request.urlopen(source + path.name, timeout=120) as res:
            data = res.read(16_000_000)
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(f"Unexpected download for {path.name}")
        path.write_bytes(data)
    if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
        raise ValueError(f"Missing or incorrect {path}. See docs/NASA-ADAPT.md or use --fetch.")


def frames(lines):
    rows = []
    for line in lines:
        if not line.startswith("sensors "):
            continue
        stamp, payload = SENSORS.fullmatch(line).groups()
        row = {}
        for key, v in VALUES.findall(payload):
            row[key] = int(v == "true") if v in ("true", "false") else float(v)
        # Keep only synchronized complete 2 Hz frames, never forward-fill.
        if "E281" in row:
            row["t"] = int(stamp) / 1000
            rows.append(row)
    return rows


def truth(lines):
    marks = [line for line in lines if line.startswith("faultInjection")]
    if not marks:
        return None, None, None
    if len(marks) != 1:
        raise ValueError("Expected single-fault or nominal scenario")
    time, component, mode = ANNOTATION.match(marks[0]).groups()
    return int(time) / 1000, component, mode


def score(onset, alarm):
    if onset is None:
        return "quiet" if alarm is None else "falseAlarms"
    if alarm is None:
        return "misses"
    if alarm < onset:
        return "early"
    return "timely" if alarm <= onset + 10 else "late"


def summarize(rows, key):
    counts = {outcome: 0 for outcome in OUTCOMES}
    delays = []
    for row in rows:
        onset, alarm = row["onsetS"], row[key]
        outcome = score(onset, alarm)
        counts[outcome] += 1
        if outcome in ("timely", "late"):
            delays.append(round(alarm - onset, 3))
    counts["medianDelayS"] = round(statistics.median(delays), 4) if delays else None
    return counts


def run(archive):
    cases = []
    example = None
    aligned = 0
    paths = sorted(f for f in archive.namelist() if f.endswith(".scn"))
    for offset in range(0, len(paths), 10):
        batch = paths[offset : offset + 10]
        lines = [archive.read(f).decode("ascii").splitlines() for f in batch]
        observed = [frames(record) for record in lines]
        output = subprocess.run(
            ["node", "-e", NODE],
            input=json.dumps(observed, allow_nan=False),
            text=True,
            cwd=ROOT,
            capture_output=True,
        )
        if output.returncode:
            raise RuntimeError(output.stderr[-500:])
        for name, record, result in zip(batch, lines, json.loads(output.stdout), strict=True):
            onset, component, mode = truth(record)
            if onset is not None and onset < 15:
                raise ValueError("Fault is within the calibration interval")
            alarm = result["monitor"]["alarm"]
            raw = result["baseline"]
            observed_time = alarm["timeS"] if alarm else None
            identifier = name.split("_pb_")[0]
            aligned += result["monitor"]["aligned"]
            cases.append(dict(id=identifier, onsetS=onset, component=component, mode=mode,
                              monitor=observed_time, baseline=raw["timeS"] if raw else None))
            # First alphabetical alarmed faulty run, irrespective of its score.
            if example is None and onset is not None and alarm:
                example = dict(id=identifier, component=component, mode=mode, onsetS=onset,
                               alarmS=observed_time, channel=alarm["channel"],
                               timeline=[[t, round(s, 5)] for t, s in result["monitor"]["timeline"]])

    n_fault = sum(r["onsetS"] is not None for r in cases)
    summary = dict(runs=len(cases), faults=n_fault, nominal=len(cases)-n_fault,
                   aligned=aligned, monitor=summarize(cases, "monitor"),
                   baseline=summarize(cases, "baseline"), example=example)
    # Descriptive breakdown only. Neither labels nor horizon change decisions.
    summary["groups"] = {}
    injected = [r for r in cases if r["onsetS"] is not None]
    for family, drift in (("drift", True), ("other", False)):
        subset = [r for r in injected if ("Drift" in r["mode"]) == drift]
        summary["groups"][family] = {
            "faults": len(subset),
            "monitor": summarize(subset, "monitor"),
            "baseline": summarize(subset, "baseline"),
        }
    return summary, cases


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Directory containing both original ZIP files")
    parser.add_argument("--fetch", action="store_true", help="Retrieve missing pinned archive copies")
    parser.add_argument("--output", type=Path, help="Write compact JSON, otherwise print aggregate results")
    parser.add_argument("--cases", type=Path, help="Write per-scenario timings for local analysis")
    args = parser.parse_args()
    if args.fetch:
        args.directory.mkdir(exist_ok=True, parents=True)
    results, details = {}, {}
    for split, (filename, expected, source, count) in SETS.items():
        path = args.directory / filename
        acquire(path, expected, source, args.fetch)
        with zipfile.ZipFile(path) as archive:
            summary, cases = run(archive)
        if summary["runs"] != count:
            raise ValueError("Unexpected scenario count")
        results[split] = summary
        details[split] = cases
        print(split, json.dumps({k: v for k, v in summary.items() if k != "example"}))
    if args.output:
        args.output.write_text(json.dumps(results, separators=(",", ":"), allow_nan=False)+"\n")
    if args.cases:
        args.cases.write_text(json.dumps(details, indent=2)+"\n")


if __name__ == "__main__":
    main()
