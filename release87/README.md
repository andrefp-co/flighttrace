# Assemble FlightTrace 87 locally

The public checkout includes the section index, synthetic exercise, revision checker and engineering integration code. SWORT’s original engineering packages are separate inputs. Do not upload an assembled workspace, design or archive to this repository.

With Python 3.11+ and the original ZIPs, run this command from the checkout root. The last argument must be a new folder outside the checkout.

~~~sh
python3 release87/assemble.py /path/to/SWORT-86.6-Engineering.zip /path/to/FlightTrace-86.5-Continuum-Private.zip ../FlightTrace-87
cd ../FlightTrace-87
node api/studio.cjs --offline
~~~

The assembler checks both input file hashes before reading the archives. It copies the 86.6 base, applies the 86.5 Continuum modules listed in the manifest, adds the shared and new source files, and reconstructs modified files using local line ranges and the new 87 code. It checks the merged file digests and emits a local SHA256SUMS inventory. No original archive bytes are hosted here. A different ZIP, even one repacked from the same files, is rejected.

Use [the test guide](../docs/FLIGHTTRACE-87.md) to reproduce the engineering comparisons. The public exercise and tests run without the ZIPs.

The [XR browser study](../docs/XR-STUDY-87.md) documents an experimental `--studies` profile. It defers extra review work until the review is opened and exposes a separate batch API. It stays off by default. Inspect the assembler output for an unrecognized solver. Measure the resulting private build independently before release.
