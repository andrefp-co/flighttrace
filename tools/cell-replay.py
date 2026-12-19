"""Reproduce FlightTrace's eVTOL cell study. See docs/CELL-REPLAY.md.

Bills et al., eVTOL Battery Dataset v2 (CC BY 4.0), doi:10.1184/R1/14226830.v2.
Only aggregated results go in the application. Keep source CSVs outside it.
"""
import argparse
import hashlib
import json
from pathlib import Path
import statistics
import subprocess
import sys

import numpy as np
import pandas as pd


# Figshare v2 file IDs and digests pin both identity and content.
SOURCES = {
    "VAH01": (26855147, "596ab1e1e80eeac3509f789609f751527c2073a4310deec8274cbfaf4fef39c4"),
    "VAH02": (26855078, "63ae338dfa26bcde8b497b6511e4202396efe3de0dcdf9011af602b38307dbbe"),
    "VAH05": (26855114, "55f31eb9877a62e1e7da7aded95b76bc6ab4190fda2ae8e86b05e6a5a0ed2cb3"),
    "VAH06": (26855138, "1fc8df685aaa783b416286fb04bd0425bcb11d32b3a5d8f977e1f018543bf75d"),
    "VAH07": (26855069, "895bbfe543ac7ad1adb1eed4d03c392d0bc460d382acc6a40198c33149360223"),
    "VAH09": (26855105, "4bd91ff22fe8d417270455ca300dc03de83a061f3fef08cfd3f0ffbb942d8e26"),
    "VAH10": (26855099, "d6d2604ddbe2771cb8cecfa6be62c5fce6271b0ee9d02e8eeec92cf7985bc3cd"),
    "VAH11": (26855117, "03e6d90e11d20f1759f9dc7ea6922598cae078c5c556f9d6f7438f8f38e50c76"),
    "VAH12": (26855090, "783d39c0ced88d93c885e7b78d834a45e2cea121662ea24bb425b10c3ef7c041"),
    "VAH13": (26855252, "02e6ae71d83ae35a7a7059fa46ba322524178182ae8bed739ddf773b3821967b"),
    "VAH15": (26855075, "7c49b75c9f87bad48e172ebde9172a4649be7063705d2ddc32a629a697d6922e"),
    "VAH16": (26855126, "cef4d10ae9f4103379d5ec4f5c8c6541f9a4d647fc338f489a5deb6582679f4d"),
    "VAH17": (26855144, "a20cf42e2a58eed8dff3a1d54816012c043664dbf4cfdcee61bf86bd5048b4d8"),
    "VAH20": (26855120, "2ee40fb5654ccc3d8aaec3b7892a1c48d9fd6a3f435b8781e173668d42a1b3e5"),
    "VAH22": (26855072, "17c464c724b9a259566576ed6b6c8147425351802b6380d96df326c5e7955a1f"),
    "VAH23": (26855066, "3b08dbbd5403c379f9a557c66a5a84faeda35f7a39243de609c0e9fe39f1b608"),
    "VAH24": (26855129, "b89449330d73c876bbde158754f42e80cdc2bfa84cd90c6607e9352e230c8da5"),
    "VAH25": (26855102, "739fe3d4cac8993aec437cda08b941c217cffb118081da463c0b31d085c49412"),
    "VAH26": (26855258, "1e6ecd99821a1e110e67650b2c6475e3fcb4fac0e798842d1689d0fb4bd09c0c"),
    "VAH27": (26855141, "c9a2fcdb18a6265cd5b2e0ccba8afc7d5a4051e6bf56590340834df2304a137f"),
    "VAH28": (26855111, "64e6917005a6e769177089beaedd44a9a0f43339042fab5a23b58d5640c7aa28"),
    "VAH30": (26855096, "a37ed0e32a52aa165369b58a0cdad6155bf36f153e433b12f9a34b2b8bef07c8"),
}
OFFSET = 10.0
THRESHOLDS = (3, 5, 7)


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def source(directory, cell, download):
    fid, expected = SOURCES[cell]
    path = directory / f"{cell}.csv"
    if download and not path.exists():
        partial = path.with_suffix(".part")
        try:
            subprocess.run([
                "curl", "--fail", "--location", "--retry", "2", "--silent",
                "--show-error", "--proto", "=https", "--max-time", "300",
                f"https://ndownloader.figshare.com/files/{fid}", "-o", str(partial),
            ], check=True)
            if digest(partial) != expected:
                raise ValueError(f"Unexpected download for {cell}")
            partial.replace(path)
        finally:
            partial.unlink(missing_ok=True)
    if digest(path) != expected:
        raise ValueError(f"Input digest mismatch for {path}")
    return path


