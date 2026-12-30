# Reproduce the XR flight and design results

This check asks whether another installation can recover the same engineering outputs from a public aircraft, a short set of edits and independently rebuilt flight histories. It compares the complete values on each host before comparing compact digests across hosts. Flight, structural and hardware release remain on hold.

## Run the check

Use Node.js 24 at the repository root. Choose one command. The first reads an existing mirror of the public FlightTrace 92 site. The second makes six public HTTPS GET requests to swort.org.

~~~sh
FT93_PAGES=/absolute/path/to/pages92 node --test tests/xr93-hosted.test.cjs
FT93_LIVE=1 node --test tests/xr93-hosted.test.cjs
~~~

Ordinary local tests skip this network-dependent case. The existing Test FlightTrace job runs it on pushes to the release/flighttrace-93 branch and pull requests from that branch in this repository into main. Main pushes run it when the event lists the release files or names FlightTrace 93 in the commit title or message. Check the job log for **XR93 independent replay**. A skipped check provides no cross-host evidence.

The only external inputs are the public register and archive from data/ and four public JavaScript bundles from static/xr92/. The runner accepts exact byte counts and SHA-256 hashes before loading any fixture code. It refuses redirects and alternate remote hosts. The local mirror must match those same hashes. Changed assets, missing files, an unavailable site or an arithmetic discrepancy fail the selected run. A hash mismatch needs a separate review of the changed build.

## What is compared

1. A full recomputation uses the unmodified 92 numerical modules. The candidate uses a separate module tree with the release 93 design session and two source deltas from public-capture.json. The deltas add the same private property and geometry snapshots as the engineering edition, adapted to the published module names. Input and output hashes pin both edits. The solver formulas are unchanged. Both snapshot paths must be active.
2. A repaired Article 14 baseline contains 96 parts and 520,842 triangles. The sequence includes one translation per part, three section crossings, a return, changes to equipment, density and operating conditions, a rename, a restoration and a repeat. The reference independently rebuilds the model for each of the 111 cases. Each host compares all 11 output groups recursively, including field identities, array order and signed zero. It checks section receipts, lift and beam review status.
3. For P26 translated by +1 mm in Z, two gust histories each cover 1,200 steps of 10 ms from trim. The second applies a pitch and roll change beginning at step 1,029. Checkpoint replay must reintegrate exactly 200 steps for this edit. The direct path disables Continuum and integrates all 1,200 steps again. Every frame, trim value and flight metadata field must match.
4. Output fingerprints use sorted keys, ordered arrays, typed scalar values, binary64 bytes and SHA-256. The log includes the design sequence hash and both flight hashes. Each installation must match xr93-expected.json. Values in that file were obtained from the full reference calculation. Timings are excluded from the comparison.

The fixture uses private temporary directories that are deleted after the run. A child with an empty environment and Node's read-only file permission for that directory executes the pinned modules. No customer project, credential, private engineering archive or raw simulation output belongs in the repository or job log.

## Interpret results

Compare the fixture, candidate module and result hashes from independent runs. The GitHub run ID and commit identify the remote job. Two matching host logs establish reproducibility for those inputs and builds. They do not demonstrate interactive peer transport, execution on a Mac, physical fidelity or independent validation of the shared solver. Different CPU or runtime math can legitimately cause an exact comparison to fail.

The log records cumulative wall time inside the full build and solve and inside the candidate session across the design sequence. These diagnostic times omit fixture acquisition, opening sessions, result comparisons, digest creation and flight histories. The full path runs first per case. Runner contention and warm-up affect these figures. They do not establish a cold-start speedup or energy savings.
