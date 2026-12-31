# Review checks

A design review of a modified aircraft raised nine questions that FlightTrace could not answer. This page records what was added for each one, how it was checked, and what it still does not do.

Every check here is a small calculation with stated assumptions. None of them is validated against a test article. Treat a passing result as "no problem found by this model", and confirm anything that matters with a measurement.

The modules have no dependencies and load the same way in Node and in a browser. Each one returns `{ ok: false, reason }` on bad input.

## Status

| # | Gap | Added | Checked by | Still open |
| --- | --- | --- | --- | --- |
| 1 | No drag-area change for an added part | `drag-area.js`, command `drag` | Closed-form drag polar, 4 tests | Not wired into the XR panel |
| 2 | Sensor mask is a fixed angle, never recomputed for new geometry | `sensor-mask.js`, command `mask` | Analytic plate, brute force, a CAD export, 8 tests | Not wired into the Survey study |
| 3 | No turbulence model and no force report in Flow | `external-flow.js`, Flow panel | Unit tests, one browser test, OpenFOAM v2412 runs | Cube drag is 11% to 17% under the handbook value and depends on the mesh |
| 4 | No bay temperature estimate | `bay-thermal.js`, command `bay` | Hand calculations, 6 tests | No radiation, no hot spots, no transient |
| 5 | No radome wall calculator | `radome.js`, command `radome` | Exact slab identities, 6 tests | Flat uniform wall only |
| 6 | Nothing for shared errors between height sources | `height-sources.js`, command `heights` | Hand cases, 5 tests | Works only from causes you declare |
| 7 | No radar altimeter or camera model in Survey | `height-sensors.js`, commands `altimeter`, `camera` | Geometry cases, 7 tests | Not wired into the Survey study. Return mode is an assumption |
| 8 | No ASA or LW-ASA in the material list | `components.js` | Mass test | Values come from search summaries of maker pages, see below |
| 9 | `www.swort.org` and an unstyled Survey panel | Diagnosis only | Network checks, reading the live page | Both fixes are outside this repository |

Items 1, 2 and 7 concern studies whose code is not in this repository. The modules are written so those studies can call them, and the last section says how.

## Try them

```bash
node api/cli.cjs
```

```bash
echo '{"frequencyHz":[24.0e9,24.25e9],"permittivity":[2.6,3.0],"lossTangent":0.01,"angleDeg":[0,30],"thicknessM":0.0012,"minPrintableM":0.0012}' | node api/cli.cjs radome -
```

The first lists every command and its inputs. The second runs the radome example below.

## 1. Drag change from external parts

`DragArea.change(input)`, command `drag`.

Each added part contributes a drag area, either given directly or as frontal area times a drag coefficient. A part may name what it `covers`. The covered drag area is removed, so a fairing over a blunt object can lower the total.

- Parasite drag area before: `cd0 * S`. After: that plus the sum of `added - covered`.
- Drag at speed `V`: `q * CdA + k * W^2 / (q * S)` with `q = rho * V^2 / 2` and `k = 1 / (pi * e * AR)`.
- Power change: `deltaDrag * V / efficiency`.

Example. A fairing of 0.003 m² frontal area at Cd 0.1 covers a blunt part of 0.002 m² at Cd 1.0, on a 3 kg aircraft with 0.6 m² wing area, 2 m span and cd0 0.030 at 18 m/s:

| | Before | After |
| --- | --- | --- |
| Drag area | 0.0180 m² | 0.0163 m² |
| cd0 | 0.0300 | 0.0272 |
| Drag | 4.01 N | 3.67 N |
| Lift to drag at 18 m/s | 7.34 | 8.02 |

The change is -0.337 N, or -10.1 W of battery power at 60% propulsive efficiency.

Limits. The drag coefficients of the fairing and of the part it covers are inputs. This module does not predict them. Interference between the part and the airframe is not modelled, and the induced drag term is unchanged by the part.

## 2. Sensor view mask

`SensorMask.compute(input)`, `SensorMask.compare(input)`, `SensorMask.fromStl(data, scale)`, command `mask`.

Rays leave the sensor origin over a grid of azimuth and elevation. Each ray is tested against the triangles of every mesh with a bounding volume tree. The direction of a ray is

`d = cos(el) cos(az) forward + cos(el) sin(az) right + sin(el) (forward x right)`

In a forward, right, down body frame, positive elevation is down.

