# FlightTrace reference cases, version 77

The original MIT-licensed FlightTrace files are `drivers77.js`, `tools/drivers77.cjs`, `tests/drivers77.test.cjs` and `LICENSE`. The separate fixtures directory holds a readable copy of each fixed input and command list. The original driver uses its embedded copies. No project or aircraft files are required.

## Verify the included results

Use Node 24 from the extracted directory.

```sh
node verify.cjs
node --test tests/drivers77.test.cjs
node tools/drivers77.cjs avl --fixture
```

The case fingerprints cover the compact JSON serialization of the inputs and command list, and the version and numerical outputs. The verification script compares these with the included replay, checks the extracted inputs, then recalculates the assessments. A matched output can be a failed reference comparison.

## Repeat the native run

The January 1, 2027 Linux x86-64 replay used ngspice 44.2, OpenFOAM v1912 patch 200626, AVL 3.40, CalculiX 2.23 and KiCad CLI 10.0.8. Install these solvers separately and place ngspice, blockMesh, simpleFoam, avl, ccx and kicad-cli on PATH. Load the OpenFOAM environment. The original driver runs only the embedded examples in temporary directories.

```sh
node tools/drivers77.cjs all > repeat.json
node verify.cjs repeat.json
TEST_DRIVERS77=1 node --test tests/drivers77.test.cjs
```

The original all command exits 1 because AVL disagrees with the wind-tunnel slope data for all three aspect ratios. Four tests meet their targets. That failed comparison is preserved in results/replay.json. The verification script checks reproducibility, so its success does not certify agreement with the tunnel. Other versions or different floating-point output can produce a different fingerprint.

Inspect an individual case with `node tools/drivers77.cjs openfoam`. Other supported identifiers are ngspice, avl, calculix and kicad-cli. These cases test software outputs only. They cannot substantiate a flight release.
