# Multilayer PCB

[Open in FlightTrace](https://andrefp-co.github.io/flighttrace/?v=53#layout) · [Download the editable KiCad example](controller-layout.zip)

![Multilayer editor showing the routed example, component list and layer stack](images/multilayer.png)

## Build a board

On a phone, switch between Board, Parts, Inspector and File. Pinch the PCB to zoom or slide two fingers to pan. The four view tabs stay visible while you swipe the command strip to reach layer controls. [Phone layout](images/mobile-board.png) Tap bends, then choose Finish, Drop via or Cancel. Track lengths measure the drawn centerline on one layer and exclude via barrels. On desktop, click the lower tabs to open or collapse the results.

1. Choose **Multilayer** under Electrical, PCB or Schematic. The initial controller preview leaves your project untouched. **New board** starts an empty 40 × 40 mm board. There is one multilayer layout per project. Save a ZIP before replacing it. Switching documents preserves undo history. Reloading the page or importing a project clears that history.
2. Select 2, 4, 6 or 8 copper layers and set board thickness. With **Outline**, drag vertices, click an edge to insert a vertex or delete a selected vertex. The outline must be a simple polygon. Use **Hole** to add circular cutouts and edit their diameter in Select. Coordinates are in mm, increasing right and down.
3. Search by device or package. Two characters load the extended catalog of compatible KiCad SMD symbols and footprints. Choose **Place on board**, click the board and press R to rotate. Edit the reference, value, body height and net for each pin. **Assign multiple pins** accepts one pin and net per line, such as `12 GND` and `13 3V3`. A dash clears a pin. Identical net names connect logically. Check the pin map against the datasheet.
4. Choose **Route** and start on an assigned front pad or through via. Click bends and finish on another pad of the same net. Double-click to finish in free space. V inserts a 0.6 mm through via with 0.3 mm drill and continues on the opposite outer layer. For inner routing, select the inner layer and start on the via. Esc cancels the unfinished segment. Use the wheel to zoom, right drag to pan and **Fit** to reset.
5. Select a layer, enter the active net and click **Pour layer**. This replaces any previous pour on that layer. **Solo layer** isolates the result. Pours follow the outline, holes and other-net copper. The interactive fill is an approximation. Refill in KiCad for the final polygons.
6. Review **Warnings**, **Airwires**, **Tracks** and **Unassigned**. Select an airwire row to jump to its first pad. When one package moves or rotates, eligible front track ends follow the pads. Shared junctions and vias stay put. If the candidate fails validation, has any local errors or leaves airwires, the editor retains the previous copper. Check clearances, track angles and airwires after each move. This does not find new paths around obstacles. Local checks cover basic geometric spacing and estimated connectivity. Dangling copper, disconnected islands, same-net drill spacing, part collisions and signal integrity require independent review.
7. The **CAD** button in the black toolbar attaches the preview and isolates it. Valid edits also update the linked part automatically. The board retains its assembly transform and manually entered mass. Reopen it from CAD with **PCB ↗**. The PCB owns the outline and copper. Change package placement in either PCB or CAD. Finish active CAD sketches first.

## Plan traces

Open **Plan traces** in the PCB toolbar. The planner lists nets with exactly two pads and no plane assignment. Select one signal or a pair with parallel pad rows and matching polarity. Existing tracks and vias on those nets stay untouched unless you enable replacement and apply the preview. Replacement removes all previous copper tracks and vias for those nets on every layer. Use Undo to revert. A failed search leaves the board unchanged.

![Two matched traces bypassing a circular cutout](images/trace-planner.png)

On a spare project choose **Load pair example**. This changes the board. Set the target to 90 Ω and choose **Quick width**. At 0.120 mm plane depth, 35 µm copper, 0.20 mm edge gap and relative permittivity 4.2 the estimated width is 0.1873 mm. **Preview route** shows both lengths and the absolute difference. At a 0.2 mm grid the example produces two 26.440 mm traces. The circular cutout has a 0.5 mm edge clearance rule. The example demonstrates geometric routing only. It has no continuous reference plane, so it cannot establish a physical impedance.

Choose one unpoured **Signal layer**. For back or inner routing the planner tries short front escapes and plated through vias at the endpoints. Preview identifies the vias and reports planar lengths excluding barrels. The search can refuse a blocked escape. Check the actual return path, via stubs and reference continuity separately.

**Solve 2D field** runs a finite-volume electrostatic calculation in a worker. The outer-layer model has air above the dielectric. Inner layers use homogeneous symmetric stripline with equal clearances above and below the copper. Enter the fabricator's geometry manually. The solver cannot infer reference continuity from layer names. It computes capacitance with dielectric and in vacuum, then estimates quasi-static impedance. A pair uses odd symmetry. The truncated domain and two meshes introduce numerical uncertainty. Mesh change measures sensitivity to discretization, not absolute error.

For the outer-layer example above, the field calculation at 0.1873 mm gives 94.47 Ω differential. **Fit target Ω** finds about 0.2065 mm for 90 Ω in that model. Both are illustrative uniform cross sections. Neither includes via discontinuities, losses, mask or etched sidewalls. Obtain final dimensions from your board house and check measured impedance on an appropriate coupon.

The quick estimate uses the [TI DP83848Q microstrip equations](https://e2e.ti.com/cfs-file/__key/communityserver-discussions-components-files/791/dp83848q_2D00_q1.pdf#page=67). Use matching length units. For width W, copper thickness T, trace edge separation S and distance to the reference plane H, Z0 = 87 ln(5.98H / (0.8W + T)) / √(εr + 1.41) and Zdiff = 2 Z0 (1 − 0.48 exp(−0.96S/H)). The estimate assumes uniform cross section and continuous reference copper. It ignores mask, bends, surface roughness, frequency dependence and manufacturing tolerances. The width solver inverts the same approximation. Confirm with a fabricator and physical test coupon.

For interactive routing, enable **Walk around obstacles in Route**. The editor searches at each bend or endpoint click if the direct path is blocked. It checks foreign pads, tracks, vias, holes and edges. The bounded A* search can fail even when another path exists. It does not shove copper or insert automatic layer changes. Inspect vias separately, refill pours and run KiCad DRC. The paired planner offsets a shared centerline and reports skew. It does not tune lengths or guarantee coupling in the fanout.

## Follow a signal

[Open Schematic](https://andrefp-co.github.io/flighttrace/?v=53#circuit) and click U2 pin 5. **Cross-probe** lists both ends of `IMU_CS`. Select U1 pin 20 to jump to its symbol. Switch to **PCB** or **CAD** to see the same selection. In CAD, click a package or choose its reference in Board coordinates. Edit X, Y, height or rotation there and return to PCB to verify placement. Moving a schematic title only rearranges the drawing.

![Selected U2 and connected U1 in the CAD assembly](images/board-probe.png)

Use **Wire** to join two pins. To combine two existing signals, review their names and assignments first. **Rename** relabels an entire net including tracks, pours and vias. Changing one pin leaves the copper in place. Check airwires and warnings before rerouting. **Netlist** includes unassigned pins in the full JSON export. The example has 34 components and 31 named nets. Its 30 open pins include 28 spare MCU signals, one NC and U2 pin 7, which [TDK specifies as do not connect](https://product.tdk.com/system/files/dam/doc/product/sensor/mortion-inertial/imu/data_sheet/ds-000176-icm-20602-v1.1.pdf#page=17). Select a part and expand **Open pin intent** to classify disconnected pins. An × marks an intentional open. Assigning a net clears the marker. These annotations travel with project and netlist JSON. They are not KiCad schematic flags. An unassigned pin can pass routing checks because it has no required connection.

## Compare revisions

Choose **Changes** and **Set baseline** before editing. One named snapshot travels with the project. Rename a component and change its placement. Its persistent ID keeps the changes together. Review before and current values, export the diff as JSON or restore the baseline. Setting a new baseline replaces the old one. Export the full project to retain more versions.

## Link an analog study

Saved single-board projects with a complete, valid analog sheet and no existing multilayer design link on restore. For ambiguous projects, open [Analog sheet](https://andrefp-co.github.io/flighttrace/?v=53#wiring) and choose **Link to PCB** once. Check the destination before accepting. Valid edits to supported two-terminal components propagate between the linked sheet and board. Voltage sources map to two-pin connectors. Edit linked references and remove linked parts on the analog side. ICs on the same board are outside the analog simulation. The Prototype view retains the older two-terminal board.

## Follow a KiCad file

Extract the KiCad ZIP once. In Chrome or Edge on Windows, choose **Watch KiCad** in Electronics and select the matching controller.kicad_pcb. On a small screen look under **File**. Confirm the first import. Save changes in KiCad while the Electronics editor is open. FlightTrace checks the selected file every two seconds when visible and idle. Local changes stop the next external update. Reconnect after reloading or changing projects. If the browser lacks a file picker with persistent handles, use **Import KiCad** for a single read.

The watcher reads from a source file. It covers matching references and pad maps, front placements in quarter turns, values, pad nets, straight tracks, 0.6/0.3 mm through vias and existing layer pour net names. The local outline, holes, stack and pour shapes remain authoritative. Unsupported geometry and rules are not round-tripped. Keep the original KiCad design. Use the ZIP for a separate export.

For the outbound direction, **Save PCB** writes a separate generated .kicad_pcb. Choose a new filename. Enable **Auto-update saved PCB copy** to mirror subsequent board commits during this session. The editor stops on a detected external change. Avoid simultaneous writers. Browser file access is not an atomic multiuser lock. Unsupported browsers download a snapshot. A generated copy contains the supported FlightTrace geometry and does not preserve arbitrary native KiCad features.

## Attach package geometry

**Library 3D models** uses [19 bundled meshes](PACKAGES.md) adapted from KiCad STEP packages. The board uses simplified geometry when the triangle budget runs out, a height override is set or no match exists. The inspector links to upstream files and manufacturer references where available. Check exact part dimensions and orientation. Use **Reset package height** to clear a manual override.

In CAD select the linked board, choose a component and press **Attach STEP**. Import a Z-up STEP file with up to 10,000 triangles after tessellation. The editor preserves size, centers the bounding box at the footprint and places the bottom on the board. Verify alignment, especially on asymmetric connectors. Rotating the footprint rotates the model. **Remove STEP** restores the estimated body. The project stores tessellated geometry, not the STEP source. Loading Open Cascade may fetch hash-checked kernel files from the CDN. The input stays local.

## What is saved

The project stores the layout, selected library data for extended parts and CAD assembly. KiCad ZIP includes a project, board, local footprint library, parts and pin CSV files, netlist.json and layout.json for **Open JSON**. Edits made externally in KiCad do not update layout.json. The separate [two-terminal circuit simulator](SCHEMATIC.md) has a 24-branch limit and does not execute the controller, infer digital pin behavior or automatically import this layout.

There is no 12-component limit in Multilayer. Resource limits include 12,000 pads, a 1.8 MB layout import, 200 outline vertices and 40,000 imported triangles for the whole CAD assembly. Browser storage limits also apply. Use project export for backups. CAD uses a centered extrusion, hole walls, estimated component envelopes and, within the detail budget, pads and outer track segments. Internal copper and via barrels are omitted. Enter measured mass before applying to flight.

## Verification scope

The reference project includes an STM32F405RGTx, ICM-20602, BMP280, W25Q32JVSS, AP2112K-3.3, connectors, crystal and passives. It has 179 pads, 95 vias and inner GND and 3V3 planes. **30 pins have no assigned net.** Review these independently. They do not count as open airwires.

After extracting the ZIP together, run the following in its root directory.

```sh
kicad-cli pcb drc --refill-zones --output drc.txt controller.kicad_pcb
```

KiCad CLI 10.0.8 reported zero violations, zero unconnected pads and zero footprint errors on this example with its bundled project rules (0.15 mm clearance, 0.15 mm minimum trace width and 0.5 mm copper edge clearance). The normal report excludes missing courtyards, track endpoint centering on vias, tuning profiles, symbol footprint filters and footprint type matching. Footprint checks compare against the included simplified library. No schematic parity check, impedance calculation, firmware test, fabrication or flight test was performed.

Use this as a layout exercise. Confirm manufacturer land patterns, mounting orientation, solder paste, mask, power distribution, decoupling, clock and USB requirements, sensor placement and fabricator stackup before considering production. Placement is front-side only. Pad locations and sizes derive from KiCad libraries with rectangular approximations. Body envelopes are estimates. This export does not include production Gerbers.

## Sources

- [KiCad Library Team](https://www.kicad.org/libraries/license/) data under CC BY-SA 4.0 with the KiCad exception. Quick choices are generated by tools/layout-parts.py from data/symbols.gz and data/footprints.gz. The reference routing generator is tools/route-controller.cjs. Pass a new .kicad_pcb path as the first argument to save a private board copy. Existing files are refused.
- [Clipper](../vendor/clipper.js) performs polygon operations. See the [Boost license](../vendor/clipper-LICENSE.txt) and [jsbn notice](../vendor/jsbn-LICENSE.txt). The existing Earcut library triangulates board geometry.
