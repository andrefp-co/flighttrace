# Paired grid check for the Flow export

Use only trusted local Flow case archives. The 114.6 fixture keeps the original bounding box, base cell counts, discretization and solver controls at each of three levels while changing the 200 × 200 mm block height from 100 mm to 80 mm. The moment reference follows the solid center. A mismatched control file stops the comparison. Older data in SST.md used a smaller outer box for the edit.

~~~sh
python3 -B matched_sst.py FlightTrace-SST.zip
python3 -B block_sst.py FlightTrace-SST.zip new-directory --extended
~~~

The matching test compares the source dictionaries and includes a deliberately different domain that must be rejected. Use serial OpenFOAM v1912 patch 200626 at 18 m/s, density 1.225 kg/m³ and 1% inlet turbulence. Retain the original SIMPLE stopping and force-spread tests. A solver stop alone does not establish spatial convergence.

| Level | Reference cells | Edited cells | Reference N | Edited N | Signed drag area change m² |
| --- | ---: | ---: | ---: | ---: | ---: |
| 6 | 59,872 | 59,622 | 3.358884 | 2.842517 | −0.0026020 |
| 8 | 133,396 | 131,780 | 3.413110 | 2.831034 | −0.0029331 |

The 80 mm forces differ by about 0.40%, yet the magnitude of the difference between the two shapes changes by 12.73%. These pairs are insufficient to claim a grid-independent effect. No level-10 edit is accepted here. The baseline level-10 result in SST-recovery.md applies only to the original geometry. The large wall-coordinate range on the edited meshes also requires review. A third accepted level, a consistent trend, wall-resolution and domain checks, and physical validation remain necessary.

These are two block shapes. They cannot provide drag credit to an aircraft or calibrate its cooling. See [NASA’s spatial convergence guidance](https://www.grc.nasa.gov/www/wind/valid/tutorial/spatconv.html).