`compare` runs the view twice, without and with the meshes marked `added: true`, and reports the rays that the new parts block and that the airframe did not. `clearHalfAngleDeg` is the largest sampled azimuth, taken symmetrically about boresight, inside which no ray is blocked at any elevation. It is the number that corresponds to a fixed mask angle.

The command accepts each mesh as `points` and `index`, or as an STL file in `stl` (text) or `stl_base64`, with `scale` to convert to metres.

Checked against: a plate whose blocked directions follow from `tan(az)` and `tan(el) / cos(az)`, 600 random triangles compared ray by ray with the same triangles tested one at a time, and a solid extruded in CAD, exported as STL and read back.

Limits. A ray has no width. A real beam is wider, so a near miss here can still clip. Transparent covers, diffraction and multipath are not modelled. The result is only as good as the sensor origin and axes you give it.

## 3. Turbulent flow and force report

The Flow study writes an OpenFOAM case for one selected solid. Two things changed.

**Turbulence.** A turbulence intensity above zero switches the case from laminar to k-omega SST with wall functions. Free-stream values are `k = 1.5 (I U)^2` and `omega = k / (ratio * nu)`, with the eddy viscosity ratio fixed at 10 in the panel. The mesh still has no boundary layers.

**Forces.** The package now holds `system/forces`. After the solve, run

```bash
simpleFoam -postProcess -dict system/forces
```

It writes `postProcessing/forces/0/force.dat`. The **Read solver log or force.dat** button reads that file and reports drag, its pressure and viscous parts, drag area `2 Fx / (rho U^2)`, and how far drag moved between the last two saved times. The force report is kept out of `controlDict` on purpose. One OpenFOAM build tested here could not load any function object, and a failed report must not stop a solve.

**What was run.** A 100 mm cube at 10 m/s in air, Reynolds number 66,667, on OpenFOAM v2412 from conda-forge. `checkMesh` reported "Mesh OK" for both meshes.

| Model | Base cells per length | Cells | Iterations | Drag | Drag area | Cd on 0.01 m² |
| --- | --- | --- | --- | --- | --- | --- |
| k-omega SST, 1% intensity | 10 (default) | 133,571 | 261, converged | 0.534 N | 0.00872 m² | 0.87 |
| k-omega SST, 1% intensity | 12 | 443,411 | 500, the limit | 0.572 N | 0.00933 m² | 0.93 |
| Laminar | 10 (default) | 133,571 | 150, the limit | 0.546 N | 0.00892 m² | 0.89 |

In both k-omega SST runs the drag moved by less than 0.01% between the last two saved times. The laminar run was still moving by 0.6%.

The usual handbook figure for a cube with one face to the flow is about 1.05. The k-omega SST result is 17% below that on the default mesh and 11% below on the finer one, and the two meshes differ from each other by 7%. So the answer depends on the mesh and is not converged in resolution. Steady RANS with wall functions and no boundary layer cells is also known to do poorly on bluff bodies. Treat this as a working force report with an unvalidated drag number. Use it to compare two shapes on the same mesh settings, not as an absolute value.

The Ubuntu package of OpenFOAM 1912 meshed and solved the same cases, with drag within 0.1% of the v2412 result when its saved fields were post-processed by v2412. Its own force report could not be run, because that package fails on every function object, including on the unmodified case.

## 4. Bay temperature

`BayThermal.estimate(input)`, command `bay`.

A single well-mixed air node in steady state:

`rise = (power + solar) / (rho * cp * flow + U * A)`

- Vent term: outside air at ambient density passes through and leaves at bay temperature.
- Wall term: `U = 1 / (1/h_inside + thickness/conductivity + 1/h_outside)`.
- `h_outside` can be given, or taken from a flat plate in parallel flow at the stated airspeed and length: `Nu = 0.664 Re^0.5 Pr^(1/3)` below Re 5e5, and `(0.037 Re^0.8 - 871) Pr^(1/3)` above.
- Sunlit skin adds `U * A_sun * absorptivity * G / h_outside`.
- Each listed part sits at `air + power * thetaCA`.

Example. 12 W in a bay at 35 °C ambient, 0.5 L/s of vent air, 0.06 m² of 1.2 mm wall at 0.18 W/mK, 18 m/s over a 0.3 m skin, and a 4 W radio with 9 K/W from case to air, limit 70 °C:

