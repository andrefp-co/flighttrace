# Reproduce the XR flight and design results

This check asks whether another installation can recover the same engineering outputs from a public aircraft, a short set of edits and independently rebuilt flight histories. It compares the complete values on each host before comparing compact digests across hosts. Flight, structural and hardware release remain on hold.

## Run the check

Use Node.js 24 at the repository root. Choose one command. The first reads an existing mirror of the public FlightTrace 92 site. The second makes six public HTTPS GET requests to swort.org.

~~~sh
FT93_PAGES=/absolute/path/to/pages92 node --test tests/xr93-hosted.test.cjs
FT93_LIVE=1 node --test tests/xr93-hosted.test.cjs
~~~

Ordinary local tests skip this network-dependent case. The existing Test FlightTrace job runs it on pushes to the release/flighttrace-93 branch and pull requests from that branch in this repository into main. Main pushes run it when the event lists the release files or names FlightTrace 93 in the commit title or message. Check the job log for **XR93 independent replay**. A skipped check provides no cross-host evidence.

The design and flight replay reads the public register and archive from data/ and four public JavaScript bundles from static/xr92/. The runner accepts exact byte counts and SHA-256 hashes before loading any fixture code. It refuses redirects and alternate remote hosts. The local mirror must match those same hashes. Changed assets, missing files, an unavailable site or an arithmetic discrepancy fail the selected run. A hash mismatch needs a separate review of the changed build.

## What is compared

1. A full recomputation uses the unmodified 92 numerical modules. The candidate uses a separate module tree with the release 93 design session and two source deltas from public-capture.json. The deltas add the same private property and geometry snapshots as the engineering edition, adapted to the published module names. Input and output hashes pin both edits. The solver formulas are unchanged. Both snapshot paths must be active.
2. A repaired Article 14 baseline contains 96 parts and 520,842 triangles. The sequence includes one translation per part, three section crossings, a return, changes to equipment, density and operating conditions, a rename, a restoration and a repeat. The reference independently rebuilds the model for each of the 111 cases. Each host compares all 11 output groups recursively, including field identities, array order and signed zero. It checks section receipts, lift and beam review status.
3. For P26 translated by +1 mm in Z, two gust histories each cover 1,200 steps of 10 ms from trim. The second applies a pitch and roll change beginning at step 1,029. Checkpoint replay must reintegrate exactly 200 steps for this edit. The direct path disables Continuum and integrates all 1,200 steps again. Every frame, trim value and flight metadata field must match.
4. Output fingerprints use sorted keys, ordered arrays, typed scalar values, binary64 bytes and SHA-256. The log includes the design sequence hash and both flight hashes. Each installation must match xr93-expected.json. Values in that file were obtained from the full reference calculation. Timings are excluded from the comparison.

The fixture uses private temporary directories that are deleted after the run. A child with an empty environment and Node's read-only file permission for that directory executes the pinned modules. No customer project, credential, private engineering archive or raw simulation output belongs in the repository or job log.

## Interpret results

Compare the fixture, candidate module and result hashes from independent runs. The GitHub run ID and commit identify the remote job. Two matching host logs establish reproducibility for those inputs and builds. They do not demonstrate interactive peer transport, execution on a Mac, physical fidelity or independent validation of the shared solver. Different CPU or runtime math can legitimately cause an exact comparison to fail.

The log records cumulative wall time inside the full build and solve and inside the candidate session across the design sequence. These diagnostic times omit fixture acquisition, opening sessions, result comparisons, digest creation and flight histories. The full path runs first per case. Runner contention and warm-up affect these figures. They do not establish a cold-start speedup or energy savings.

## Optional FlightTrace 90 and 93 edit comparison

The release branch's same-repository pull request into main runs a second check. To run it alone against a local mirror, use the following command. For an explicit live read, replace the FT93_PAGES assignment with FT93_LIVE=1. FT93_MATRIX=smoke limits a local check to one round.

~~~sh
FT93_PAGES=/absolute/path/to/pages92 FT93_MATRIX=1 node --test --test-name-pattern='XR93 edit matrix' tests/xr93-hosted.test.cjs
~~~

This check reads five additional pinned assets. FlightTrace 90 loads the original root r14-properties.js and its static/xr90/ mesh, checks and Studio bundles. Both engines get the same static/xr90/points-b498996a.bin dictionary and Article 14 archive. The 90 engine retains unchanged parts and performs incremental reviews. The 93 candidate must use both snapshots. Each keeps its own module tree, state and geometry. Every pair must agree on all design groups and the complete wing section receipt.

Eleven rounds repeat the 110 edits in order. Each round begins with an untimed stock review on both engines. The engine that runs first alternates by edit and round. The job log prints **XR93 matrix milliseconds** for the totals, then **XR93 median** for each label with both medians, individual losses and ties. A loss means 93 took longer. No speed threshold determines success. The sample timings include recipe validation, applying the edit, numerical review and independent section verification. They exclude downloads, opening sessions, stock reviews, cross-version comparisons and browser rendering. Other activity on a shared runner can affect timings. These measurements do not measure joules, thermal behavior or startup.

## Keep the arithmetic profile fixed when exchanging evidence

The native jobs use the operating system math library selected by Node. Both the reference and incremental runs agreed on each machine, yet Linux ARM flight hashes and Windows flight and design hashes differed from the Linux x64 record. A native receipt from one environment must remain on hold if it does not match the receiving environment.

Selecting the same V8 power option was insufficient on ARM. The portable check therefore supplies a hash-pinned scalar WebAssembly implementation of the elementary functions to **both** the full and captured replay. It has no host imports. The code builds with a pinned AssemblyScript toolchain. Acorn identifies exponentiation expressions so that the operator and explicit function calls agree. Integer witness powers retain exact BigInt arithmetic. A module-local Math binding leaves the rest of the process alone. The normal application files and native timing runs are unchanged.

The [portable reference](xr93-portable.json) comes from a full Linux x64 rebuild. Every field must match the independent full calculation on each host, and each resulting fingerprint must match this fixed reference. No rounding or tolerance is used. The original native Linux x64 job keeps its separate reference. Use the following commands from a trusted checkout.

~~~sh
cd release93/math
npm ci --ignore-scripts --no-audit --no-fund
node node_modules/assemblyscript/bin/asc.js kernel.ts --runtime stub --noAssert -O3 -o kernel.wasm
cd ../..
FT93_REPLAY_PROFILE=portable FT93_LIVE=1 node --test tests/xr93-hosted.test.cjs
~~~

The reference arithmetic can differ slightly from the native one. On the local Linux x64 run, eight design numbers changed, with the largest absolute numerical change in the power curve at 2.84 × 10⁻¹⁴ W. Across the two flight histories 28,683 numbers changed, with the largest absolute change in a yaw angle at 5.68 × 10⁻¹⁴ degrees. These observations are specific to this example. They are neither error bounds nor an instruction to accept any mismatched receipt. The portable check applies to this replay command only. It does not replace the browser engine or alter existing receipt formats.