def steps(path):
    x = pd.read_csv(path, usecols=["time_s", "Ecell_V", "I_mA", "Ns"])
    x["amps"] = -x.I_mA / 1000
    x["W"] = x.amps * x.Ecell_V
    # Identify contiguous tester steps. The published cycle numbers can reset.
    first = x.Ns.ne(x.Ns.shift())
    gap = x.time_s.diff().fillna(0).mask((x.Ns == 4) & first, 0)
    x["bad"] = (
        ~gap.between(0, 12) | ~x.amps.between(0.1, 30)
        | ~x.Ecell_V.between(2, 4.5) | ~np.isfinite(x.time_s)
    )
    z = x.groupby(first.cumsum()).agg(
        step=("Ns", "first"), start=("time_s", "first"), end=("time_s", "last"),
        n=("Ns", "size"), bad=("bad", "sum"), I=("amps", "median"), P=("W", "median"),
    )
    seconds = z.end - z.start
    takeoff = (z.step == 4) & z.P.between(35, 60) & seconds.between(65, 85) & (z.n >= 7)
    cruise = (z.step == 5) & z.P.between(10, 20) & (z.n >= 35)
    cruise &= (seconds - seconds.round(-2)).abs() <= 10
    cruise &= seconds.round(-2).isin([400, 600, 800, 1000])
    landing = (z.step == 6) & z.P.between(35, 60) & seconds.between(95, 115) & (z.n >= 10)
    keep = (
        takeoff.shift(1, fill_value=False) & cruise & landing.shift(-1, fill_value=False)
        & (z.bad.rolling(3, center=True).sum() == 0)
    )
    low = z.I[keep].to_numpy()
    high = z.I.shift(-1)[keep].to_numpy()
    if not len(low):
        raise ValueError(f"No complete profiles in {path}")

    # Group labels start at one. Indexing the start array by the cruise label
    # gives the next group's first sample, the start of landing.
    targets = z.index[keep].to_numpy()
    starts = x.index[first].to_numpy()[targets]
    t = x.time_s.to_numpy()
    # Keep the search in the first eleven observations of the same step.
    land = starts[:, None] + np.arange(11)[None, :]
    land = np.minimum(land, starts[:, None] + z.n.loc[targets + 1].to_numpy()[:, None] - 1)
    select = np.argmin(abs(t[land] - t[starts, None] - 10), axis=1)
    end = land[np.arange(len(land)), select]
    prev = starts - 1
    amp = x.amps.to_numpy()
    v = x.Ecell_V.to_numpy()
    di = amp[end] - amp[prev]
    dv = 1000 * (v[prev] - v[end])
    ok = (abs(t[end] - t[starts] - 10) <= 0.25) & (t[starts] - t[prev] <= 0.25) & (di > 1)
    if ok.sum() < 11:
        raise ValueError(f"Insufficient steps to score {path}")
    return len(x), low, high, di[ok], dv[ok]


def compare(di, dv):
    """Predict a voltage drop given the measured change in current."""
    k = dv / di
    frozen = np.median(k[:5])
    previous = k[4:-1]
    rolling = np.median(np.lib.stride_tricks.sliding_window_view(k[:-1], 5), axis=1)
    return {
        name: round(float(np.mean(np.abs(dv[5:] - di[5:] * ref))), 9)
        for name, ref in [("fixed", frozen), ("rolling", rolling), ("prior", previous)]
    }


