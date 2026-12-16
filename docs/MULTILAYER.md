# Multilayer PCB

[Open in FlightTrace](https://andrefp-co.github.io/flighttrace/?v=49#layout) · [Download the editable KiCad example](controller-layout.zip)

![Multilayer editor showing the routed example, component list and layer stack](images/multilayer.png)

## Build a board

On a phone, switch between Board, Parts, Inspector and File. Swipe the tool strip sideways for zoom and layer controls. Tap bends, then choose Finish, Drop via or Cancel. Track lengths measure the drawn centerline on one layer and exclude via barrels. On desktop, click the lower tabs to open or collapse the results.

1. Choose **Multilayer** under Electrical, PCB or Schematic. The initial controller preview leaves your project untouched. **New board** starts an empty 40 × 40 mm board. There is one multilayer layout per project. Save a ZIP before replacing it. Switching documents preserves undo history. Reloading the page or importing a project clears that history.
2. Select 2, 4, 6 or 8 copper layers and set board thickness. With **Outline**, drag vertices, click an edge to insert a vertex or delete a selected vertex. The outline must be a simple polygon. Use **Hole** to add circular cutouts and edit their diameter in Select. Coordinates are in mm, increasing right and down.
3. Search by device or package. Two characters load the extended catalog of compatible KiCad SMD symbols and footprints. Choose **Place on board**, click the board and press R to rotate. Edit the reference, value, body height and net for each pin. **Assign multiple pins** accepts one pin and net per line, such as `12 GND` and `13 3V3`. A dash clears a pin. Identical net names connect logically. Check the pin map against the datasheet.
4. Choose **Route** and start on an assigned front pad or through via. Click bends and finish on another pad of the same net. Double-click to finish in free space. V inserts a 0.6 mm through via with 0.3 mm drill and continues on the opposite outer layer. For inner routing, select the inner layer and start on the via. Esc cancels the unfinished segment. Use the wheel to zoom, right drag to pan and **Fit** to reset.
5. Select a layer, enter the active net and click **Pour layer**. This replaces any previous pour on that layer. **Solo layer** isolates the result. Pours follow the outline, holes and other-net copper. The interactive fill is an approximation. Refill in KiCad for the final polygons.
6. Review **Warnings**, **Airwires**, **Tracks** and **Unassigned**. Select an airwire row to jump to its first pad. Moving a component leaves existing tracks fixed. Delete and reroute affected tracks. Local checks cover basic geometric spacing and estimated connectivity. Dangling copper, disconnected islands, same-net drill spacing, part collisions and signal integrity require independent review.
7. The **CAD** button in the black toolbar attaches the preview and isolates it. Valid edits also update the linked part automatically. The board retains its assembly transform and manually entered mass. Reopen it from CAD with **PCB ↗**. PCB geometry flows from the layout editor to CAD. Finish active CAD sketches first.

## Finding a connection

Attach the example with the toolbar CAD button. Open Explorer and search for `IMU_CS`. Select U1 or U2 to focus that component and inspect its pin assignments. Search for Unassigned pins to open the review list. The workspace rail CAD command opens the assembly without attaching a preview.

## What is saved

The project stores the layout, selected library data for extended parts and CAD assembly. KiCad ZIP includes a project, board, local footprint library, parts and pin CSV files and layout.json for **Open JSON**. Edits made externally in KiCad do not update layout.json. The separate [two-terminal circuit simulator](SCHEMATIC.md) has a 24-branch limit and does not execute the controller, infer digital pin behavior or automatically import this layout.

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

- [KiCad Library Team](https://www.kicad.org/libraries/license/) data under CC BY-SA 4.0 with the KiCad exception. Quick choices are generated by tools/layout-parts.py from data/symbols.gz and data/footprints.gz. The reference routing generator is tools/route-controller.cjs.
- [Clipper](../vendor/clipper.js) performs polygon operations. See the [Boost license](../vendor/clipper-LICENSE.txt) and [jsbn notice](../vendor/jsbn-LICENSE.txt). The existing Earcut library triangulates board geometry.
