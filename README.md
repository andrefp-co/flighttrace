<p align="center">
  <a href="https://swort.org/"><img src="docs/images/start63.jpg" alt="FlightTrace showing the Teton current trace and a rotatable SWORT reference aircraft." width="100%" /></a>
</p>

<p align="center">
  <a href="https://github.com/andrefp-co/flighttrace/actions/workflows/test.yml"><img src="https://github.com/andrefp-co/flighttrace/actions/workflows/test.yml/badge.svg" alt="Test status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4c9aff" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/node-22%2B-3fb950" alt="Node.js 22 or newer" />
  <img src="https://img.shields.io/badge/build%20step-none-lightgrey" alt="No build step" />
  <img src="https://img.shields.io/badge/runs%20in-the%20browser-lightgrey" alt="Runs in the browser" />
</p>

<p align="center">
  <a href="https://swort.org/"><b>Open the app</b></a> ·
  <a href="https://andrefp-co.github.io/flighttrace/deck.html">JSBSim flight deck</a> · <a href="docs/FLIGHT-DECK.md">Cesium and Unreal replay</a> ·
  <a href="https://andrefp-co.github.io/flighttrace/#cad">CAD</a> ·
  <a href="https://andrefp-co.github.io/flighttrace/#bench">Bench</a> ·
  <a href="https://andrefp-co.github.io/flighttrace/#bus-study">Bus margin study</a> ·
  <a href="https://andrefp-co.github.io/flighttrace/analyzer.html">Log analysis</a> ·
  <a href="https://andrefp-co.github.io/flighttrace/research.html">Research</a> ·
  <a href="docs/STUDIO.md">Handbook</a> ·
  <a href="https://andrefp-co.github.io/flighttrace/telemetry.html">Telemetry review</a> ·
  <a href="https://swort.org/diagnosis.html">Fault isolation</a> · <a href="docs/ISOLATION-STUDY.md">Working paper</a> ·
  <a href="docs/API.md">API</a>
</p>

# SWORT FlightTrace

## FlightTrace 94 · Verify and reopen XR revisions

