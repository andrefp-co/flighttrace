# XR first review in FlightTrace 88

The XR sample starts with 96 registered source parts. A private build can include 105 geometry records, one per source plus the nine independently checked repairs. Each record contains triangle integrals, covariance and projected section strips where relevant. A record carries the exact Float32 position digest, bounds and solver classification. The build tool also records the digest of the combined source loader and property solver with the generated constants removed.

The loader verifies the original archive, every STL and each repaired vertex stream before staging records. The property solver checks the embedded packet digest and exact part metadata. It hashes a private snapshot of the source vertices and compares the current vertex bytes against that snapshot when a record is used. A changed input takes the ordinary integration path. A damaged or missing optional packet falls back to numerical calculation. A failed original source or repair check continues to block loading.

The trusted boundary includes the local application and generator. The packet is an optimization. It cannot establish physical accuracy or independently validate its own derivation. The full comparison still computes geometry and numerical values from scratch. No saved aircraft result, electrical state, wing solve or flight history supplies a result.

## Build and verify locally

From the private 88 root with Node 24, run these commands before final packaging.

~~~sh
node tools/build-cold88.cjs --write
node tools/build-cold88.cjs --check
python3 tools/stamp-research.py
node --test tests/cold88.test.cjs tests/continuum-properties.cjs tests/xr87.test.cjs
node tools/cold88.cjs --rounds 12 --v87 ../FlightTrace-87
node tools/measure88.cjs
~~~

Use a separate unchanged 87 directory for the historical comparison. Without the last option the benchmark compares only 88 and its full control. The cold test rotates fresh processes. Each validates both the original design and a 1 mm P33 edit. It counts import, loading, decoding, integrity checks, geometry assembly and numerical review in the first-result timing. Only the 88 optimized path also pays for independent geometry verification. The separate 110-edit replay includes that verification and shares one source load between both methods. It excludes Node launch, browser layout, comparison and interprocess transfer. OS file caches may be warm. Report whole-launch and calculation-only results separately. Process CPU time is not energy consumption.

At runtime, inspect `R14Properties.cold88()` for the number of staged and consumed records. A fresh UI can inspect all raw and repaired parts, while a repaired-only numerical job normally consumes 96 of 105 records. `computeFresh` bypasses geometry reuse, and `R14Mesh.load(undefined, { precompute: false })` bypasses packet staging on a new load.

## Optional local STL copy

A private build stores a 26,051,714-byte sequential copy of the 96 source STLs under data/xr88.bin. It saves up to 96 decompression operations per local start at the cost of additional disk space and transient memory. The copy is loaded only in Node or through the same-origin loopback Studio. Pages uses the original archive. A full benchmark control runs without the copy.

The reader still validates the manifest, the original ZIP and the individual STL digests. Invalid parts are extracted directly from the original ZIP. A missing or truncated copy takes the same fallback. A missing or damaged archive stops startup. The copy, like the original engineering inputs, stays outside the public checkout and Pages manifest. Regenerate both the copy and the property records with the build command above.
