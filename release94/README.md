# FlightTrace 94 · Continuum

[Open the live 93 editor](https://swort.org/flighttrace-93) · [Energy](additions/docs/ENERGY-94.md) · [Peer review](additions/docs/REVIEW-94.md) · [Adaptive analysis](additions/docs/ADAPTIVE-94.md)

This candidate targets a specific engineering task. Change one component in the 96-part XR-AHE-1, check every supported numeric output, then return to a previous design or share the change with another engineer. It preserves the existing workspace and controls.

| Improvement | What changes | Limit |
| --- | --- | --- |
| Automatic power budget | Pace CAD redraws using frame timing, interaction and available power hints | No estimate of joules from elapsed time |
| Incremental checks | Reuse verified geometry and beam results within their input scope. Skip drawing-only normal updates on eligible headless translations | A new design may incur extra checks. Invalid inputs or stale scope require new work |
| Direct collaboration | Transfer a compact revision over pinned TLS between paired installations | Matching source assets and explicit pairing required |
| Verified reopen | Restore an authenticated local review with source, build and input checks | An untrusted first admission still requires independent computation |
| Adaptive physics | Refine the mean displacement interval of the loaded patch on P82 under the specified distributed load | Model-specific enclosure. No aircraft strength or flight approval |

## Reproduce the public comparison

Use Node 24 and Python 3. Run in the repository root. The hosted test downloads the existing XR assets over HTTPS and checks the length and SHA-256 of each before loading it. Normal offline tests do not download the aircraft. For an offline copy set `FT94_PAGES` to the unpacked Pages directory in place of `FT94_LIVE`.

```sh
python3 -B release94/test-assemble.py
FT94_LIVE=1 FT94_MATRIX=1 node --test tests/xr94-hosted.test.cjs
```

For portable replay, build the pinned [scalar kernel](../release93/math) with the commands in the [workflow](../.github/workflows/xr94-portability.yml) and add `FT94_REPLAY_PROFILE=portable`. Native timing always uses the host math library. Portable replay separately checks the published reference signatures across hosts.

The matrix times eleven alternating sweeps in persistent sessions. It records each first observation, median, individual loss and tie, including geometry capture and review work. It checks the result and logical receipt after the timer. It excludes application launch, graphics and comparison overhead. Repeated medians include history hits. A win across all medians would not guarantee that every individual edit is faster.

## Reproduce the complete engineering build

Use the original FlightTrace 93 engineering archive listed in [assemble.py](assemble.py). The assembler validates the archive, original files and each edit. It never downloads design files or overwrites an existing output directory.

```sh
python3 -B release94/assemble.py /path/to/FlightTrace-93-Engineering.zip ../FlightTrace94
cd ../FlightTrace94
node validation94/verify-replay.cjs
node tools/pair94.cjs portable
node tools/adaptive94.cjs 37000
node tools/energy94.cjs --edits --check > edits.json
node tools/confirm94.cjs edits.json
```

Use the [energy guide](additions/docs/ENERGY-94.md) for a metered comparison. The two-process peer demonstration runs over loopback. Test independent workstations on your own network before drawing conclusions about transfer latency. The XR remains an engineering review model.
