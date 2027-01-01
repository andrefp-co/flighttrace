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

## Reproduce the converged branch

The 249,448-cell baseline was still above the targets at the 650-step checkpoint. Its force looked stable. That original result remains held. The matched continuation provided a sequence of fields on exactly the same mesh. Use the following commands if the direct continuation needs stabilization. They require Python 3, NumPy and the same serial OpenFOAM v1912 environment. They read the continuation's binary outputs at steps 100, 150, 200, 250, 300, 350 and 400. A direct continuation that reaches a native stop before step 400 needs no acceleration. A direct continuation that exits on a hold can still supply a complete checkpoint history. Inspect the logs first.

```sh
OPENBLAS_NUM_THREADS=1 python3 accelerate_sst.py block-recovery block-stabilized
python3 confirm_sst.py block-stabilized block-confirm
```

For each of the four fields U, p, k and ω, calculate six successive changes in its cell values. Minimize the sum of squared norms of the weighted changes, scaling each field by its final change norm and applying a small diagonal regularization. The six coefficients must sum to one and their absolute values must sum to no more than four. Use them to combine the corresponding six later snapshots of velocity, pressure, k, ω, eddy viscosity and face flux into an initial state. Require finite fields and nonnegative turbulence quantities. The projection itself cannot pass a test. Only the subsequent native solver run can do that. This is an affine least-squares initializer, distinct from the modified Boostconv method discussed by [Dicholkar et al. (2025)](https://doi.org/10.1016/j.ast.2025.110153).

In the recorded study the native SIMPLE solver met the original limits after 7 more steps. Its largest initial residuals at that stop were 9.3851 × 10⁻⁶ for pressure, 9.6589 × 10⁻⁷ for velocity and 7.2017 × 10⁻⁷ for turbulence. The force was 3.4884011 N, with a final three-sample spread of 0.0000544%. The part wall y+ ranged from 34.87 to 278.54. The initial run, the direct continuation and this accelerated stage have separate histories. Their contributing iteration counts were 650, 400 and 7.

The confirmation run starts with the saved converged fields. It deliberately tightens the automatic stop settings by a factor of 100 so the simulation can continue. All 100 additional iterations stayed within the original limits. Final residuals were 1.7046 × 10⁻⁶ for pressure, 3.5908 × 10⁻⁷ for velocity and 1.6649 × 10⁻⁷ for turbulence. The stricter automatic stop was not reached in these 100 steps. Force varied by less than 0.00079%.

The accepted 249,448-cell result is 2.206% higher in drag than the 133,396-cell result. This difference includes sensitivity to the solver controls. It is not an uncertainty bound. The two finer results pass iterative criteria for the baseline block. There is no resolved fine-mesh pair for the height change, no installed XR force measurement, and no basis here to claim grid independence, a stable physical wake, or flight clearance. See [sst-recovery.json](sst-recovery.json) for the separate recovery evidence.