def perturbation_counts(k):
    """For every possible onset with 5 prior and 6 follow-up records, count
    positive residuals above a chosen threshold. Histories restart per window.
    The guarded reference accepts an observation only when below threshold.
    """
    windows = np.lib.stride_tricks.sliding_window_view(k, 11)
    observed = windows[:, 5:]
    cases = {
        "unmodified": observed,
        "oneProfile": observed + OFFSET * (np.arange(6) == 0),
        "persistent": observed + OFFSET,
        "ramp": observed + OFFSET * np.arange(1, 7) / 6,
    }
    counts = {}
    for threshold in THRESHOLDS:
        scenarios = {}
        for name, signal in cases.items():
            history = windows[:, :5].copy()
            guarded = history.copy()
            hits = {key: [] for key in ("fixed", "rolling", "prior", "guarded")}
            for value in signal.T:
                references = {
                    "fixed": np.median(k[:5]),
                    "rolling": np.median(history, axis=1),
                    "prior": history[:, -1],
                    "guarded": np.median(guarded, axis=1),
                }
                for key, ref in references.items():
                    hits[key].append(int(np.sum(value - ref > threshold)))
                history = np.column_stack((history[:, 1:], value))
                update = (value - references["guarded"]) <= threshold
                guarded[update] = np.column_stack((guarded[update, 1:], value[update]))
            scenarios[name] = hits
        counts[str(threshold)] = scenarios
    return counts


def study(directory, download):
    records = []
    counts = {}
    for cell in SOURCES:
        print(f"Scoring {cell}", file=sys.stderr)
        rows, low, high, di, dv = steps(source(directory, cell, download))
        hits = perturbation_counts(dv / di)
        for threshold, scenarios in hits.items():
            for name, refs in scenarios.items():
                target = counts.setdefault(threshold, {}).setdefault(name, {})
                for ref, values in refs.items():
                    total = target.setdefault(ref, [0] * 6)
                    target[ref] = [a + b for a, b in zip(total, values)]
        records.append({
            "id": cell, "rows": rows, "profiles": len(low), "scored": len(di) - 5,
            "maeMv": compare(di, dv),
            "cruiseA": round(float(np.median(low)), 9),
            "landingA": round(float(np.median(high)), 9),
            "currentRatio": round(float(np.median(high / low)), 9),
            "rampSixthAt5Mohm": {
                key: values[-1] for key, values in hits["5"]["ramp"].items()
            },
        })

    def median(key):
        return round(statistics.median(key(r) for r in records), 6)

    return {
        "source": {
            "name": "Bills et al., eVTOL Battery Dataset v2", "license": "CC BY 4.0",
            "doi": "10.1184/R1/14226830.v2", "type": "Laboratory discharge profiles",
        },
        "summary": {
            "cells": len(records),
            **{key: sum(r[key] for r in records) for key in ("rows", "profiles", "scored")},
            "medianMaeMv": {
                key: median(lambda r: r["maeMv"][key]) for key in ("fixed", "rolling", "prior")
            },
            "medianCurrentRatio": median(lambda r: r["currentRatio"]),
            "medianCruiseA": median(lambda r: r["cruiseA"]),
            "medianLandingA": median(lambda r: r["landingA"]),
        },
        "perturbation": {
            "syntheticOffsetMohm": OFFSET,
            "windows": sum(r["scored"] - 5 for r in records),
            "positiveResidualsByThresholdMohm": counts,
            "medianCellRampSixthFractionAt5Mohm": {
                key: median(lambda r: r["rampSixthAt5Mohm"][key] / (r["scored"] - 5))
                for key in ("fixed", "rolling", "prior", "guarded")
            },
        },
        "cells": records,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="external directory of VAH*.csv files")
    parser.add_argument("--download", action="store_true", help="download missing source CSVs")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    if args.directory.resolve().is_relative_to(root):
        parser.error("Choose a directory outside the FlightTrace source tree.")
    if args.download:
        args.directory.mkdir(parents=True, exist_ok=True)
    print(json.dumps(study(args.directory, args.download), indent=2, allow_nan=False))