| Case | Bay air | Radio case | Margin |
| --- | --- | --- | --- |
| Vented | 49.5 °C | 85.5 °C | -15.5 K |
| Sealed | 82.9 °C | 118.9 °C | -48.9 K |
| Sealed, 1000 W/m² on 0.03 m² | 97.8 °C | 133.8 °C | -63.8 K |

Checked against: the 1.76 W per CFM rule at sea level, a wall-only case that works out to exactly 50 K, a textbook laminar plate case of about 17.5 W/m²K, and the inverse scaling of vent cooling with air density.

Limits. No radiation, no stored heat, no local hot spots, no conduction through mounts. The vent flow is an input. If you do not know it, the sealed case is the safe one to read.

## 5. Radome wall

`Radome.wall(input)`, `Radome.halfWave(f, er, angle, order)`, `Radome.review(input)`, command `radome`.

Exact plane-wave transmission through one flat slab with complex permittivity `er (1 - j tan d)`, for TE and TM polarization at any incidence angle. `review` sweeps thickness and reports the windows where the worst loss over the stated frequency band, permittivity range and angle range stays under the limit. Given `minPrintableM`, it says whether the thin-wall window can be made at all.

Example. 24.0 to 24.25 GHz, permittivity 2.6 to 3.0, loss tangent 0.01, 0° to 30° incidence, limit 0.5 dB one way:

- The thin-wall window ends at 0.60 mm.
- A 1.2 mm wall loses up to 1.35 dB (TE, 30°, permittivity 3.0, 24.25 GHz).
- The next window runs from 3.40 mm to 4.14 mm, around the half-wave thickness of 3.71 mm. A 3.7 mm wall loses at most 0.27 dB.

So a 1.2 mm printing floor rules out the thin wall at this frequency, and the wall has to be about three times thicker to work. The same wall at GNSS L1 (1.575 GHz) is well inside the thin window.

The permittivity range in this example is an assumption for illustration. It is not a measured value for any filament.

Checked against: full transmission at a lossless half-wave wall, reflection `((er - 1) / (er + 1))^2` at a quarter wave, power balance at oblique incidence for both polarizations, zero TM reflection at the Brewster angle, and the phase delay of a matched wall.

Limits. A printed wall is not a uniform slab. Infill, ribs, layer lines, curvature, paint and moisture all move the result. Permittivity and loss tangent must be measured at the working frequency. Loss here is one way, and a radar sees it twice.

## 6. Height source common causes

`HeightSources.analyze(input)`, command `heights`.

You list each height source with the error causes it is exposed to. For each cause the module applies a steady bias of the stated size to every source that lists it, and works out what the estimator outputs and what a comparison between sources can see.

| Outcome | Meaning |
| --- | --- |
| `undetectable` | Every source moves together. No comparison sees it. The whole bias reaches the estimate. |
| `below gate` | Sources move apart by less than the gate. No flag is raised. |
| `majority affected` | A vote would side with the faulty majority and reject the healthy sources. |
| `ambiguous` | Half and half. Comparison alone cannot say which half is right. |
| `isolable` | A healthy majority outvotes the faulty sources. |

`defeatedBy` lists every cause whose whole bias still reaches the estimate. For the quietest affected and healthy pair, `flagProbability` is how often noise plus the bias crosses the gate, and `falseAlarmProbability` is how often noise alone does. When the two are close, that comparison cannot tell a fault from noise.

Example. LiDAR and radar altimeter both list the ground surface and their mounting, a barometer lists pressure effects, the gate is 0.3 m and the bias is 0.10 m:

- Two sources, mean: the ground-surface bias is `undetectable` and the estimate is wrong by the full 0.10 m.
- Three sources, median: the same bias is `below gate`, the median follows the two that agree, and the estimate is again wrong by 0.10 m. The only healthy comparison is against the barometer, which at 0.5 m noise trips the gate 56% of the time with the fault and 55% without it.

Limits. The module cannot find a dependency you did not declare. "No shared cause declared" is not evidence of independence, and the output says so. One cause is applied at a time, as a steady bias.

## 7. Radar altimeter and camera models

`HeightSensors.radar(input)`, `HeightSensors.disagreement(a, b, gateM)`, `HeightSensors.camera(input)`, `HeightSensors.grid(spec)`, commands `altimeter` and `camera`.

**Radar altimeter.** For each track point the beam is sampled as a level elliptical cone about the vertical, and each ray is marched down to the terrain. The reading is the nearest return, the mean return or the nadir range, plus a bias, seeded noise, dropout windows and range limits. Over terrain that rises beside the track, a nearest-return altimeter reads low while a narrow nadir sensor does not, and `disagreement` counts how often two series differ by more than a gate.

