# Recovering a stalled fine-grid SST calculation

A small change in drag can coexist with a pressure residual above the stopping limit. Compare the saved force readings and the final pressure, velocity and turbulence residuals separately. Keep an unconverged result on hold.

## Reproduce the same-mesh continuation

Use a trusted OpenFOAM v1912 export and the standard case set in [SST.md](SST.md). In a completed block-run, the 249,448-cell baseline normally has snapshots every 50 steps. If the solver meets every criterion before reaching 650, there is no need for this recovery. Otherwise use an existing, fully written snapshot from the original case.

```sh
python3 continue_sst.py block-run/actual 650 block-recovery
```

The script checks the original inputs and mesh, then copies the same cell geometry and all six saved fields into a new sibling directory. Only their directory labels change. It uses pressure relaxation 0.25 and velocity relaxation 0.35 to damp a local velocity oscillation. The turbulence update remains at 0.5. A fresh set of at most 800 SIMPLE iterations uses binary field output at 50-step intervals. The original residual limits still apply to the new run. A successful mesh check, a solver stop, a direct residual check, wall diagnostics and three final positive-time drag samples spanning at most 1% are required.

The source case and its diagnostics remain unchanged. Record both sets of iterations. The new stop count starts from the saved field set. The 650-step checkpoint is a reproducibility reference, with no special physical meaning. A solver stop on a steady model cannot establish that the flow is steady or that the geometry is grid independent.

## Inspect the result

The file stats.json contains the measured residuals, pressure and viscous force components, sampled total force and wall y+. To create a tagged force file, run the trusted collector shipped with the source export from the new working directory. Its revised input manifest records the field hashes and continuation provenance. Verify that the force record, numerical settings and base resolution match before transferring a pair of geometry revisions. A single successful solve does not justify a design change.
