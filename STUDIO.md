# SWORT FlightTrace | Simulator handbook

[Launch the simulator](https://andrefp-co.github.io/flighttrace/) · [Log analysis](https://andrefp-co.github.io/flighttrace/analyzer.html) · [Flight research](https://andrefp-co.github.io/flighttrace/research.html)

## A five-minute experiment

1. Start with Touring single. Press **+60 s**, then **Pin run**. Choose **Drag** in Telemetry.
2. Choose **Trade study**, vary span from 9 to 14 metres and calculate. Select a row to preview its shape in Design. **Apply & restart** commits the editor values to the simulator.
3. Press **+60 s** again. Compare the solid line against the dashed reference. Open **Performance** to compare lift-to-drag curves. See how holding root chord and taper constant also changes area.
4. Return to Chase, set a small bank and select **Bank trim**. Press **Fly**. Drag to orbit the aircraft. Watch the ground track from **Map**. Switch to **Forward** for a flight-path view.
5. Pause and use **Replay**. Scrub the timeline to examine earlier states. Fly or +60 s from a prior frame replaces the later trajectory. Export a project first to retain multiple branches.
6. Export telemetry and open it in **Log analysis**. Select **3D path** in the map header. Drag to rotate the local east, north and height axes. The orbit viewer requires overlapping horizontal position and height data and displays up to about 5,000 samples. It omits detected route breaks and uses equal horizontal and vertical scales.

## Controls and persistence

Space toggles flight. Left and right set bank. Up increases angle of attack, down decreases it. W and S change power. Targets persist after key release. T requests level trim for the current altitude and airspeed. Bank trim calculates a steady-turn target for the commanded bank. Neither corrects deviations in closed loop. Command rate limits are 38°/s for bank, 8°/s for angle of attack and 70 percentage points per second for power. Drag to orbit and scroll to zoom in Chase or Design. Double-click restores the view. Scroll in Map to change scale. The compass in Chase reads camera bearing. The numeric heading reads aircraft heading.

Changes to the editor are a preview. Apply restarts the trajectory. Preset selection and Reset also restart. **Pin run** keeps a reference in memory while changing aircraft. Only exported projects survive a reload. Project files contain sampled states, parameters and an optional pinned run. Reopening resumes at the last stored state. Playback uses recorded samples, while flying branches into the solver. The last partial 0.1 s of a paused run may be absent from exported samples.

| File | Contents |
| --- | --- |
| Project JSON | Version SWORT-1, applied inputs and state histories |
| Telemetry CSV | Elapsed time, geographic position, altitude, clearance, speed, attitude, commands realized, aerodynamic forces and coefficients |
| KML | Absolute-altitude trajectory for Google Earth |
| OBJ | Metre-scale concept surface with right, forward and up axes. Components overlap and the mesh is open |
| Performance CSV | Level-flight speed sweep in 1 m/s increments up to 110 m/s, excluding speeds below predicted stall |
| Trade study CSV | Eleven parameter sets, area, stall, peak L/D, required power fraction and trim feasibility |

## Mathematical scope

The coordinated three-degree-of-freedom point-mass model integrates east, north, altitude, true airspeed V, heading ψ and flight-path angle γ with explicit midpoint steps of 0.02 s. States are normally recorded at 10 Hz. Navigation uses SI units and a constant horizontal wind vector. Positive bank turns right. Positive wind components blow east and north. The plotted pitch is γ plus angle of attack.

- Planform area S = span × root chord × (1 + taper) / 2. Aspect ratio AR = span² / S. Sweep changes the rendered surface only.
- Density ρ = 1.225 (1 − 0.0000225577 h)^4.25588 kg/m³ for altitude h in metres. This dry tropospheric approximation ignores temperature deviations.
- Dynamic pressure q = ρV²/2. Lift L = q S CL. Drag D = q S CD. The linear CL is 0.2 + 2π α / (1 + 2/(e AR)) for α in radians. The drag polar is CD0 + CL²/(π e AR). Above peak lift, an illustrative exponential rolloff and extra drag replace the linear lift assumption. The post-stall response has no empirical calibration.
- Thrust T = 0.8 × shaft power in watts × throttle fraction / max(V, 15). Power is constant with altitude at a given setting. Propeller efficiency is assumed constant.
- Speed derivative = (T − D)/mass − g sin γ. Heading rate = L sin(bank)/(mass V cos γ). Flight-path rate = (L cos(bank)/mass − g cos γ)/V. Altitude rate = V sin γ. Gravity is 9.80665 m/s².
- Aerodynamic peak L/D is the unconstrained analytic polar maximum. The Performance graph samples the polar above stall. Estimated excess-power climb is (available propulsive power − D V)/weight. Negative results indicate insufficient power. These curves can include speeds outside trim authority. Trade study checks lift, power and the commanded angle range.
- Initial state is airborne in level trim. Ground contact, missing terrain, 30 elapsed minutes, altitude above 9,500 m, speed outside 15 to 120 m/s or absolute flight-path angle above 70° ends integration.

This is an educational concept simulator. It lacks six-axis rigid-body inertia, sideslip, control-surface dynamics, landing gear, weather, calibrated aircraft data and CFD. Do not use results for real flight planning, engineering release, certification, navigation or pilot training. The OBJ needs geometry repair and independent meshing before any CFD analysis. The research ranker was trained on a separate dataset and does not validate these synthetic runs.

## Terrain and numerical checks

The embedded Teton Range grid covers roughly 56.6 km per side. The 1,024 × 1,024 samples are from [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) in Terrarium format at zoom 11, x 392 through 395 and y 745 through 748. Decode red × 256 + green − 32768 for integer metres, omitting the fractional blue channel. The bundled PNG repacks nonnegative local heights into red and green. Shading, shadows and haze are generated locally. The renderer approximates Web Mercator scale at the grid center with a local tangent plane and bilinearly interpolates height. Elevations are bare earth and have limited resolution. The replay map in Log analysis is independent of this simulation region.

Mapzen. United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. [Provider credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

Run `node dynamics.test.cjs` from the repository. Tests cover force balance, straight travel, analytical turn rate and chord distance, wind, trim failures, model boundaries, lift rolloff and OBJ generation. These checks establish internal consistency only.

### Engineering references

- NASA Glenn [Lift equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/lift-equation/) and [induced drag](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/winglets/).
- MathWorks [Simulation Data Inspector](https://www.mathworks.com/help/simulink/inspect-and-analyze-simulation-results.html) informed the run comparison workflow.
- [X-Plane desktop manual](https://www.x-plane.com/files/manuals/X-Plane_10_Desktop_manual.pdf) informed the replay and view controls. The implementation and aircraft are original.
