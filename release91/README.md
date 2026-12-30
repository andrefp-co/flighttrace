# FlightTrace 91 · Local engineering release

[Open the live FlightTrace 91 example](https://swort.org/flighttrace-91) · [Validation record](VALIDATION.md) · [Timing data](results.json)

FlightTrace 91 lets an engineer review a change on the 96-part XR-AHE-1, inspect the mesh sensitivity of the P82 retaining bar and rewind a simulated flight to try another control input. A colleague can check a small revision file against an independent local copy of the model.

**Flight and structural release remain on hold.** The example uses the Article 14 assembly. The separate [Studio workspace](https://swort.org/studio) retains Studio 99 and R23. The live version runs the comparison and 32 sections in the browser. Its P82 refinement table is a saved study checked against the current geometry. Use the local version for a fresh refinement.

## Start with the engineering archive

Extract the complete 91 package, open Terminal in the FlightTrace-91 directory and run `node api/studio.cjs --offline` with native Node.js 24. Open [the local XR](http://127.0.0.1:8790/#xr14). Refinement needs Python 3.11 or newer with NumPy and SciPy. No cloud sign-in, relay or paid API is required.

| Try this | Inspect |
| --- | --- |
| Select **Review → Compare full rerun** | The actual wing outline at 350.5 mm, the count of reused triangles and a comparison of all 11 result groups |
| Choose **Refine P82** | [The four displacement estimates](additions/docs/MESH-91.md), independent force balance and the separate stress hold |
| Run a baseline in **Flight**, pause and rewind | [Fly from here](additions/docs/REPLAY-91.md), adjust the throttle and restore the original history |
| Move P26 by 1 mm along Z and select **Save receipt** | [Independent offline replay or pinned TLS delivery](additions/docs/DIRECT-91.md) to another matching installation |
| Select **Auto** in the pilot | Lower display work on Macs. [Measure CPU and GPU energy](additions/docs/ENERGY-91.md) on a physical Apple Silicon machine |

## Rebuild from the pinned base

The public repository contains a source delta, tests and timing records. The assembler uses the original FlightTrace-90-Engineering.zip outside this checkout. Its expected SHA-256 is `475fa28048f5ff9b5680567a2bffc34a6ea03b8a8bb5db34d0b1bf3120e576e1`. It checks the archive, changed inputs, patches, additions and regenerated build stamp, then writes a new directory. Keep private aircraft files and invitations out of Git.

~~~sh
python3 -B release91/test-assemble.py
python3 -B release91/assemble.py ../FlightTrace-90-Engineering.zip ../FlightTrace-91
cd ../FlightTrace-91
node tools/build-cold88.cjs --check
node --test --test-concurrency=1 tests/*91.test.cjs
node api/studio.cjs --offline
~~~

The complete archive adds a validation folder and updated file checksums to that source tree. Earlier validation folders document older builds. Read START-HERE.md for optional dependencies and test commands.