[Open FlightTrace 93](https://swort.org/flighttrace-93) · [Build 94](release94/README.md) · [Measure energy](release94/additions/docs/ENERGY-94.md) · [Review on another workstation](release94/additions/docs/REVIEW-94.md)

The 94 candidate rechecks changed geometry, remembers previously verified revisions and adapts drawing cadence to the device. Its comparison separates first edits from repeated work and reports metered energy only when a sensor is available.

## FlightTrace 93 · Review only the parts that changed

[Open the 92 XR](https://swort.org/flighttrace-92) · [Build 93](release93/README.md) · [Compare 110 edits](release93/VALIDATION.md) · [Replay on a second host](release93/HOSTED.md) · [Measure your computer](release93/additions/docs/ENERGY-93.md)

Continuum 93 keeps local snapshots of the 96-part aircraft. The comparison replays a stock design, one edit per part and 14 additional changes against FlightTrace 90. Review results stay separate from the physical flight release decision.

## FlightTrace 92 · Check a design change on another workstation

[Open the live XR in 92](https://swort.org/flighttrace-92) · [Build 92](release92/README.md) · [Compare results](release92/VALIDATION.md) · [Check a flight](release92/additions/docs/FLIGHT-92.md) · [Measure on M2](release92/additions/docs/ENERGY-92.md)

The local release prepares the 96-part XR for review, verifies a revised flight on a second installation and encloses one structural output under an explicit distributed load. The two installations used in testing ran on one Linux host. Physical Mac power and cross-computer measurements are open.

**Flight release remains on hold.** The [P82 derivation](release92/additions/docs/CONTACT-92.md) applies to the mean displacement of a loaded patch with both bore walls fixed. It gives no peak stress or aircraft clearance guarantee.

## FlightTrace 91 · Review an XR revision locally

[Launch FlightTrace 91 on swort.org](https://swort.org/flighttrace-91) · [Build 91](release91/README.md) · [Validation](release91/VALIDATION.md) · [Mac measurement](release91/additions/docs/ENERGY-91.md)

Inspect the actual wing section, compare a design change with a full calculation, or rewind a simulated flight and try a new control input. A second installation can independently check a 301-byte example revision against its own matching aircraft source.

Across four runs of 110 edits on the 96-part XR, 91 took **9.3% less time than 90** and ran **5.93× as fast as full recomputation** in aggregate. Late flight edits ran **3.68×** as fast as direct replay. First-load results varied against 90. These Linux benchmarks establish no Apple Silicon energy saving.

**Structural review remains on hold.** Under a 1 N screening load, the refined P82 bar deflected about 22 times as much as the original coarse estimate. [Inspect the convergence study](release91/additions/docs/MESH-91.md) before using the model.

## FlightTrace 90 · Live XR example

[Rebuild from 89](release90/README.md) · [Validation record](release90/VALIDATION.md) · [Measure on Apple Silicon](release90/additions/docs/MAC-90.md) · [Structural limits](release90/additions/docs/FEM-90.md) · [Direct collaboration](release90/additions/docs/DIRECT-90.md)

Review a design change on the original 96-part XR, see which outputs were recalculated, then check them against a full rerun. The engineering edition also adds an optional Metal section index, a Mac energy sampler and one-time TLS receipt exchange.

Three 110-edit runs matched every reviewed field. On Linux x64 the total time ratio was **4.64× vs full rebuilds**. The new engine used 0.3% less time than 89 in aggregate. The 32-section index ran **4.01×** as fast as direct cuts on the CPU. These timings establish no Mac energy savings. The structural check applies to four parts, with mesh convergence and flight release on hold.

## FlightTrace 89 · Local XR engineering release

[Build from 88](release89/README.md) · [Reproduce the measurements](release89/VALIDATION.md) · [Mac controls](release89/additions/docs/POWER-89.md)

The first checked review of the 96-part XR took **5.99 s vs 8.82 s** in six paired Chromium trials. The 110-edit sequence ran four times with zero numerical differences. The ratio of total full-rerun time to incremental time was **4.46×**. Timing varies by host, and five of 440 individual edits took longer.

| In the engineering build | What changes |
|---|---|
| Automatic display | Mac-aware frame budgets, smaller moving buffers and a local thermal hold. The flight solver stays at 100 Hz. |
| First review | Validate the aircraft, load a 7.42 MB lossless index and check the active section. |
| Volume check | Audit each changed part and reuse unchanged outer-grid cells. |
| Refine section | Adapt the mesh to one bounded 2D load. |
| Exchange results | Send a small edit and exact result digest to another trusted installation. |

This branch contains the implementation, tests and local assembly instructions. The XR archive remains private. Thermal control was tested with simulated readings. Hardware temperature, flight safety and whole-aircraft accuracy remain unverified.

## FlightTrace 88 · Independent section checks

[FlightTrace 87 archive](https://swort.org/). The previous branch contains the 88 engineering release, a standalone demonstration and a local build recipe. Private CAD files and precomputed geometry stay outside the public repository.

**Try it.** Open [section-review.html](section-review.html) from a downloaded checkout. Raise the tip, change the skin, then move the sensor across the cut. Watch which triangles are classified again. The independent checker compares every endpoint after each edit. Use **Compare with full rerun** for a separate control.

| Change | What the 88 build does |
|---|---|
| Open a 96-part XR | Validate 96 sources and nine repairs. Use matching geometry records and defer the revision audit until Review opens. |
| Move P26 up 1 mm | Reclassify 19,038 of 520,842 triangles. All 7,588 section coordinates matched at 350.5 mm in the baseline-to-P26 test. |
| Add 20 g to avionics | Reuse all classifications, recheck every section output and update affected calculations. |
| Fly | Default to 30 fps or choose 20 or 60 fps. Preserve the 100 Hz integration step. Pause on tab hide. |

[XR validation and timings](release88/VALIDATION.md) · [Build and test](release88/README.md) · [Independent checker](geometry88.js) · [Changed geometry and pressure methods](release88/additions/docs/GEOMETRY-88.md) · [Startup controls](release88/additions/docs/COLD-88.md)

These results address numerical consistency. The independent checker covers a single geometric section, and the optional pressure experiment covers a two-dimensional harmonic model. Neither establishes physical flight performance.

## FlightTrace 87 · Continuum

Change the design, inspect what was recalculated and compare the result with a full rebuild.

**Try it locally.** Open [section-review.html](section-review.html) in a browser from a downloaded checkout. Move a previously unrelated part into the wing section. The example uses a synthetic wing and runs without a server. Run the public checks with `node --test tests/section87.test.cjs tests/revision87.test.cjs`.

| XR engineering comparison | Reference | 87 | Speedup |
|---|---:|---:|---:|
| Same 110 edits and calculations as 86.6 | 3.737 s | 2.779 s | 1.34× |
| Expanded review over 110 edits vs full 87 recalculation | 16.592 s | 4.282 s | 3.88× |
| 96 flight simulations vs 86.6 | 17.760 s | 7.147 s | 2.48× |

Medians across three trials including one CAD load. The first expanded review was slower with caching. The simulated states matched exactly. Physical performance remains unverified.

[XR browser study](docs/XR-STUDY-87.md) · [Methods and limitations](docs/FLIGHTTRACE-87.md) · [Timing data](docs/timings87.json) · [Engineering build with local inputs](release87/README.md)

### Review an electric aircraft change

Use **Workspace → Verify → Continuum → Cruise energy** in this branch. Compare minimum electrical power against minimum energy per ground kilometre. Change the wind or battery budget, then recheck an exported case against a second set of local inputs. All numbers come from the deterministic solver. The optional on-device explanation requires a model already available to the browser.

[Physics, limitations and tests](docs/flight-power.md) · [Review exercise](docs/PILOT.md) · [Lift bounds](docs/CONTINUUM.md)

**[Check lift requirements offline](docs/CONTINUUM.md)** · In this branch open Workspace → Verify and choose **Continuum**. Bound the required lift coefficient across a range of loads, densities and airspeeds. Export a small evidence file and review it against independently entered inputs. This checks demand only. A pass cannot establish stall speed or flight readiness.

Open [FlightTrace](https://swort.org/) and select the Teton current trace to inspect the first limit crossing at 13.2 seconds. Or [choose a course](https://swort.org/learn), move the slider and try a lab. All six courses work as a guest. Use a passkey on swort.org for a cloud account or a local profile to keep progress separate on one browser. [Interface guide and design research](docs/INTERFACE.md).

- [Review a recording with your team](docs/TELEMETRY.md). Open the same CSV, compare up to four channels and link a discussion to the exact sample. Use public or synthetic examples for trials.
- [Keep a review local](docs/PORTABLE-PRIVACY.md) or [export an encrypted project copy](docs/CLOUD.md#encrypted-file-handoff). Ordinary cloud revisions remain readable by the service.
- [Engineering checks](https://andrefp-co.github.io/flighttrace/hub.html#review) replay loads, inspect missing evidence and save proposed changes as separate revisions. [Read the assumptions](docs/PROJECT-REVIEW.md).
- [Explore](docs/EXPLORER.md) sample studies and public projects, compare a snapshot or prepare a [PCB quote request](docs/QUOTES.md).
- [Fly a scenario](docs/CINEMA.md), scrub recordings, inspect the same instant from another camera and capture a clip.
- [Interface review and test paths](docs/UI-AUDIT.md)

[Workspace](https://andrefp-co.github.io/flighttrace/hub.html#home) · [Courses](https://andrefp-co.github.io/flighttrace/learn.html) · [Validation](https://andrefp-co.github.io/flighttrace/validate.html#px4) · [Process lab](https://andrefp-co.github.io/flighttrace/hub.html#process) · [Solid CAD](docs/SOLIDS.md) · [Cloud setup](docs/CLOUD.md)

[Start a joint study](https://andrefp-co.github.io/flighttrace/index.html?coach=best&study=joint#bench) to compare 95 electrical, mechanical and controller alternatives for the motorized slide. [Inspect the results and tradeoffs](docs/JOINT.md). The [workspace guide](docs/HUB.md) covers the engineering assistant, revision restore, manufacturing handoff and offline use.

[Open the flight computer](https://swort.org/studio#console) · [Desktop launcher and commands](docs/CONSOLE.md)

Run the example, detach the console and compare simulated readings to their targets. Save the simulation timeline or export a CSV for the log analyzer. This is a virtual control loop without hardware outputs.

![Flight computer example](docs/images/computer55.png)

[Compare three alternatives](https://swort.org/studio?coach=best#electrical) in **Best move**. The study evaluates the current project before ranking eligible changes. Preview the numbers, apply a change and undo it in the same session. [Study assumptions, checks and limitations](docs/BEST-MOVE.md)

[Move coach](docs/COACH.md) compares recent changes across workspaces. Open [Electrical](https://swort.org/studio#electrical), change a load, then click **Coach** in the bottom bar to see which measurements improved or regressed. Results are local to this tab.

[Draw and revolve a profile](docs/PROFILES.md) in the [browser CAD editor](https://swort.org/studio#cad). Sketch with two clicks, edit individual vertices, and preview a revolve, taper, twist or oblique extrusion before committing.

CAD bounds mates now follow resizes and rotations. New mates retain their signed gap, with a gap editor in Properties. Existing fixed-offset links retain their original behavior. The 3D inspector has optional four-frame sampling for stationary views. Flight deck supports a selectable Cesium ion 3D Tiles asset and ambient occlusion on compatible devices.

[Inspect a CAD assembly](https://swort.org/studio#cad) with **Inspect 3D** or open **3D Board** in [Electronics](https://swort.org/studio#layout). Select a part, cut a section and return to its editor. [Viewer, signal scope and performance notes](docs/STATION.md)

[Open the assembly drawing](https://swort.org/studio#drawing) to inspect the current project. Select a part in the model tree to see its dimensions and mass, then choose **Edit component** to work on it in CAD. Return to **Drawing** to review the updated geometry. In CAD, choose **Test flight** to start recording the current airplane. The previous run stays available for comparison.

The sheet shows world-axis bounds, including hidden geometry. **Measure** reads the projected distance between two clicks in a single orthographic view. It does not snap to edges. Export the parts list as CSV or print an [A3 reference sheet](docs/assembly-reference.pdf). Views use independent scales. Recorded run checks describe the loaded telemetry and can predate your edits.

**Open in your browser** · [FreeCAD](https://andrefp-co.github.io/flighttrace/?desk=freecad#cad) · [KiCad](https://andrefp-co.github.io/flighttrace/?desk=kicad#pcb) · [Screenshots, library credits and sync limits](docs/BROWSER.md)

[Board Link](https://andrefp-co.github.io/flighttrace/?desk=board#cad) follows a built project PCB or public GitHub KiCad file without manual transfers. Select a package, rotate the 3D assembly, check connector offsets and estimate temperatures. [Review assumptions, model sources and sync limits](docs/BROWSER.md#board-link).

Use current Chrome or Edge on Windows. FreeCAD autosaves one document locally and updates a linked mesh. KiCad runs in a temporary PCBJam session. Download the project ZIP before reloading or leaving.

**[Optional local engineering workspace](docs/LIVE.md)** · Run `npm run studio` for local FreeCAD geometry, KiCad plots and rule checks, and ngspice waveform comparison. In PCB, select **KiCad + SPICE**. In CAD, select **Engines**.

[FreeCAD and KiCad workflows](docs/NATIVE.md) · [Editable FreeCAD plate](docs/native/plate.FCStd) · [KiCad RLC project](docs/native/rlc-kicad.zip)

## Project explorer

Choose **Explorer** on the workspace rail. Search for a document, CAD part, circuit reference or assigned multilayer net. Press Enter to open the first result. The Review section links to available diagnostics. On phones, swipe the document bar horizontally.

[Firmware](https://swort.org/studio#firmware) edits the simulated power monitor. Code opens telemetry worksheets.

## Linked schematic, PCB and CAD

[Open Schematic](https://swort.org/studio#circuit) · [Open PCB](https://swort.org/studio#layout) · [Editing and verification](docs/MULTILAYER.md)

Try [Plan traces](https://swort.org/studio#layout) on a spare project. **Load pair example** replaces the current board after confirmation. Choose a signal layer, **Fit target Ω**, **Preview route**, then **Apply** to route a differential pair around a mounting hole. [Routing assumptions](docs/MULTILAYER.md#plan-traces) · [19 bundled package meshes and credits](docs/PACKAGES.md)

Select pin 5 on U2 in the controller example. Follow `IMU_CS` to U1 pin 20 in **Netlist**, switch to **PCB** to inspect the copper, then open **CAD** to inspect the packages. **Changes** compares the working board with one saved baseline.

![Cross-probing the IMU chip select](docs/images/net-sheet.png)

Start with an empty board or inspect a 34-part STM32 example. Edit pin maps, move packages, reshape the outline, route on 2, 4, 6 or 8 layers and add full-board copper pours. **CAD** isolates the linked assembly part. The example is a layout study with simplified footprints and 30 intentionally open pins. Use **Watch KiCad** to follow a matching PCB file in supported browsers, or **Attach STEP** in CAD to replace a package estimate. [Phone layout](docs/images/mobile-board.png). It has no hardware validation.

## From a schematic to a board

[Open Board review](https://andrefp-co.github.io/flighttrace/?v=47&desk=assembly#electrical) to inspect minimum gaps, locate pads and traces, assign part numbers and track fitted components. [Read the checks and export guide](docs/BOARD-REVIEW.md).

[Open Schematic](https://andrefp-co.github.io/flighttrace/?v=47&desk=schematic#electrical) and select **New board** to place parts and wire pins. The editor supports shared nets across sheets, external DC rails, three diode SPICE models and a coupled thermal estimate. Valid circuits rebuild the PCB and CAD envelope. [Walkthrough, vendor sources and limits](docs/SCHEMATIC.md).

[Electrical](https://andrefp-co.github.io/flighttrace/#electrical) tracks the accessory supply and up to eight project boards. Mount a board in CAD, assign its mass and compare power demand, wiring loss and battery reserve. [Connect a subsystem](docs/HARDWARE.md#connect-a-subsystem) or [estimate wiring losses, protection trips and backup transfer](docs/HARDWARE.md#board-distribution-study).

On the [DC distribution sheet](https://andrefp-co.github.io/flighttrace/?v=44#electrical), select TP1 or TP2 to plot pack or converter input voltage. Click the plot to inspect a sample. **Next flag** cycles through warning intervals. **Load analysis** integrates power using the preceding sample over each interval and exports the energy table. **Compare cable** reruns the same load history with a trial copper loop. Applying the result stores its resistance in the project. This fixed-topology accessory model does not calculate ampacity, self-heating or switching transients. **Circuit editor** opens the separate Bench netlist.

[Open PCB](https://andrefp-co.github.io/flighttrace/#pcb) to inspect a wired ladder, highlight a net, edit a pulse circuit, inspect branch current, place through-hole parts and export an editable KiCad board, Gerbers, drill file, BOM, SPICE deck and Arduino sketch together. Use [CAD](https://andrefp-co.github.io/flighttrace/#cad) for editable rounded plates, four-view drawings, beam FEA and [selected-part OpenFOAM cases](docs/PROFILES.md). [Scope, checks and limitations](docs/HARDWARE.md).

## Replay and inspect a vehicle sequence

[Open World](https://swort.org/studio#world), select the inspection quadcopter, survey UAV or model rocket and press **Play**. Select a recorded stage or drag the cursor to inspect the vehicle pose and instruments. **Latest** returns to the newest sample. Save a checkpoint before switching vehicles. **Analyze** opens the log in this tab. **CSV** includes stage transitions as events.

![Quadcopter inspection sequence and altitude trace](docs/images/world-telemetry.jpg)

These educational sequences use prescribed motion with wind drift, 50 Hz time steps and 5 Hz recording. They do not predict vehicle performance. The example durations are 48, 58 and 43 seconds respectively. Terrain contact can end a sequence early. The rocket uses height relative to local ground. The existing force-based trainer remains a separate mode.

## Explore an aircraft at full scale

[Open the fleet](https://andrefp-co.github.io/flighttrace/#fleet) to edit a 787 reference assembly, estimate laminate skin mass or export STL. [Open World](https://andrefp-co.github.io/flighttrace/#world) to fly a prescribed path over global relief, vary the atmosphere and send a run to Log analysis. Choose **Start force-based trainer** for a light aircraft with speed and climb targets. Choose **Ultra** for supersampling on compatible hardware. Try **Front quarter**, **Dusk** and **Cinema** for a clean 4K export. See [data sources and limits](docs/STUDIO.md#aircraft-references-and-world).

## Why did the voltage drop?

[Inspect a synthetic transient](https://andrefp-co.github.io/flighttrace/analyzer.html#diagnostics) or open your own CSV, PX4 ULog or ArduPilot BIN in [Log analysis](https://andrefp-co.github.io/flighttrace/analyzer.html). Choose **Diagnostics** to inspect power, spectrum and time-linked findings. Compare up to five recordings and export JSON or print to PDF.

[Open the circuit editor](https://andrefp-co.github.io/flighttrace/#schematic) · [Project history](https://andrefp-co.github.io/flighttrace/#projects) · [Measured benchmark results](docs/BENCHMARKS.md)

**Limits of the evidence.** The statistical screen located 6 of 36 labeled ALFA onsets within two seconds and flagged 1 of 10 controls. Treat results as a queue for manual review. The binary readers cover selected channels only.

## Can the same motor handle a heavier payload?

[Example PDF report](docs/slide-review.pdf) · [Reproducible JSON review](docs/slide-review.json)

[Run the interactive comparison](https://andrefp-co.github.io/flighttrace/#review) or type `node api/cli.cjs review`. Start with the Motorized slide. Try **Set payload to 5 kg**. Inspect the current and travel margins, compare two time steps and export the evidence. The simulator leaves your original configuration unchanged until you apply the proposal.

**Working on a real linear stage?** [Request a pilot](https://github.com/andrefp-co/flighttrace/issues/new?title=Design%20review%20pilot&body=Please%20describe%20your%20workflow%20and%20acceptance%20criteria.%20Public%20issue%20-%20no%20confidential%20data.) Describe one decision, the measurements you can collect and what a useful report would need to show. Issues are public. Keep private logs and designs off GitHub.

## Contents

- [Workspaces](#workspaces)
- [Quick start](#quick-start)
- [Keyboard and pointer](#keyboard-and-pointer)
- [Guides](#guides)
- [Run locally and test](#run-locally-and-test)
- [Use it from code or an AI agent](#use-it-from-code-or-an-ai-agent)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)
- [Privacy and licensing](#privacy-and-licensing)

## Workspaces

| | |
| --- | --- |
| [![CAD workspace](docs/images/studio-cad.jpg)](https://andrefp-co.github.io/flighttrace/#cad) | [![Flight workspace](docs/images/studio-flight.jpg)](https://andrefp-co.github.io/flighttrace/#flight) |
| **CAD.** Assemble parts, sketch and extrude, import STEP, read mass and stall estimates as you edit. | **Flight.** Fly a point-mass model over Teton terrain, replay it and pin a run for comparison. |
| [![Electrical workspace](docs/images/dc-study.png)](https://andrefp-co.github.io/flighttrace/#electrical) | [![Bench workspace](docs/images/bench.jpg)](https://andrefp-co.github.io/flighttrace/#bench) |
| **Electrical.** Size an accessory supply against the recorded flight and test monitor logic. Limits and flagged spans are drawn on the plot. | **Bench.** Solve a netlist with a motor and load, DC or transient, with readings in engineering units. |
| [![Code workspace](docs/images/code.jpg)](https://andrefp-co.github.io/flighttrace/#code) | [![Log analysis](docs/images/logs.jpg)](https://andrefp-co.github.io/flighttrace/analyzer.html) |
| **Code.** Derive new signals with a small expression language. Every faulty line is listed at once. | **Log analysis.** Review PX4 ULog and CSV recordings with search, statistics and export. |
| [![World view](docs/images/world.jpg)](https://andrefp-co.github.io/flighttrace/#world) | [![Hardware editor](docs/images/pcb.jpg)](https://andrefp-co.github.io/flighttrace/#pcb) |
| **World.** Fly a prescribed path over global relief and cloud, change the atmosphere and export a 4K frame. | **PCB.** Wire a pulse circuit, place through-hole parts and export KiCad, Gerbers, drill, BOM and sketch. |

All screenshots show simulated data. The banner is a World view frame rendered by the app. See also a [3840 × 2160 flight render](teton-4k.jpg).

## Quick start

1. Open the [app](https://andrefp-co.github.io/flighttrace/). **Flight** starts with a recorded 60 second banked turn.
2. Press **3** for **Electrical** to see where the simulated accessory load exceeds the 2.2 A monitor limit.
3. Press **1** for **CAD**, change the wing, then choose **Test in flight**.
4. Press **Ctrl S** (or **⌘ S**) to save the whole project as one JSON file.

## Keyboard and pointer

The same list is in the app under **?**.

| Where | Keys | Action |
| --- | --- | --- |
| Everywhere | Ctrl S | Save the project file |
| Everywhere | Ctrl O | Open a project file |
| Everywhere | Ctrl E | Export |
| Everywhere | Ctrl K | Ask the project assistant |
| Everywhere | 1 to 5 | Switch to CAD, Flight, Electrical, Bench or Code |
| Everywhere | Ctrl J | Show or hide the Problems and Console panel |
| Everywhere | ? | Open the guide |
| Electrical, Bench, Code | Ctrl Enter | Run the monitor, circuit or worksheet |
| Bench | Space | Play or pause the solution |
| Flight | Space, arrows, W S, T | Fly or pause, bank and angle of attack, power, level trim |
| CAD | Ctrl Z, Ctrl Y | Undo, redo |
| CAD | Ctrl D, Delete, H | Duplicate, delete, hide or show the selected part |
| CAD | F, X Y Z, Esc | Fit the view, lock an axis, clear the selection |
| CAD | Right click | Part and view menu |
| Plots | Shift click | Place cursor A, then cursor B, to read Δt, Δ and 1/Δt |
| Plots | Right click | Copy the reading, set or clear cursors, export or save an image |
| Editors | Tab or Enter | Accept the suggested channel or function |

On macOS use ⌘ in place of Ctrl. Undo and redo cover CAD edits. Text boxes use the browser's own undo.

The menu bar at the top lists every command with its shortcut. The status bar at the bottom shows the workspace, run state, plot cursors, sample count and problem count. Script errors are underlined on their line and listed under **Problems**. Select one to jump to it.

## Guides

### Start an aircraft

Choose **CAD → New** to assemble parts, extrude a profile with holes or import STEP. Select an object to edit its dimensions and mass. Drag it to move it, or drag empty space to orbit. Choose **Test in flight** to apply the measured shape and mass distribution. Save the draft and applied flight together as project JSON.

[Assembly handbook, import requirements and worked example](docs/STUDIO.md#assembly-editor)

### Reproduce a design question

Can a simulated 2.2 A accessory supply cover the demand during a banked turn? Open the [worked example](https://andrefp-co.github.io/flighttrace/#bus-study) or download [teton-project.json](https://andrefp-co.github.io/flighttrace/teton-project.json) and choose **Open project**.

- **Electrical** shows 199 flagged frames out of 601, starting at 13.2 s. Change the monitor limit to 2.4 A and test again. The computed load stays the same. Only the threshold changes.
- **Code** plots the calculated reserve. The example formula uses a fixed 2.2 A comparison. Edit it to test a different value.
- **Flight** replays the simulated manoeuvre. Use **Pin run** to keep it for comparison.
- **CAD** changes the planform and displays the assembly. Apply the design and select **Example flight** to run the profile again.
- **Export** creates a source ZIP with a project file, OBJ, telemetry, scripts, generated C++17 monitor and a test executable's source. Unzip it, enter the electrical folder and run the included check.

The example is a simulation with assumed accessory loads. The bank-dependent servo load is illustrative. The 2.2 A setting is a software threshold. No measured component ratings are inferred.

[Engineering handbook](docs/STUDIO.md) · [Sample CSV](example.csv) · [Report a problem](https://github.com/andrefp-co/flighttrace/issues)


The default drawing includes a recorded 60-second turn under **Flight**. Choose **Replay**, hover over a chart, or select **Open run in Log analysis** to inspect the same flight with its electrical warnings. Switch the flight display between m/s and metres or knots and feet. Exported data stays in SI units.

## Run locally and test

On Node.js 22.13+ install the locked dependencies with `npm ci --ignore-scripts`. Run `npm run studio` and open the local URL it prints. This serves the reviewed browser assets. Run **`npm test`** with Node.js 22 or newer. CI runs the same checks on pushes and pull requests. With Chromium and Playwright installed, `npm run test:browser` runs the browser checks. Use `npm run format` to format hand-written web and Node sources using pinned Prettier.

[CSV and ULog reference](docs/METHODS.md#csv-format) · [Interval summary](docs/METHODS.md#how-to-read-the-interval-summary) · [Developer checks](docs/METHODS.md#development)

## Use it from code or an AI agent

The same models run without the browser. Thirteen commands (`atmosphere`, `study`, `board`, `diagnose`, `review`, `aircraft`, `simulate`, `bus`, `worksheet`, `circuit`, `ecad`, `log`, `scan`) take JSON and return JSON through a Node library, a command line and a local HTTP server.

```bash
node api/cli.cjs
```

```bash
echo '{"bus":{"limit":2.2},"rows_out":false}' | node api/cli.cjs bus -
```

```bash
npm run api
```

The first lists the commands. The second reruns the bus margin study above and returns the same 199 flagged frames. The third serves the commands at `http://127.0.0.1:8787/v1`, on this computer only. It prints the path to a private per-launch header file. Include that header on every API request and keep the file private. An agent skill in [`skills/flighttrace`](skills/flighttrace/SKILL.md) tells an AI assistant how to call them and how to report the results.

[API reference and examples](docs/API.md)

## Repository layout

| Path | Contents |
| --- | --- |
| `index.html`, `analyzer.html`, `research.html` | The three pages |
| `*.js`, `*.css` in the root | Hand-written sources, loaded directly with no bundler |
| `api/` | Headless library, command line and local HTTP server |
| `skills/` | Agent skill that documents the API for AI assistants |
| `data/` | Generated terrain, fixtures and research results |
| `docs/` | Handbook, methods, research notes, working paper and README images |
| `tests/` | Node test files run by `npm test`, and browser checks in `tests/browser/` |
| `tools/` | Scripts that regenerate data and inspect logs from the command line |

## Documentation

| Document | Covers |
| --- | --- |
| [Engineering handbook](docs/STUDIO.md) | Assembly editor, STEP import, bench equations, terrain and 4K output |
| [API](docs/API.md) | Headless commands, command line, local server and agent skill |
| [Methods](docs/METHODS.md) | CSV and ULog formats, interval summary, detector limits, developer checks |
| [Research plan](docs/RESEARCH.md) | Pilot benchmark, limitations and reproduction steps |
| [Working paper](docs/PAPER.md) | ALFA and NASA dataset study and data sources |

## Privacy and licensing

Link GitHub requests the selected public board from raw.githubusercontent.com while the watch is active. The optional browser editors load third-party code from Virtastic and PCBJam. Opening FreeCAD can pass the selected sketch or linked document to Virtastic's embedded application. Review [browser data handling](docs/BROWSER.md) before using confidential designs.

Optional [native engines](docs/LIVE.md) process the current sketch or board on your computer via a loopback server. Local and hosted Studio sessions both require the one-time pairing code to run native jobs.

The studio autosaves one working copy and up to ten automatic checkpoints. Named snapshots and restore backups are kept separately. Select **Saved locally** to clear it and pause saving. Export JSON before clearing site data or changing devices. Imported recordings stay in memory. Sending a simulated run to the analyzer keeps its telemetry in that tab’s session storage.

The hosted site allows the Cloudflare Web Analytics beacon for page performance. The GitHub Pages copy keeps projects local. On a configured hosted instance, GitHub sign-in and explicit cloud saves send account details and project data including recordings to the service. Course progress sync is optional. The Solids editor fetches hash-checked Open Cascade assets from jsDelivr or unpkg on first use. Flight deck downloads CesiumJS and JSBSim from jsDelivr. Optional USGS and Cesium ion requests reveal the viewed area. See [flight deck data sources](docs/FLIGHT-DECK.md). Optional Blue Marble imagery requests visible tiles from NASA GIBS, revealing your approximate viewing region and IP. Peer review shares connection details and explicitly sent board revisions with your peer. Requesting station weather sends the station identifier and your IP address to api.weather.gov. On a cache miss, STEP import tries a local kernel and may download pinned JavaScript and WebAssembly from jsDelivr or unpkg. Both files are hash-checked. STEP files stay local. Enabling Streets requests tiles from OpenStreetMap and reveals the approximate viewing area and your IP address. See [offline STEP setup](docs/STUDIO.md#step-interchange).

[MIT](LICENSE) covers original FlightTrace code. Third-party materials retain their own terms. See the [PX4 sample notice](PX4-LICENSE.md), [terrain credits](docs/STUDIO.md#teton-aerial-layer-and-4k-output) and [research data sources](docs/PAPER.md). Simulation and research use only.
