# SWORT FlightTrace | Simulator handbook

[Launch the simulator](https://andrefp-co.github.io/flighttrace/) · [Log analysis](https://andrefp-co.github.io/flighttrace/analyzer.html) · [Flight research](https://andrefp-co.github.io/flighttrace/research.html)

## A five-minute experiment

1. Select Touring single and restart to clear the sample turn. Press **+60 s**, then **Pin run**. Choose **Drag** in Telemetry.
2. Choose **Trade study**, vary span from 9 to 14 metres and calculate. Select a row to preview its shape in Design. **Apply & restart** commits the editor values to the simulator.
3. Press **+60 s** again. Compare the solid line against the dashed reference. Open **Performance** to compare lift-to-drag curves. See how holding root chord and taper constant also changes area.
4. Return to Chase, set a small bank and select **Bank trim**. Press **Fly**. Drag to orbit the aircraft. Watch the ground track from **Map**. Switch to **Forward** for a flight-path view.
5. Pause and use **Replay**. Scrub the timeline to examine earlier states. Fly or +60 s from a prior frame replaces the later trajectory. Export a project first to retain multiple branches.
6. Choose **Open run in Log analysis** in the Flight panel. Select **3D path** in the map header. Drag to rotate the local east, north and height axes. The orbit viewer requires overlapping horizontal position and height data and displays up to about 5,000 samples. It omits detected route breaks and uses equal horizontal and vertical scales.

## Controls and persistence

Space toggles flight. Left and right set bank. Up increases angle of attack, down decreases it. W and S change power. Targets persist after key release. T requests level trim for the current altitude and airspeed. Bank trim calculates a steady-turn target for the commanded bank. Neither corrects deviations in closed loop. Command rate limits are 38°/s for bank, 8°/s for angle of attack and 70 percentage points per second for power. Drag to orbit and scroll to zoom in Chase or Design. Double-click restores the view. Scroll in Map to change scale. The compass in Chase reads camera bearing. The numeric heading reads aircraft heading.

Changes to the editor are a preview. Apply restarts the trajectory. Preset selection and Reset also restart. **Pin run** keeps a reference in memory while changing aircraft. Browser autosave restores the latest local project. Project files contain sampled states, parameters and an optional pinned run. Reopening resumes at the last stored state. Playback uses recorded samples, while flying branches into the solver. The last partial 0.1 s of a paused run may be absent from exported samples.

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
- Thrust T = η(V) × shaft power in watts × throttle fraction / V. Full-throttle shaft power is the rated sea-level value times (σ − 0.117) / 0.883, with σ the density ratio. This is the Gagg and Farrar relation for a normally aspirated piston engine. The generic propeller curve interpolates efficiencies 0, 0.48, 0.69, 0.79, 0.8, 0.79, 0.62 and 0.30 at 0, 20, 35, 48, 56, 65, 95 and 140 m/s. The first segment gives finite static thrust. This illustrative envelope has no RPM, blade pitch or measured propeller map.
- Speed derivative = (T − D)/mass − g sin γ. Heading rate = L sin(bank)/(mass V cos γ). Flight-path rate = (L cos(bank)/mass − g cos γ)/V. Altitude rate = V sin γ. Gravity is 9.80665 m/s².
- Aerodynamic peak L/D is the unconstrained analytic polar maximum. The Performance graph samples the polar above stall. Estimated excess-power climb is (available propulsive power − D V)/weight. Negative results indicate insufficient power. These curves can include speeds outside trim authority. Trade study checks lift, power and the commanded angle range.
- Initial state is airborne in level trim. Ground contact, missing terrain, 30 elapsed minutes, altitude above 11,000 m, speed above 180 m/s or a nonfinite state ends integration. Steep excursions beyond 70° and speeds outside 15 to 120 m/s are outside the nominal envelope. Below 12 m/s the solver updates velocity components to avoid division by near-zero speed. Regional relief blends into the last 4.5 km of the local grid.

This is an educational concept simulator. It lacks six-axis rigid-body inertia, sideslip, control-surface dynamics, landing gear, weather, calibrated aircraft data and CFD. Do not use results for real flight planning, engineering release, certification, navigation or pilot training. The OBJ needs geometry repair and independent meshing before any CFD analysis. The research ranker was trained on a separate dataset and does not validate these synthetic runs.

## Terrain and numerical checks

The embedded Teton Range grid covers roughly 56.6 km per side. The 1,024 × 1,024 samples are from [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) in Terrarium format at zoom 11, x 392 through 395 and y 745 through 748. Decode red × 256 + green − 32768 for integer metres, omitting the fractional blue channel. The bundled PNG repacks nonnegative local heights into red and green. Shading, shadows and haze are generated locally. The renderer approximates Web Mercator scale at the grid center with a local tangent plane and bilinearly interpolates height. With a hardware WebGL 2 renderer the terrain is drawn as a mesh on the graphics card. Otherwise a software renderer draws it and lowers its resolution while the view is moving. Elevations are bare earth and have limited resolution. The replay map in Log analysis is independent of this simulation region.

Mapzen. United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey. [Provider credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).

Run `node tests/dynamics.test.cjs` from the repository. Tests cover force balance, straight travel, analytical turn rate and chord distance, wind, trim failures, model boundaries, lift rolloff and OBJ generation. These checks establish internal consistency only.

### Engineering references

- NASA Glenn [Lift equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/lift-equation/) and [induced drag](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/winglets/).
- MathWorks [Simulation Data Inspector](https://www.mathworks.com/help/simulink/inspect-and-analyze-simulation-results.html) informed the run comparison workflow.
- [X-Plane desktop manual](https://www.x-plane.com/files/manuals/X-Plane_10_Desktop_manual.pdf) informed the replay and view controls. The implementation and aircraft are original.

## Working across disciplines

The project name at the top is editable. **Open project** reads FlightTrace JSON, including earlier SWORT-1 exports. Autosave uses local storage. If storage is blocked, full or another tab changed the project, export JSON before leaving. The saved copy includes imported CAD geometry. The JSON stores the applied aircraft and trajectory separately from uncommitted editor inputs. The pinned run preserves flight measurements. Electrical calculations always use the active trajectory and current supply assumptions. The sample project is synthetic.

### CAD

The mesh has six visibility groups with an exploded inspection view. Use Top for a span dimension and export the editor's trapezoidal planform as millimetre DXF. The OBJ in the export menu uses the applied geometry, grouped by component. The profile has a polynomial thickness distribution and illustrative camber. Thickness, leading-edge sweep, dihedral and horizontal tail span change the surface geometry. The aerodynamic solver models area and aspect ratio changes from span, root chord and taper. It does not estimate stability derivatives from the mesh. The propeller rotation is illustrative. The shaded view uses a software depth buffer, interpolated highlights and a reflective canopy. CAD surfaces have no manufacturing tolerances or solid-model guarantees.

### Electrical and firmware

The DC model treats the battery as a selectable open-circuit voltage in series with a resistor. Series resistance R includes the pack and the round-trip harness. Loads in watts sum computer, sensors, radio, servo demand and [enabled board loads](HARDWARE.md#connect-a-subsystem). Servo demand is its configured peak times 0.15 + 0.85 × min(1, |bank in degrees| / 65). Input power P is load divided by fractional converter efficiency. The low-current solution is I = 2P / (V + sqrt(V² − 4RP)). Actual input voltage is V − IR. The diagram reports this converter input, while branch labels show the last requested loads. The CSV distinguishes pack terminal voltage, converter input voltage, I²R losses in the pack and wiring, converter loss, delivered power and unserved demand. Remaining capacity subtracts the previous sample current times elapsed hours. The model marks depleted charge or a negative discriminant offline. It omits transient responses, thermal limits, cell imbalance and hysteresis, propulsion power and aircraft feedback.

The monitor runs once per recorded frame. Edit its assignments and define a numeric warning flag. **Test monitor** re-evaluates the entire run. **C++ header** emits a C++17 function with the monitor's inputs and outputs in documented order. Structured source ZIP exports include a host check that compares C++ values with browser results within 1e-9 times the larger of one and the reference magnitude.

```sh
cd electrical
c++ -std=c++17 check.cpp -o check
./check
```

The header implements the monitor only. It includes no ADC drivers, scheduling, board support or device flashing. Treat the model outputs as engineering estimates and verify hardware separately.

### Code

The worksheet uses a bounded assignment language. Write one arithmetic expression per line. Use // for comments. Available functions include min, max, sin, cos, sqrt, log, abs, exp and pow. Comparisons produce zero or one. Up to 24 derived channels may reference earlier results. Scripts are parsed locally without evaluating arbitrary JavaScript. Save and open .ft files from Code. Ctrl or Command + Enter runs the worksheet.

For real CSV and ULog inputs up to 32 MB, use **Code → Open CSV or PX4 ULog**. The first referenced channel in signal-list order sets the sample grid. The grid is subsampled to at most 20,000 candidate times. Each of up to twelve channels must have a nearest reading within 125 ms. Unmatched times are excluded and the accepted count is reported. Curves can span gaps, so inspect original sample timing in Log analysis. External recordings stay separate from project exports. Reopen the same log to restore their channel mapping. The bundled PX4 excerpt is credited in [PX4-LICENSE.md](../PX4-LICENSE.md).

For regression checks run `node tests/compute.test.cjs` and `node tests/dynamics.test.cjs`. The example's 601 samples are generated with a 60-second bank profile with two opposing turns. It uses the applied aircraft's initial trim and caps requested bank at 28 degrees. It is a repeatable test case, not an operational flight procedure.

## Assembly editor

[Open CAD](https://andrefp-co.github.io/flighttrace/#cad). The assembly is a separate draft until **Test in flight** starts a new simulation. Switching to Flight by itself returns to the existing run. Choose **Use CAD & restart** to apply the draft from Flight. On the CAD canvas the wheel zooms toward the pointer. **Shift F** isolates the selected part and **F** returns to the full assembly. Use **From flight** to replace the draft with the current aircraft. **New** clears the assembly. **Touring** restores the six-part starter. Undo restores the previous design. Export project JSON before leaving the page.

### Build and edit

1. Choose New and add a fuselage, wing, stabilizer, fin, canopy and propeller, or start from a sketch. Library components start at their nominal assembly locations.
2. Click an object or a tree entry. Drag a surface to move it in the viewing plane. Drag the X, Y or Z labels to move along an axis. The axis selector constrains subsequent drags. A nearly end-on axis cannot be dragged. Rotate the view first or enter a value.
3. Drag the background to orbit, Shift-drag to pan, and scroll to zoom. Fit recenters the assembly. Explode is an inspection view. Return to Assemble to drag parts.
4. Edit translation in metres, sequential X/Y/Z rotations in degrees and local scale factors. Rotation and scaling pivot about the bounding-box center. Mirror reflects the selected part through X = 0. Duplicate first to keep the original. A hidden object still contributes to the flight model and exports.
5. Edit wing span, root, taper, sweep, dihedral and thickness per wing. For a fuselage, insert or remove elliptical sections, then edit Y station, half-width, half-height and vertical center. The surface loft connects successive sections. Custom lofts omit stock cowl details.
6. Use [Sketch or Revolve](PROFILES.md) on XY, XZ or YZ. Draw or import an outline, add through cuts, set signed depth, then edit the profile from Properties.
7. Set the component role and mass. Body contributes surface drag and mass. Detail contributes mass only. Wing supplies the main reference area. Tail supplies a horizontal trim surface. Fin is normally Body. Positions use right X, forward Y and up Z. The CG offset follows local Y through rotation and mirroring. Manual masses use the transformed bounds center. Linked materials use the local volume or skin centroid transformed about the original pivot. Starting component masses and offsets are assumptions.
8. Review the live measurements and choose **Test in flight**. The simulator loads the terrain, applies the current assembly and starts recording. If the reference slot is free, the previous trajectory is pinned for comparison. Otherwise you can cancel before replacing the active run. **Use CAD & restart** in Flight loads the draft paused. The Flight sidebar uses the assembly geometry until a preset replaces it. Return to CAD to modify shape.

If the flight check fails, the previous flight remains available. Finish any open sketch and check wing role, total mass, conditions and trim. Reference models without assigned masses can be viewed in World with prescribed motion. That preview cannot predict flight performance.

### STEP interchange

Import STEP accepts .stp and .step through [occt-import-js 0.0.23](https://github.com/kovacsv/occt-import-js), an Open Cascade WebAssembly importer. It tessellates in metres and preserves mesh coordinates. Each returned mesh becomes an independently editable component. Assembly constraints, original parametric history, materials and analytic B-rep editing are unavailable. This is a mesh workflow. Set axes, scale, roles and masses before testing. Imported parts default to zero mass and Body. The app does not identify aircraft parts automatically.

The worker runs locally. On a cache miss it tries a local package, then jsDelivr and unpkg for the version-pinned kernel. SHA-256 checks cover the JavaScript and WebAssembly before use. Model bytes never go to the CDN. Use HTTPS or localhost. For a local copy run these commands from the repository directory before opening http://localhost:8000/#cad.

```sh
npm install --no-save --ignore-scripts occt-import-js@0.0.23
python -m http.server 8000
```

The worker accepts files up to 24 MB and at most 40 bodies per import. Assemblies allow 48 components and 40,000 imported or extruded triangles in total. The worker times out after 90 seconds. Saved JSON retains tessellated parts. Original STEP source bytes are excluded. OBJ exports the current draft from CAD or the applied aircraft from the project export menu. DXF approximates each wing's projected outer outline in millimetres from strip samples. Slots, holes and disconnected regions within a mesh can be bridged in DXF. No manufacturing tolerances are implied.

### Geometry coupling

For CAD assemblies the model intersects projected triangles with 320 evenly spaced spanwise strips. Overlapping chord intervals are unioned in each strip. The integral estimates projected area and the area-weighted quarter-chord Y coordinate. Aspect ratio uses the full projected span squared divided by area. The same method is applied separately to horizontal tails. Very narrow features can be missed. The full span can overstate performance for disjoint wings.

Total mass is the sum of entered component masses. The longitudinal CG is their mass-weighted mean position. For a horizontal tail with resolvable area and lever arm the estimated tail lift fraction f is (CG − wing quarter chord) / (tail quarter chord − wing quarter chord). Positive lift acts upward. This assumes zero intrinsic pitching moment. The model rejects large trim fractions above 45% in magnitude and arms below 0.1 m. Without a resolved tail the model uses zero tail lift and provides no pitch balance assessment.

The induced coefficient factor becomes (1 − f)² / (π e AR) + f² S / (π × 0.8 × tail span²), dropping the last term without a tail. The model limits total lift using the wing coefficient limit divided by (1 − f) and a tail coefficient limit of 1.1 scaled by tail area and load fraction. A preliminary skin adjustment adds 0.0035 × (non-detail triangle surface area − 2S) / S to the entered zero-lift drag coefficient. Surfaces include internal overlaps and can be open. These are uncalibrated proxies. The flight model does not solve flow, six-axis stability, control authority, structural integrity or propulsion placement. A successful numerical run cannot establish airworthiness.

### Reproducible comparison

Start with Touring, 930 kg, 3,130 m MSL and 56 m/s. Select Wing, change Scale X to 1.2 and then Translation Y to −0.52 m. These are model outputs rounded for display.

| Applied geometry | Area (m²) | Span (m) | Estimated stall (m/s) | Trim power |
|---|---:|---:|---:|---:|
| Starter | 16.42 | 11.20 | 27.89 | 50.73% |
| Wider wing | 19.71 | 13.44 | 25.46 | 54.96% |
| Wider wing moved aft | 19.71 | 13.44 | 27.06 | 57.52% |

Run `node tests/assembly.test.cjs` for the numerical comparison, overlap, transform and invalid-input checks. The projected-area and trim tests establish internal consistency. They do not measure agreement with a real airframe.

## Circuit and motion bench

[Open Bench](https://andrefp-co.github.io/flighttrace/#bench). Try **Motorized slide** and press **Play**. Select a branch to probe its current, click the chart to scrub, or choose a signal from the probe menu. The carriage diagram scales to each run. Compare distances numerically.

1. In CAD, choose New, then add a cylinder, tube, block, hex bar, sketch extrusion or STEP body. Edit local dimensions in millimetres. Each mass is entered separately and stays fixed during scaling.
2. Choose **Use mass in Bench**. This copies the total assigned mass, including hidden parts. Transfer again after editing. Geometry, collisions and rotational inertia are outside this single-axis model.
3. Set up a circuit and select **Run transient**. Change one parameter at a time. The default 1.2 kg example travels about 178.44 mm in 1.5 s toward a 180 mm target. At equilibrium the spring needs a holding force. Try zero stiffness to see how the final position changes.
4. Export CSV or choose **Open in Code**. Add an assignment such as `copper_w = 2 * i_R1 * i_R1` for the example's 2 Ω resistor. Use Ctrl + Enter to evaluate each sample. Project JSON retains inputs and scripts. Recalculate results after reopening. Choosing a preset replaces the current Bench inputs.
5. **Assistant** retrieves local diagnostics from your current project. Free-text queries use a character and word similarity index. When a browser reports a ready on-device LanguageModel, it also receives the question and diagnostic to generate a response. No cloud key, automatic model download or automatic edits. Check generated explanations against numerical results.

### Netlist and solver

Each line has a unique name, positive node, negative node and value. Node 0 is ground. Names and node labels are case sensitive. For example, the following low-pass circuit uses a sine source with a 2 V peak at 100 Hz.

```
V1 vin 0 SIN 2 100
R1 vin out 1k
C1 out 0 1u
```

Supported elements are ideal independent voltage V and current I sources, R, C, L, diodes D and one ideal linear motor M. A diode line names the anode first and takes optional Shockley parameters, for example `D1 in out IS=1e-14 N=1`. IS is the saturation current in amps from 1e-18 to 1e-3 and N is the emission coefficient from 0.5 to 10. Defaults are 1e-14 and 1. A bare value is read as IS, so `D1 anode out 1p` means IS=1e-12 with N=1. Prefixes p, n, u, m, k, M and G are SI multipliers. M is mega. DRIVE multiplies a voltage by the controller command clamped to [-1, 1]. SIN samples the end of each step, the same instant as the recorded row, and is zero at the DC operating point. Branch current flows from the first node to the second. DC opens capacitors, shorts inductors and excludes motion.

The transient solver uses modified nodal analysis with pivoted LU and backward Euler from zero stored energy. With a diode present, each step and the DC operating point are solved by Newton-Raphson with junction voltage limiting at a fixed 300.15 K. The run stops with an error if a step does not converge in 100 passes. Circuits without a diode take the original linear path and give identical numbers. At each step the controller reads prior x, velocity and motor current, time t, step dt and mass. Rows record end-of-step states. The ideal motor couples terminal voltage K v and force K i. Its implicit balance is m (v_new - v_old) / dt + b v_new + k x_new = K i_new, with x_new = x_old + dt v_new. Add external winding resistance and inductance as in the example. Source energy integrates signed delivered power. Numerical damping increases at large steps. Double the step count and compare results before interpreting a peak.

This educational solver has no transistor models, thermal limits, arbitrary SPICE dialect support or hardware validation. Diodes accept optional RS in ohms (default zero). Each Newton iteration eliminates the internal junction node analytically. The diode has no junction capacitance or reverse breakdown. See the [measured diode comparison and its limits](BENCHMARKS.md). The expression language is bounded. It does not execute arbitrary native programs. Run `node tests/circuit.test.cjs` for independent DC, RC, convergence order, energy, equilibrium and invalid-topology checks, and `node --test tests/nonlinear.test.cjs` for the diode checks.

### Electrical CAD export

**ECAD ↓** beside the plot offers five actions. **Check part ratings** picks a generic library part for every netlist line and compares its rating with the voltage, current and dissipation from the last run. **KiCad netlist (.net)** writes a netlist that Pcbnew reads with File, Import, Netlist, with a footprint already assigned to each chosen part. **Bill of materials (.csv)** lists value, package, rating, footprint, nodes, measured stress and any warning. **SPICE deck (.cir)** writes the electrical parts for ngspice.

Run the circuit first. Without a run the parts are marked unchecked, never passed. The rules are deliberately simple: a chip resistor must carry twice its average dissipation, a ceramic capacitor is used to half its rated voltage and an electrolytic to 80 percent, a diode to 80 percent of its reverse rating and to its average forward current. A value off the E24 or E12 series is reported with the nearest standard value.

**Tolerance corners** reruns the circuit with every resistor at ±1 percent, every capacitor at its class tolerance (10 percent ceramic, 20 percent electrolytic) and every inductor at ±20 percent, and reports the span of the selected signal. Up to six such parts every combination is run. Beyond six, each part is moved alone and the message says so, because that can miss the worst combination. Tolerances are class values, not a measured spread, and temperature and ageing are not included.

A comment on a netlist line chooses the part. `R1 out 0 1k // pkg=1206` pins the package (0603, 0805, 1206 or 2512). **+ D** inserts a library diode (1N4148, 1N4007 or 1N5819) with its model values and a `// part=` note. The solver ignores comments.

The hardware editor uses the same library with its through-hole classes (0.25 W axial resistor, 5 mm pitch leaded ceramic and electrolytic capacitors, the same three diodes), so the two parts lists agree and both put a diode's cathode on pin 1.

These are generic part classes with ratings that are usual for the package, meant as a starting point. They are not qualified components. Confirm every choice against a manufacturer datasheet, and read the [limits of this export](BENCHMARKS.md#electrical-cad-export).

### Teton aerial layer and 4K output

Aerial imagery courtesy of USDA and [USGS The National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer). The four local WebP quadrants combine 256 tiles at zoom 13, x 1568 to 1583 and y 2980 to 2995. Imagery covers the same region as the elevation grid above. Use a local HTTP server or the hosted site. Relief remains available while imagery loads or if browser image access fails.

**4K PNG** renders a 3840 × 2160 still from the active view. Flight omits the instrument overlay. CAD omits manipulation handles. Electrical, Bench and Code draw the selected trace. The JPEG in this repository is a compact example of the same viewport. The source atlas is 4096 × 4096 over the entire region. Close-up detail is limited by source resolution. There is no worldwide streaming, 3D building inventory or video encoding.

After a successful Bench solve, the source ZIP includes bench/results.csv and bench/controller.hpp. The C++17 function swort_bench::evaluate takes the six inputs listed in the header and returns expression outputs in order. Apply the command clamp separately. The header implements the controller alone.

## Continuity and display units

The first launch uses a reduced elevation preview with an exact central inset covering the sample turn. Flying, replaying, running a new example or exporting the flight viewport requests the full elevation grid. Regenerate the preview with Python and Pillow using `python tools/terrain.py` from the repository root.

Flight inputs, HUD, instrument strip and telemetry plot support knots, feet and feet per minute. Trade studies, CAD, worksheets, analyzer channels and exports retain their stated SI units. Hover the Flight, Electrical and Code charts to read the nearest sample.

Autosave writes a single project on this origin after edits and at page exit. It includes controller and worksheet text, CAD parts, pinned flight and sampled states. The latest project replaces the previous project. For backups or large STEP files, use Project JSON. The analyzer link sends simulated telemetry plus current, bus voltage and warning transitions when the monitor evaluates successfully. Imported log files are excluded.

## Linked projects and physical assumptions

Use **Projects** to name an IndexedDB snapshot, restore it or download project JSON and a component CSV. Restore writes a recovery snapshot first. Snapshots include CAD part identities, the Bench netlist and controller, review request and limits, scripts, replay and reference. Imported log files and temporary analyzer reports are excluded. Browser data is local to the current origin and profile. Export JSON for backup or transfer.

In CAD, **Follow translation** preserves the current displacement from another part. It constrains translation only. Unlink to move independently. Closed, consistently oriented triangular solids accept a density preset. For browser sketches the mass model integrates the profile sweep, including holes, taper, twist and signed angle. This uses the drawn polygon, including any segmented corner treatments. FreeCAD and Open Cascade builds carry their kernel volume and centroid. Imported STEP meshes and older results without matching source geometry use signed tetrahedral estimates. Bulk mass uses volume times the absolute scale determinant and illustrative density. A uniform skin uses the area and centroid of the scaled triangles. The inspector shows the calculation method and any mesh volume difference of at least 0.01%. STL export refines matching browser revolutions to at most 6° per step, preserving the original sketch and assembly pivot. This keeps angular volume error below 0.183% on the drawn polygon. The viewport still uses the lighter preview mesh. The exported surface remains tessellated and may exceed the 40,000-triangle import budget. Check material grade, units, cavities, winding and self-intersections independently. Edge checks alone cannot validate a solid. Built-in aircraft skins use manual mass.

**Link mass to Bench** uses total CAD mass and invalidates the previous calculation when that mass changes. A disabled Bench mass input indicates a link. Unlink before applying a load override. **Use mass in Bench** copies once. **Test in flight** still requires the flight model's airframe assumptions.

In **Bench > Schematic**, horizontal rails represent nodes. Dots mark connections. Click a branch to edit it and use **Test transient** before applying. **SPICE** exports a transient deck for R, L, C, D, I and fixed or sine V, with one model card per diode. DRIVE and M are specific to this solver. For a local ngspice cross-check, pass a Bench configuration JSON and an output node to `node tools/spice.cjs bench.json out`. No external simulator runs on the hosted page.

**Compare measured CSV** accepts time_s and matching SI columns such as v_out, i_R1, x, velocity or current. It aligns first samples. Inspect start offsets and probe polarity before interpreting bias and RMSE. Compare equivalent signals only.

**Design review** accepts “Increase payload by 30%”. Open the assumptions before comparing. Peak torque is motor force times ideal pulley radius. Reflected inertia is mass times squared radius. Temperature rise divides total integrated resistor losses by a single assumed thermal capacity with no cooling. The energy budget divides usable Wh by mean positive source power, discarding regeneration and assuming a repeated duty profile. None of these estimates models a real pack discharge curve, motor temperature or mechanical losses beyond the Bench equations. Backward Euler under-reads a short current peak, so a verdict of Pass or Fail also requires the first order estimate 2 x refined - nominal to land on the same side of every limit. Otherwise the review reports Step sensitive.

## Diagnostic review

Choose **Diagnostics** for the full recording. Set optional thresholds in volts and absolute amps. Click a timestamped finding to return to its evidence. **Compare logs** adds up to four files totaling 48 MB. JSON includes each analysis. Print includes the primary analysis and comparative summaries. Use the browser PDF destination for a file.

- One-to-one nearest pairs use half the slower median sample interval capped at 125 ms. Correlations require 12 pairs and nonconstant data. Up to ten focus channels enter the pair and change screens. The table keeps the ten strongest absolute correlations.
- Net charge and energy use trapezoids over pairs, excluding intervals over five nominal slow periods. Peak current in the power card is measured among paired samples. Threshold counts use each channel independently.
- Apparent resistance uses the median negative voltage change divided by current change. Current steps must be at least 1 A, no longer than 0.5 s, at least 0.5 s apart and paired within 20 percent of step time. Require four steps, 75 percent positive estimates and median absolute deviation at most half the positive median. Sensor delay, wiring, temperature and state of charge can bias it.
- Acceleration spectra average up to 12 demeaned Hann-windowed transforms of 128, 256 or 512 points. Windows reject interval deviations above 40 percent or average cadence deviations above five percent before linear resampling. The plot uses relative amplitude. Frequency bins use nominal median cadence. Magnitude channels can suppress signals or introduce harmonics. This is no calibrated vibration severity measure.
- Departure scores compare bin means with the preceding 24 populated bins. Empty bins reset history. Scale is the largest of 1.4826 times median absolute deviation, 0.5 percent of absolute baseline and 0.01 in channel units. Scores of six or more qualify. Review [measured limits](BENCHMARKS.md) before interpreting findings.

## Aircraft references and World

Boeing [787 airport planning manual D6-58333, Rev P](https://www.boeing.com/content/dam/boeing/v2/airports/acaps/787_Rev_P.pdf), figures 2.2.1 to 2.2.3, supplies external dimensions in metres. The three models share a 60.12 m span, 19.81 m horizontal tail span and 5.77 m body width.

| Variant | Length | Height | Wheelbase | Engine lateral offset |
| --- | ---: | ---: | ---: | ---: |
| 787-8 | 56.72 | 16.92 | 22.78 | 9.73 |
| 787-9 | 62.81 | 17.02 | 25.83 | 9.91 |
| 787-10 | 68.30 | 17.02 | 28.88 | 9.71 |

The trainer uses [Textron Skyhawk dimensions](https://cessna.txtav.com/piston/skyhawk). Surface contours, windows and details are original approximations. Zero part mass indicates missing data. Keep transport aircraft in World. Flight uses a separate light aircraft model. STL coordinates are metres. Inspect edges, intersections, normals and mesh convergence independently before any CFD work.

[Boeing material shares](https://www.boeing.com/content/dam/boeing/v2/airports/faq/787_composite_arff_data.pdf) describe the whole structure. Treat [Hexcel 8552](https://www.hexcel.com/wp-content/uploads/2025/12/HexPly_8552_eu_DataSheet1.pdf) as an independent design choice. Skin mass equals triangle area times ply count times nominal cured thickness times density. IM7 uses 0.131 mm and 1570 kg/m³, AS4 uses 0.130 mm and 1580 kg/m³. Internal caps and overlapping faces can inflate estimates. This excludes fittings, core and manufacturing allowances. Actual aircraft ply schedules are unknown.

World normally advances a prescribed air velocity plus wind over a spherical Earth. Arrow keys steer, W and S adjust speed. Shape changes affect appearance only. The [1976 US Standard Atmosphere](https://ntrs.nasa.gov/citations/19770009539) uses geopotential height and a local temperature perturbation at standard pressure. Optional [NWS observations](https://www.weather.gov/documentation/services-web-api) apply surface wind and a temperature offset throughout the run. Check the timestamp or set conditions manually. Gusts and sky are illustrative. Mach and dynamic pressure describe the free stream. In prescribed mode no thrust, heating, shocks, [real gas effects](https://www.grc.nasa.gov/www/BGH/realgas.html) or structural limits are solved.

Relief uses [NOAA ETOPO1](https://doi.org/10.7289/V5C8276M), Amante and Eakins (2009), sampled every 10 arcminutes (about 18.5 km at the equator), with submerged points flattened and elevations quantized in 32 m steps. Peaks, obstacles and coastlines can be missing. Never use this for navigation. Rebuild with Python, NumPy and SciPy.

```sh
curl -fL 'https://upwell.pfeg.noaa.gov/erddap/griddap/etopo180.nc?altitude%5B0:10:10800%5D%5B0:10:21600%5D' -o relief.nc
python tools/relief.py relief.nc
```


### World trainer and cameras

Choose **Start force-based trainer**, then **Fly**. The simplified trainer integrates the Flight force model every 20 ms. Bank, airspeed and path are controller targets. Engine lag, available lift, drag, gravity, density and wind affect the achieved trajectory. Read angle of attack, power and load factor alongside the flight path. The trainer uses a fixed generic model independent of CAD. Its propeller animation is illustrative. Neither mode models a certified aircraft.

Auto uses WebGL 2 for mesh shading and procedural cloud volumes when available. CPU mode keeps the simpler renderer. Select a camera, adjust zoom and use Cinema to hide instruments. The 4K button renders a 3840 by 2160 still. Terrain detail depends on the source data.

### Image detail and battery options

World loads a packed shoreline mask made with [Natural Earth land polygons](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/) version 5.1.1. The 1:10 million source is rasterized at 60 pixels per degree worldwide and 960 near Puget Sound. Extra pixels smooth the silhouette without adding survey accuracy. Elevation and ground contact still use the coarse relief. Use Clear to inspect the shore. Ultra renders the aircraft and cloud layers at up to twice the CSS width, capped at 3840 pixels. The cloud volume uses 16, 32 or 48 depth samples for Balanced, Ultra and 4K respectively. CPU mode omits that pass.

Electrical defaults to fixed open-circuit voltage to reproduce saved studies. Choose Li-ion curve and set full pack voltage and initial charge. The open-circuit curve scales the full voltage by 3.0, 3.35, 3.6, 3.75, 3.96 or 4.2 divided by 4.2 at 0, 5, 15, 50, 80 or 100 percent charge with linear interpolation. This is an illustrative curve. Fit actual cell measurements before estimating endurance.
