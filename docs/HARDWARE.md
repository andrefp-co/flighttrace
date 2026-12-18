# Hardware and verification

[Open PCB](https://andrefp-co.github.io/flighttrace/#pcb) and load the RC pulse. The schematic, placement, 3D preview, waveform, firmware and fabrication package share one netlist. Changes stay local until you explicitly share a revision. Each project holds up to eight named boards, saved with its assembly, electrical settings and recorded flight. Autosave, project JSON and snapshots include the last build and unfinished netlist and timing edits. Standalone board JSON contains one built circuit only. Use **Import old local board** to recover a pre-project board. Older projects start with an excluded example to avoid attaching another aircraft’s hardware.

## Connect a subsystem

1. In [Electrical](https://andrefp-co.github.io/flighttrace/#electrical), enter base accessory loads excluding any power you plan to add separately. Select **Manage boards**, then **+ New**. Name the subsystem and load a starter or enter its circuit.
2. The default **Excluded** setting adds zero watts. **Additional rated load** adds the watts you enter, independently of the circuit. **Additional pulse average** uses net source energy for one simulated cold-start cycle divided by cycle duration, floored at zero. The estimate excludes driver losses, repeated-cycle settling and power rail dynamics. Unbuilt or flagged pulse boards block the bus calculation. The model assumes an appropriate regulated voltage is available.
3. Select **Mount in CAD** to insert one grouped envelope at the origin. Enter measured mass in kg and place it in the assembly. **Show all** returns to aircraft scale. **PCB** on the selected part opens its board. Use **Update in CAD** after a layout change. This preserves placement and manual mass. A duplicate becomes an independent mechanical copy.
4. In Flight, **Use CAD & restart** applies the current draft. Switching tabs preserves the recorded aircraft. This applies to the Studio flight model only. The separate JSBSim flight deck uses fixed XML models.

## Board editor

1. Choose **Wire pins**. Pick a source terminal, then a destination terminal to assign the destination to that net. Ground is 0. Edit the text for new nodes or to split a net. Rebuild before exporting. The editor hides stale results and blocks individual board exports until you rebuild.
2. Try **Set R1 to 2k** in Edit proposal. Preview peak branch current, accept and undo. Free-form requests need a compatible local browser language model. Only one parsed passive value can change. Check the proposed reference and units.
3. Drag parts in PCB layout or rotate about the footprint origin (the first SPICE terminal). Choose Back return to route net 0 through plated pads on B.Cu. Other routes stay on F.Cu. Isolate either layer to inspect the result. A greedy grid search may fail on routable boards. Reposition components and retry. The square in the preview identifies pin 1. Physical pads are round.
4. Inspect the assembly in 3D. Mounting it in CAD adds or refreshes one part containing the board, package and pad envelopes. Undo restores the previous assembly. Traces and pins are preview details. CAD edits do not update copper. The substrate is solid with no drill cutouts.
5. The example uses an external buffered logic input at J1. The Arduino sketch toggles a digital pin. The browser models one ideal cold-start pulse with no GPIO impedance, board parasitics, clock jitter or repeated-cycle settling. Verify a suitable interface, ratings and protection independently. No firmware is uploaded.
6. **KiCad** exports a board with embedded through-hole footprints, nets and segments. **Gerbers ZIP** includes this board, top and bottom copper, both mask openings, outline, plated drills, BOM with pin locations, ngspice deck, sketch and JSON. The BOM lists a generic through-hole part class for every line, with its usual rating and the peak voltage, peak current and average dissipation from the simulated pulse. These come from the same library as the Bench ECAD menu (`ecad.js`). A part outside its derated rating is shown as a rating warning in the status line, the BOM and the README. It does not block export, because the check covers one simulated pulse only. Part classes are not part numbers. Nominal R/L/D pitch is 7.62 mm, C 5.08 mm, J1 2.54 mm. A diode line names the anode first. On the board, diode pin 1 is the cathode, as in the KiCad standard diode and the Bench netlist export. Earlier builds numbered the anode as pin 1, so re-export any board that has a diode. Choose a model before **+ D**. The front silk marks the cathode band. BOM coordinates refer to physical pin 1 with rotation from pin 1 to pin 2. Layout X/Y refers to the footprint origin. For diodes this is pin 2. Maximum 24 parts including one 3.3 or 5 V input. No solder paste, full legend, arbitrary footprints, net classes or production DRC. Check the package in a separate CAM viewer and verify the design before ordering.
7. Peer review sends whole snapshots on demand. Use a local room across two tabs. Direct WebRTC between browsers is experimental and requires a reachable peer. Offer and answer text may expose network addresses. Only exchange with trusted collaborators. There is no signaling server, cloud login, persistent room or automatic merge. Loading a received revision replaces the local board. Use JSON if connection fails.

## Inspect a circuit

Choose Diode clamp and Load. Select D1 to view the rating, package and pin mapping. Select out in the net filter and switch between the schematic and PCB. Wheel zooms at the cursor. Shift drag pans and Fit resets the view. Enter X and Y in millimetres to snap the footprint origin to the 0.635 mm grid. Undo move restores one placement. Rebuild text edits before using the inspector.

The schematic draws source, series chain and parallel loads with connected wires for supported ladder topologies. Other circuits use named terminals. Blue markers indicate editable terminals in wire mode. SPICE current and differential measurements follow node order, including anode to cathode for diodes.

## Compare measurements

Select a branch, then load a two-column CSV headed `time_s,voltage_v`. Use increasing seconds from the start of the pulse and measure pin 1 relative to pin 2. At each overlapping timestamp the study linearly interpolates the simulated voltage. It reports RMS and maximum absolute differences without fitting gain, offset or time delay. The separate microstrip estimate assumes zero copper thickness and a continuous reference plane. A routed return trace does not provide that plane.

## Mechanical studies

Open CAD > Features for bores, tapers, blocks, hex profiles, patterns and bounding-plane alignment. Pattern copies follow translation. Mates lock the initial offset and must be reapplied after rotation or resizing. Sketch extrusion takes a depth in mm. For a plate, set width, length, height, corner radius and bore diameter. Rebuild a generated feature to change dimensions. The four-view PNG shows overall bounds. Add tolerances and verify geometry separately before fabrication.

Open CAD > FEA / Flow. Beam mode uses cubic Hermite Euler-Bernoulli elements with displacement and rotation per node. The fixed end has zero displacement and rotation. A CAD selection supplies sorted world bounding lengths only. Verify these and set modulus manually. A hollow, tapered, rotated or composite part can be particularly poorly represented by a solid rectangular beam. Root stress uses the analytical bending moment. Compare the tip with FL³/(3EI). See [TU Delft](https://teachbooks.tudelft.nl/mechanics/slender_structures/EB_K_Feq.html).

Channel mode solves the steady one-dimensional momentum equation by centered differences with no-slip walls. It compares a trapezoidal mean to the exact pressure gradient times gap squared divided by 12 times dynamic viscosity. Export the independent 2D OpenFOAM case, unpack in a new directory, run blockMesh and icoFoam with OpenFOAM v1912 and inspect the final U field. This example does not mesh the CAD selection for external flow.

## Optional local execution

The native driver is an opt-in Docker adapter for reviewed files on your own computer. The web app never launches it. Review the images and commands before installing. The wrapper has no host execution fallback, allows no host volume mounts and limits memory, time, processes, network and output. Container isolation alone is insufficient for running hostile code. No multi-tenant service is provided.

```sh
docker pull python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
docker pull gcc:14@sha256:ae5dd864170e7b0829922d8f25a9bf69443d304ef2b86aef6f86b858a4899779
FT_BUILD_DIR="$(mktemp -d)"
docker build --iidfile "$FT_BUILD_DIR/image.id" -f tools/Dockerfile tools
export FT_NATIVE_IMAGE="$(cat "$FT_BUILD_DIR/image.id")"
node tools/native.cjs python example.py
node tools/native.cjs cpp example.cpp
node tools/native.cjs surface draft.stl
node tools/native.cjs spice pulse.cir
```

The wrapper returns console output only. To keep raw waveforms, use your own ngspice installation with a reviewed deck. The browser solver supports a smaller set of elements. The Docker runtime was unavailable during initial verification. The argument tests cover launch policy only.

## Verification notes

- On the default pulse board, Gerbonara 1.6.3 parsed five Gerber layers and eight drill hits. ngspice 44.2 ran the pulse deck. See the independent pass below for measured differences. A host C++ harness checked pin setup and a 5 ms high, 5 ms low cycle. Physical validation remains open.
- At 10 N, 250 × 25 × 5 mm and 69 GPa, the 16-element beam deflected 2.89855 mm at its tip.
- For a 4 mm gap, 50 Pa/m gradient, 0.001 Pa s viscosity and 1000 kg/m³, the analytical mean is 0.06666667 m/s. The browser gives 0.06640625 m/s with 16 intervals. OpenFOAM v1912 averaged 0.06718747 and 0.06679685 m/s across 16 × 16 and 16 × 32 uniform cells at 24 s. These results test one simple problem.
- OpenFOAM surfaceCheck reported a single closed surface with no illegal triangles for the 787-9 pressure shell exported separately. This does not qualify the entire assembly for CFD.

### Release 30 verification

- Run `node tools/pulse-check.cjs` with ngspice installed. Version 44.2 compared the editor output at 800 times per exported deck. RC RMS error was 6.54 mV with 11.42 mV peak while the preview solved on the display step. With the solve eight times finer, ngspice 42 gives 0.81 mV RMS and 1.42 mV peak. Three 1 kΩ diode clamps each stayed below 0.22 µV peak. The separate 5 V, 100 Ω DC comparisons in tests/engineering.test.cjs use the same model parameters in both solvers. These are numerical checks only.
- Nominal RS in ohms is 0.568 for 1N4148, 0.034 for 1N4007 and 0.051 for 1N5819. These example values are not vendor fits.
- KiCad CLI 10.0.8 reported zero enabled violations and zero open connections on six clamp layouts (three diodes, both return options). Default exclusions include missing courtyards. The test reconstructs net continuity from grid-aligned Gerber strokes, flashes and plated drill hits. It does not check general polygons, tolerances or actual copper clearances.
- The exported sketch compiled and linked with AVR GCC and the Arduino AVR core for ATmega328P. The default OpenFOAM v1912 case reproduced 0.06718747 m/s. Docker jobs, independent devices and physical hardware were not tested in this pass.

## Independent hardware pass

Run in a Linux container with Node 22, Python 3, ngspice 42, avr-gcc 7.3.0 with the Arduino AVR core 1.8.6, simavr 1.6, OpenFOAM v1912 and Docker 29.9.3. Everything below is simulation or file inspection. No board was made, no hardware was flashed and nothing was measured on a bench.

### Defects found and corrected

| Defect | Before | After | Regression test |
| --- | --- | --- | --- |
| Export handlers ran on a stale or failed draft when called directly | Five files left the editor: board, ZIP, project, BOM and sketch | None while stale. With a routing or rating error only the project file and the sketch | Browser check "a stale or failed hardware draft cannot be exported by any handler" |
| A near short across the input passed basic checks | `V1 in 0 5`, `R1 in 0 0.001` exported with 5 kA through J1 | Refused above the 3 A header rating. Branches above about 1.05 A carry a trace current warning (IPC-2221, 0.32 mm, 35 µm, 10 °C rise) | `tests/hardware.test.cjs` |
| Preview used the display step for the solve | Worst difference from ngspice 11.4 mV on the RC starter and 225 mV on the RLC starter | 1.4 mV and 31 mV, by solving on a step eight times finer | `tests/hardware.test.cjs`, exact RC charge within 2 mV |
| The exported OpenFOAM case stopped at 64 cells | Floating point exception at step 14 of icoFoam | Completes. Time step now also holds ν Δt / Δy² at or below one | `tests/hardware.test.cjs` |

### Measurements

Preview against a direct ngspice 42 run of the exported `pulse.cir`, node `out`, 794 samples each, reltol 1e-6:

| Circuit | RMS | Maximum | Peak of signal |
| --- | ---: | ---: | ---: |
| RC pulse | 0.817 mV | 1.422 mV | 4.527 V |
| RC pulse with R1 set to 2k | 0.495 mV | 0.715 mV | 3.959 V |
| Divider at 3.3 V | below 0.001 mV | below 0.001 mV | 2.200 V |
| Diode clamp, 1N4148 model | below 0.001 mV | below 0.001 mV | 0.651 V |
| RLC | 6.122 mV | 30.797 mV | 5.792 V |
| RC pulse, 1 ms high and low | 0.180 mV | 0.290 mV | 3.032 V |

Copper and holes. `python3 -I tools/gerber-nets.py <unpacked ZIP>` parses both copper layers and the drill file with its own reader, joins touching copper and plated holes, and compares the islands with the netlist. On 8 chosen boards and 20 boards from a seeded random generator it found no short, no open, no floating copper and no missing pad. Minimum copper clearance was 0.315 mm, minimum annular ring 0.4 mm and minimum copper to board edge 1.0 mm. A cut trace and an added bridge were both reported. Of 400 random drafts the editor refused 380, mostly for overlap, edge placement or an unrouted net.

CAD envelopes. The board solid measures 50.8 × 38.1 × 1.6 mm. Every pad solid is centred on its artwork position with zero difference and is 1.8 mm across. Part envelopes are centred between their pads. They are fixed placeholder boxes (5.82 × 2.5 mm for 7.62 mm parts) and do not follow the library part, so a 10 mm electrolytic is larger than its box.

Firmware. `drive.ino` compiled for an Arduino Uno with no warnings at `-Wall -Wextra` (2,614 bytes of flash for the default sketch). Run in simavr at 16 MHz and read from the port trace:

| Sketch | High | Low |
| --- | ---: | ---: |
| Pin 8, 5 ms and 5 ms | 5.010 ms | 5.011 ms |
| Pin 6, 7 ms and 3 ms | 7.012 ms | 3.012 ms |
| Pin 2, 1 ms and 1 ms | 1.008 ms | 1.008 ms |

Each phase is 8 to 12 µs longer than requested, which is 0.8 percent at 1 ms. The browser pulse and the ngspice deck use the nominal times.

Review room. Two tabs of one profile exchanged a revision through the local room and the receiver loaded it only after accepting. Oversized, non-text and netlist-free messages were ignored. A revision with an invalid netlist was offered and then refused on load. Text containing markup was shown as text. Two separate browser profiles on one machine connected over WebRTC and exchanged a revision. Two physical devices were not available.

Container wrapper. Docker Hub and the Amazon public mirror both refused image downloads from this environment, so `python:3.12-slim`, `gcc:14` and the `tools/Dockerfile` image were not tested. A stand-in image built from local files was tagged with the expected names to exercise the wrapper itself: the job ran as user 65534 with a read-only root, no network and no host files. An endless loop was stopped at 20 s, a memory hog was killed, forks stopped at 30 children, output beyond 1 MiB ended the job, a missing image failed without falling back to the host, and no container was left behind.

OpenFOAM v1912, exported channel case, mean velocity at 24 s against the analytical 0.06666667 m/s:

| Cells across the gap | Mean velocity | Error | Flux in + flux out |
| ---: | ---: | ---: | ---: |
| 16 | 0.06718747 m/s | +0.781% | 1.4e-18 m³/s |
| 32 | 0.06679685 m/s | +0.195% | 1.1e-18 m³/s |
| 64 | 0.06669919 m/s | +0.049% | 8.9e-20 m³/s |

The error falls by a factor of four per refinement, as a second order scheme should. Wall flux is zero and the cross-stream velocity stays below 4e-13 m/s. The 16 and 32 cell values equal the ones recorded earlier.

### Not done

- No board was ordered, no firmware was uploaded and no design was sent anywhere.
- KiCad, a CAM viewer and Gerbonara were not run here. Copper was checked by the script above only.
- WebRTC between two physical devices, and the real Docker images, as described above.
- Solder mask, silkscreen, drill tolerances and manufacturing rules were not assessed.

## Board distribution study

Choose a project board and an additional load, then expand **Feed, protection & heat**. Ideal preserves earlier calculations. Fixed length uses one-way metres. CAD origin estimates a one-way route from (0,0,0) to the mounted board translation, adding absolute X, Y and Z distances. This Manhattan distance ignores obstacles, orientation, connector offsets, slack and service loops. Changes to board translation affect Electrical when reopened. The branch wire does not add assembly mass.

Each nonideal feed assumes an independent regulated 3.3, 5, 12, 24 or 28 V source behind copper and combined contact resistance. Pulse mode requires the input voltage to match. The copper model uses nominal solid AWG 10 through 30 diameters, resistivity 0.017241 Ω mm²/m at 20 °C and temperature coefficient 0.00393/K. See the [Bureau of Standards copper wire tables](https://nvlpubs.nist.gov/nistpubs/Legacy/circ/nbscircular31e2.pdf). Both conductors contribute. This is a resistance estimate, with no ampacity rating. Enter the contact resistance for the complete loop. The upstream harness field applies separately, before the converter.

The low-current constant-power root supplies each load. An infeasible solution or current above the configured instantaneous threshold opens that branch. Its requested watts become unserved. An open branch does not draw input power. No fuse curve, inrush, current sharing or voltage-dependent device response is modeled. Pulse power comes from a single simulated cycle. The heat display averages sampled resistor and diode dissipation and multiplies by one user-supplied thermal resistance, then adds ambient. This estimates steady temperature under that assumed average. It excludes board conduction, neighboring parts, transient thermal mass, and the contribution of any separate manual load.

**Backup supply** switches to a second fully charged fixed-voltage pack at the first recorded sample at or after the specified time or when primary charge reaches zero. It has its own resistance and Ah counter. The model assumes an ideal transfer without dropout, recharge, automatic brownout switching or a return to the primary. Export CSV to inspect charge counters, branch losses, source selection and unserved power.
