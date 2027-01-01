# Flow SST verification

The January 1, 2027 runs used serial OpenFOAM v1912 patch 200626 on Linux. The Debian Bookworm build provided force postprocessing. Load the OpenFOAM environment and run the scripts from this directory with Python 3.10 or later. Use a new output directory for each run.

## Wall shear comparison

Download the [Lee and Moser channel profile](https://turbulence.oden.utexas.edu/channel2015/data/LM_Channel_5200_mean_prof.dat) for the [2015 DNS study](https://doi.org/10.1017/jfm.2015.268). The script verifies its SHA-256.

```sh
python3 channel_sst.py channel-run LM_Channel_5200_mean_prof.dat
```

The half-channel has periodic streamwise boundaries, symmetry at the center, a no-slip wall and a prescribed bulk velocity. The SST runs on four wall-normal grids each took 5,000 steps. The finest run gave a mean velocity profile RMS difference of 1.527% of bulk velocity. The skin friction coefficient was 5.874% below the reference. Its magnitude changed 0.893% between the final two grids. See `channel_sst.json` for every grid, the residuals, the momentum balance and the stopping checks. The grid trend includes sensitivity to the wall functions. This test measures fully developed channel flow only.

## CAD export and load transfer

Start a mechanical project, add a default Block and open Flow. Export an SST case with the default block dimensions of 200 × 200 × 100 mm, ten base cells per part length and 18 m/s. Use a trusted local export. OpenFOAM can execute case directives.

```sh
python3 block_sst.py FlightTrace-SST.zip block-run
```

The standard repeat covers four cases. The baseline uses three mesh resolutions, with a height edit on the coarse mesh. Add `--extended` to also solve the edited geometry at the two finer resolutions. The input hashes, positive X direction, air density of 1.225 kg/m³ and 18 m/s inlet are fixed. The Reynolds number based on the 0.2 m length is 240,000. The original 100 mm and edited 80 mm heights represent test blocks. Divide the change in total X force by the dynamic pressure of 198.45 Pa for the signed drag-area change.

Both original finer meshes reached 500 iterations without satisfying the residual targets. The new SST export uses SIMPLE relaxation factors of 0.2 for pressure and 0.5 for velocity and turbulence. It allows up to 1,000 iterations. The first residual limits remain 1e−5 for pressure, 1e−6 for all velocity components and 1e−5 for k and ω. Each case must also pass the mesh check and have three final positive-time drag samples spanning at most 1% of the last sample. A small force change cannot override a missed solver stop.

| Height | Resolution | Cells | Steps | Largest initial p residual in final step | Largest U residual | Sampled drag spread | Final force | Verdict |
|---|---|---|---|---|---|---|---|---|
| 100 mm | 6 | 59,872 | 257 | 1.831040202e-06 | 9.785e-07 | 0.00097% | 3.358884 N | Pass |
| 80 mm | 6 | 59,196 | 245 | 1.492963958e-06 | 9.688e-07 | 0.00188% | 2.755381 N | Pass |
| 100 mm | 8 | 133,396 | 900 | 9.999976603e-06 | 9.819e-07 | 0.00010% | 3.413110 N | Pass |
| 100 mm | 10 | 249,448 | 650 | 4.268894060e-04 | 6.167e-06 | 0.00068% | 3.480131 N | Hold |

| Resolution | ΔCdA in m² |
|---|---|
| 6 | -0.00304108 |



The 249,448-cell row records an interrupted diagnostic checkpoint at 650. It has no successful SIMPLE stop. Its force spread is small despite an initial pressure residual more than forty times the target. Keep that result on hold.

The numerical stop and grid independence are separate questions. First-order convective fluxes, automatic local refinement, wall functions, no prism layers and a steady wake can all affect this result. The mesh family alone does not support an error bound. Before using these numbers as physical predictions, check wall treatment, add a larger domain and wake refinement, compare independent unsteady time averages, and obtain measured forces for the same geometries. None of these block studies establishes aircraft drag.

The original sst_*.dat files retain the two successful coarse runs and the failed fine-grid run as regression fixtures. The sst_pairs directory contains the three accepted tagged histories from this revision. Tagged files are checked for matching numerical settings and resolution before accepting a design change. Legacy pairs with no numerical fingerprint remain usable together. The reported changes are specific to these fixtures.

## Methods and scope

- [OpenFOAM under-relaxation](https://doc.openfoam.com/2212/tools/processing/numerics/solvers/under-relaxation/) describes limiting updates to stabilize steady iterations.
- [NASA iterative convergence](https://www.grc.nasa.gov/www/wind/valid/tutorial/iterconv.html) and [spatial convergence](https://www.grc.nasa.gov/www/wind/valid/tutorial/spatconv.html) motivate monitoring residuals, forces and mesh sensitivity separately.
- [Dicholkar and colleagues, Aerospace Science and Technology 161, 2025](https://doi.org/10.1016/j.ast.2025.110153) investigated a different residual stabilization method for bluff bodies. These calculations use the native SIMPLE relaxation controls.

## Follow-up on the finest grid

A [continuation and confirmation run](SST-recovery.md) subsequently met the original stopping criteria on the same 249,448 cells. Its 3.488401 N force is 2.206% above the 133,396-cell value. The initial failed checkpoint remains a regression case. No matched fine-grid force difference for both shapes is established.
