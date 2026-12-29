# FlightTrace 90 · Engineering release

[Validation record](VALIDATION.md) · [Apple Silicon](additions/docs/MAC-90.md) · [Solid mechanics](additions/docs/FEM-90.md) · [Workstation exchange](additions/docs/DIRECT-90.md)

This branch targets the original 96-part XR-AHE-1 Article 14 assembly. Its nine registered shell repairs produce 520,842 active triangles. The later Studio 98 and R23 projects are separate. The public tree carries source changes, tests and a deterministic local build recipe. The aircraft archive and the optional measurement files stay with the operator.

## Rebuild locally

Use a trusted checkout, Python 3.11 or later and native Node.js 24. Keep the original, unmodified engineering archive outside the checkout. Its SHA-256 digest must be `3ed008cc40be9d647e66a2b3ed14211278828bc0b9015be295653d80c10006d9`. The assembler checks the full archive, original and changed files, added files and the new numerical build ID. It rejects an existing output or a destination in the checkout. It makes no network requests.

~~~sh
python3 -B release90/test-assemble.py
python3 -B release90/assemble.py ../FlightTrace-89-Engineering.zip ../FlightTrace-90
cd ../FlightTrace-90
node api/studio.cjs --offline
~~~

Open [the XR workspace](http://127.0.0.1:8790/#xr14) on the machine running Studio. **Review** shows the work selected for each of the eleven fields. Use **Compare full rerun** to run the expensive control. **Check P82 bar** starts a dedicated worker. **Check 32 sections** uses the local loopback service. Closing the tab cancels the pending request. A serious or critical thermal report holds the survey. All controls remain for simulation and numerical review only.

## How the result is selected

- Calculate the mass properties from current geometry or consume a locally prepared model in the same Studio revision. Rebuild the flight summary from current mass and reusable wing data. Reconstruct dense station rows from the stored projection.
- For each of seven linked checks, invalidate the dependent fields by comparing the canonical parameter and upstream inputs. A six-entry per-engine history retains recent lift, beam and cruise results. Caller-visible mutable data is copied at the cache boundary.
- On a new load with the same operator, reconstruct each half-wing beam solution from the stored Cholesky factor, a new right-hand side and new stress recovery. The key includes material modulus, section dimensions and every span interval. Recheck lift and beam witnesses even on a cache hit. Reset after exceptions.
- In a checked section run, the independent verifier compares all current coordinate bytes to private prior positions. Only then can the producer apply replacements to its own assembly. It reconstructs the cut with a different edge walker. The verifier checks membership, order, dimensions and every output coordinate. Changes to plane, ordering or membership force a whole input update. The shared change detector is a common dependency. The full rerun remains a separate control.
- For bulk cuts, an integer span interval indexes each triangle into 32 ordered planes. The CPU verifies both interval boundaries and reconstructs endpoints in double precision. Metal accelerates classification only. A bad interval holds the survey. A missing hardware provider falls back to a checked CPU implementation.

## Mac measurement

Use **one** command on an idle, cool Apple Silicon machine after closing Studio.

~~~sh
node tools/mac90.cjs --measure
~~~

Only Apple's fixed powermetrics command requires administrator access. Do not launch Node as root. Energy is the integrated device-wide CPU and GPU estimate per verified review or survey. Compiler startup, screen, background separation and wall energy are outside the measurement. There is a CPU fallback for unavailable native tools. The energy policy retains Metal only after both paired survey comparisons save at least 5%. No M2 result is asserted in this release.

## Reproduction

~~~sh
node tools/mac90.cjs --check
node tools/compare90.cjs ../FlightTrace-89
node tools/cold90.cjs --rounds 9 --v89 ../FlightTrace-89
node tools/planes90.cjs
node tools/flight-replay87.cjs
node tools/fem90.cjs --field P82 8 1 | python3 -B tools/fem-reference90.py
node --test --test-concurrency=1 tests/*90.test.cjs
python3 -B tools/review90.py --mac --section
~~~

The paired version comparisons need the trusted extracted 89 tree beside 90. Browser tests require Playwright and Chromium. The optional section refinement requires NumPy and SciPy. The shader audit uses a desktop C++ compiler. The release archive adds a validation folder with run logs and a local report after deterministic assembly. Earlier validation folders belong to prior releases.
