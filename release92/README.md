# FlightTrace 92 · Verified XR revisions

[FlightTrace 92 on swort.org](https://swort.org/flighttrace-92) · [Benchmarks](VALIDATION.md) · [Energy](additions/docs/ENERGY-92.md) · [Flight exchange](additions/docs/FLIGHT-92.md) · [P82 derivation](additions/docs/CONTACT-92.md)

FlightTrace 92 includes a public XR route and a local engineering release for the 96-part XR-AHE-1 Article 14 aircraft. Use the same shape and loads on both computers, send a small control change, and check every recorded flight sample independently. The browser example currently runs version 91. The existing [Studio](https://swort.org/studio) retains Studio 99 and R23.

## Build a local copy

This repository contains the source changes, tests and instructions. The full assembly and executable dependencies stay in the private engineering archive. Use Python 3.11 or newer and native Node.js 24. Keep the trusted original FlightTrace-91-Engineering.zip outside the repository. The SHA-256 must be `428f8f9938743358b6285af3c1b71eedc30f541b0e657325f0215baeeb3d80a6`.

~~~sh
python3 -B release92/test-assemble.py
python3 -B release92/assemble.py ../FlightTrace-91-Engineering.zip ../FlightTrace-92
cd ../FlightTrace-92
node tools/lighting92.cjs --check
node --test --test-concurrency=2 tests/*92.test.cjs
node api/studio.cjs --offline
~~~

Open [the aircraft on loopback](http://127.0.0.1:8790/#xr14). A full package already includes the generated data and validation folder. Start at **START-HERE.md**. Optional mesh diagnostics need NumPy and SciPy. SymPy can check both rational endpoints independently.

## Review a change

1. Open **Review → Compare full rerun** on the unmodified assembly. The numerical audit compares 11 groups with a fresh calculation.
2. Move P26 by 1 mm in Z. The 350.5 mm section checker revisits 19,038 triangles and reuses 501,804. A cached slice says nothing about aerodynamic accuracy.
3. Choose **Bound P82** to enclose mean pad displacement. **Refine P82** tracks a different load and peak quantity. Both keep stress and flight on hold.
4. Make a flight branch and restore it in Studio, or use the [command-line exchange](additions/docs/FLIGHT-92.md) to verify a revision between installations. The receiving computer recomputes each flight from trim and can amortize one design check over a batch.
5. On a physical M2 run `node tools/mac92.cjs --measure`. It compares two workloads with the pinned 90 reference and saves raw measurements locally. Keep energy reports and invitations private.

## Source integrity

The assembler checks the base archive, reconstructs the version 90 test fixture before changing any files, checks each edited file, rebuilds display data from the original STL path and validates the resulting build stamp. It refuses an existing output folder. The new drawing data is disposable. A missing or mismatched file triggers ordinary shading. Edits still go through the geometric checks.

All three releases are engineering simulations. A numerical match does not validate the aircraft, the constitutive model or the loading conditions.
