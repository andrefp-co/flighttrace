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

The script checks the input hashes, reproduces the mesh and height edits, runs the four cases and writes `block_sst.json`. Positive X is downstream. At a density of 1.225 kg/m³, the dynamic pressure is 198.45 Pa. Divide the signed change in total X force by that pressure for the change in drag area.

| Geometry | Cells | Stop | X force (N) |
|---|---:|---|---:|
| 100 mm | 59,872 | Residual targets at 137 | 3.351390 |
| 80 mm | 59,196 | Residual targets at 130 | 2.753933 |
| 100 mm | 133,396 | Hold at 500 | 3.407462 |
| 100 mm | 249,448 | Hold at 500 | 3.475137 |

The coarse pair exercises the sign and magnitude of a change in drag area, −0.003011 m². Both finer baseline cases missed the SIMPLE residual targets. Their final forces differed by 1.986%. This value cannot bound the uncertainty of the modified geometry. Inspect local wall resolution, repeat refinement for both geometries and investigate the wake with a time-dependent solve before attributing design performance to this change.

The three `sst_*.dat` files are native force histories tagged by the exported collector. The browser test imports the coarse pair, saves the force review and checks that the 249,448-cell case is held even though its final force trend is smooth. These checks establish the behavior of the comparison tool. They provide no installed XR drag estimate or flight clearance.