**Camera.** Pinhole footprint, ground sample distance, motion blur in pixels and forward overlap for a level camera over level ground.

Checked against: level ground in every mode, a terrain step where the nearest slant range is `hypot(24, 5)` m, repeatability from the seed, two sources with the same bias that agree while both are wrong, and hand-worked camera numbers.

Limits. Which return a real altimeter reports depends on its signal processing, so the mode is an assumption to confirm on a bench. The beam always points straight down. Roll and pitch do not tilt it. Terrain narrower than one sixty-fourth of the search distance can be missed.

## 8. Materials

`components.js` now lists two printed filaments.

| Material | Density | Basis |
| --- | --- | --- |
| ASA | 1070 kg/m³ | Unfoamed figure quoted for colorFabb LW-ASA. Other ASA sheets seen quote 1050 to 1080, and one maker lists 1130. |
| LW-ASA | 430 kg/m³ | Fully foamed figure quoted by colorFabb, printed at 40% flow. The stated range is 400 to 1070. |

These figures were taken from search results that quote the maker's product page and datasheet. The pages themselves could not be opened from the build environment, so check them against the current datasheet before relying on them.

LW-ASA density depends on nozzle temperature and flow. The listed value is the lightest case, and a part printed with less foaming can weigh up to 2.5 times more. The mass model multiplies solid volume by density, so a part printed as shells with infill weighs less than a solid one in any material. Weigh a printed coupon and enter the mass by hand when it matters.

## 9. Site items

**`www.swort.org`.** The name has no DNS record. `swort.org` resolves and `http://swort.org` redirects to HTTPS, but `www.swort.org` returns nothing from a resolver, which a proxy reports as a 502. Add a `www` record at the DNS provider and redirect it to the bare domain.

**Unstyled Survey panel.** The live Survey panel builds a shadow root and inserts its stylesheet link and its markup in the same step, then attaches the panel at once. On a first visit the markup paints before `survey.css` arrives. Later visits use the cached file, which is why it happened once. Keep the panel hidden until the link's `load` or `error` event, and preload the stylesheet from the page head.

## Wiring into the Studio

For the builds whose source is not in this repository. Each module registers one browser global.

| Module | Global | Suggested home |
| --- | --- | --- |
| `drag-area.js` | `DragArea` | XR revision panel, a table of external parts |
| `sensor-mask.js` | `SensorMask` | Survey study, where the mask angle is chosen |
| `bay-thermal.js` | `BayThermal` | Electronics workbench, next to the power budget |
| `radome.js` | `Radome` | CAD material panel for a selected cover part |
| `height-sources.js` | `HeightSources` | Fault isolation, as a page beside the power path |
| `height-sensors.js` | `HeightSensors` | Survey study, as extra sensors and a scenario |

1. **XR drag.** Let a revision carry a list of external parts. Pass the aircraft's `cd0`, area, span, mass and cruise speed to `DragArea.change` and use `after.cd0` as the revision's `cd0`. Show the change in drag and power. Check the lower bound on `cd0` in the XR engine, because a good fairing can push the value below it.
2. **Survey mask.** Load the registered aircraft mesh and the add-on part, mark the add-on `added: true`, and call `SensorMask.compare` with the sensor's mount position and axes. Use `clearHalfAngleAfterDeg` in place of the fixed mask angle. Better, use `rows[].blockedDeg` to drop returns in blocked directions, since a real obstruction is rarely symmetric.
3. **Flow.** Already in this repository's Flow panel. Port `external-flow.js` and the two new fields in `study-panel.js`.
4. **Bay.** Sum dissipation from the power budget, take ambient temperature and pressure from the atmosphere model at the flight altitude, and airspeed from the flight. Show the sealed case beside the vented one.
5. **Radome.** Offer the frequency band as a field with presets, take wall thickness from the selected part, and ask for a permittivity range. Show the windows and whether the current wall is inside one.
6. **Height sources.** Start from `HeightSources.typical` and let the engineer edit the cause lists. Show `defeatedBy` first.
7. **Survey sensors.** Sample `HeightSensors.radar` along the Survey track with the study's terrain function, compare it against the LiDAR height with `HeightSensors.disagreement`, and add a scenario where both share a bias so that agreement is shown not to mean correctness.
8. **Materials.** Add the two entries to the Studio material table and to the XR density table, with the note about foaming.
