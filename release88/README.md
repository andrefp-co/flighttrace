# Assemble FlightTrace 88 locally

This release contains the 88 changes and verification tools. The aircraft, original Studio code and generated XR properties stay in your private workspace. Keep builds, seeds and archives out of this checkout.

## Build

Use Python 3.11+ and Node 22+ from the checkout root. Choose a **new** output folder outside both the checkout and the input tree.

```sh
python3 -B release88/assemble.py /path/to/FlightTrace-87 ../FlightTrace-88
```

The preferred input is the clean **87 site source** with the 86.6.1 updates. The alternative below starts with the original **87 engineering** package. It retains that package’s earlier website and account files. Both apply the same changes to the eight engineering and display scripts. A published Pages bundle or a newly repacked archive will fail the input check.

```sh
python3 -B release88/assemble.py /path/to/FlightTrace-87-Engineering.zip ../FlightTrace-88
```

The assembler verifies the tree or archive, checks the public files and applies local source ranges plus new code. It discards dependency directories, validation output folders and stale checksums. A local Node process regenerates the 105 XR descriptors and an optional 26 MB STL copy from the authenticated inputs. Remove data/xr88.bin from the assembled folder if you prefer lower storage usage. Studio will decompress the original STLs on startup. The complete regenerated properties module must match its reference digest. A Python script then updates the build identity, including the new geometry checker. The assembler writes a fresh `SHA256SUMS` and moves the finished tree into place. No network calls, account credentials or dependency downloads are required by the assembler.

## Check

From the public checkout, run the synthetic tests without engineering inputs.

```sh
python3 -B release88/test-assemble.py
node --test tests/geometry88.test.cjs
```

From the **private output**, verify the seed and compare the XR calculations with independent controls.

```sh
node tools/build-cold88.cjs --check
node --test tests/cold88.test.cjs tests/geometry88.test.cjs tests/xr-geometry88.test.cjs
```

See [cold-start controls](additions/docs/COLD-88.md) and [changed geometry and pressure](additions/docs/GEOMETRY-88.md) for the scope of each comparison. The optional pressure experiment uses NumPy and SciPy. The display comparison uses Playwright and Chromium. The Studio service and browser tests may need the dependencies specified by the original private workspace.

## Run the demonstration

Open [section-review.html](../section-review.html) from a local checkout. The synthetic example checks the section after each edit, then offers an optional complete re-slice. A local installation of Playwright Core can automate this check with `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/path/to/chromium node release88/check-demo.cjs`.

## Check the integrated system

From the assembled engineering folder, run `node api/studio.cjs --offline` with Node 24. Open the local XR example at `http://127.0.0.1:8790/#xr14`. In a fresh project, open Review, move P26 by 1 mm in Z in Design, and return to Review. Expect the revised 350.5 mm section to pass the independent check. The optional full comparison remains available. Use Flight → Setup → Display to choose the rendering rate.

Run `node tools/measure88.cjs` for 110 sequential edits compared field by field with a fresh rebuild. Run `node tools/cold88.cjs --rounds 12 --v87 /path/to/FlightTrace-87` to rotate separate fresh processes. The 88 fast path pays for the independent section check in both studies. The slower replay intentionally spends CPU on full controls and should be run separately from interactive work.

The 87 browser study uses a pinned copy of historical assets. It is a record of that build. Use the local 88 demo check and the private workspace tools for the new release.
