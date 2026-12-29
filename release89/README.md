# FlightTrace 89 · Engineering release

Build the local Studio from the previous private archive. This branch adds the code, inputs needed to reconstruct the changes and repeatable tests. The airframe and generated geometry stay on the owner's computer. The hosted app is unchanged.

## Rebuild locally

Use Python 3.11+ and Node.js 24 on a little-endian system. Start in the repository root. Choose a new directory outside this checkout.

~~~sh
python3 -B release89/assemble.py ../FlightTrace-88-Engineering.zip ../FlightTrace-89
cd ../FlightTrace-89
node api/studio.cjs --offline
~~~

Open [the XR project](http://127.0.0.1:8790/#xr14). In **Flight → Setup → Display**, leave **Automatic** selected. In **Review**, compare the current result to a full rerun, check volume, refine a section or exchange a receipt. The optional 2D refinement uses the local Python environment with NumPy and SciPy. No account, hosted solver, remote peer or subscription is needed.

The builder checks the archive SHA-256 before extraction, applies the reviewed source ranges in [merge.json](merge.json), then regenerates the indexed mesh, pinned startup records and solver identity. Generated hashes must match. Removing the optional index restores the full source path. Keep the archive and register available.

## Reproduce the results

Public checks need no XR files.

~~~sh
node --test tests/power89.test.cjs tests/volume89.test.cjs
python3 -B release89/test-assemble.py
~~~

Run the following separately from the newly built private directory. Keep intensive benchmarks off a hot laptop. The display and browser tests require Playwright and Chromium.

~~~sh
node --test --test-concurrency=1 tests/*89.test.cjs
node tools/pack89.cjs --check
node tools/build-cold88.cjs --check
node tools/cold89.cjs --rounds 12 --v88 ../FlightTrace-88
node tools/measure88.cjs
python3 -B compiler/test_adapt89.py
python3 -B tools/review89.py --section --mac
python3 -B tools/startup89.py --rounds 6
~~~

For a receipt transfer, use two trusted local builds with the same stamp. The following example uses separate processes. No project is overwritten.

~~~sh
node tools/peer89.cjs send --p26 > p26.json
node tools/peer89.cjs verify p26.json
~~~

The receiver validates the canonical change, rebuilds affected parts, reruns the 11 result groups as needed, checks the cut independently and compares an exact typed digest. Unsupported native geometry, joints, bore edits, oversized packets and result differences cause a hold. This path relies on locally trusted baseline data and code. A packet can reveal project edits. It provides neither authorship nor a proof of physical accuracy. Different math libraries can cause strict replay to fail.

## Evidence and limits

[Validation record](VALIDATION.md) · [Display and Mac controls](additions/docs/POWER-89.md) · [Exact volumes and outer grid](additions/docs/VOLUME-89.md) · [Adaptive section calculation](additions/docs/ADAPT-89.md)
