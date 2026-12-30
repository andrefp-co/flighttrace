# FlightTrace 93 · Review a change to the XR

[Open production 92](https://swort.org/flighttrace-92) · [Check a second host](HOSTED.md) · [Measure energy](additions/docs/ENERGY-93.md) · [Reproduce the comparison](VALIDATION.md)

The 96-part XR-AHE-1 Article 14 assembly contains 520,842 triangles after nine verified repairs. Continuum 93 keeps the mass properties and section geometry of unchanged parts locally. The engineer sees the same Design → Review → Compare full rerun workflow. This branch leaves the main Studio and the deployed 92 example in place.

## Rebuild the engineering workspace

Use Node.js 24, Python 3.11 or newer and the original FlightTrace 92 engineering archive. Keep the archive and output outside this checkout. The public Pages upload is a separate artifact. Owners of the complete 93 engineering archive can start with the final command in their extracted directory.

~~~sh
python3 -B release93/test-assemble.py
python3 -B release93/assemble.py ../FlightTrace-92-Engineering.zip ../FlightTrace-93
cd ../FlightTrace-93
node --test --test-concurrency=1 tests/design93.test.cjs tests/energy93.test.cjs
node api/studio.cjs --offline
~~~

Open [the local aircraft](http://127.0.0.1:8790/#xr14) and select **Review → Compare full rerun**. The stock check covers 11,320 numbers. The assembler verifies the base, every change and the generated numerical build. The source archive digest is `f154c1c85327cc30823606378bb43fa1f2cf61ef841eb9e02830ad0038bd648a`.

## What changes on an edit

- The headless review accepts a parsed recipe for the registered aircraft. For each part it compares the complete normalized edit against two recent states, the initial one and the last successful one. The session owns the input data. It never exposes the captured position arrays.
- Studio uses its committed part geometry. It checks mutable input bytes before reusing descriptors. It takes geometry and property snapshots together during preflight once review is active. Review compares the reconstructed properties with the model shown in CAD. Merely opening Design starts no review.
- A change in equipment, airfoil or density passes through the assembly calculation even when every part descriptor is reusable. Native features and joints go through the existing whole-assembly route. The user can always request an independent full rebuild. An unsuccessful review clears the transient state.
- The tests cover a failed transaction, rollback, mutated vertices, signed zero, order changes, disabled reuse, corrupted evidence and sensor availability. The comparison keeps full precision, including array order and sign of zero. Timestamps and routing diagnostics are outside the physical output fields.

## Scope

The numerical path runs in ordinary JavaScript. The [energy tool](additions/docs/ENERGY-93.md) works offline and separates wall time, CPU time and measured energy. Sensor availability, operating system and chip affect what it can report. The handheld browser test uses a touch viewport.

**Flight release remains on hold.** Matching two calculations does not establish the airframe's physical strength, flight stability, propulsion margin or thermal safety. No private aircraft geometry, authentication material or machine-specific energy logs belong in this checkout.
