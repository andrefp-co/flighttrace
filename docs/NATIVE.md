# FreeCAD and KiCad desktop workflows

For integrated editing, simulation and live checks see [Local engines in FlightTrace](LIVE.md).

Download the [editable plate](https://andrefp-co.github.io/flighttrace/docs/native/plate.FCStd) or the [RLC project ZIP](https://andrefp-co.github.io/flighttrace/docs/native/rlc-kicad.zip). These are independent examples. The plate demonstrates a cutout. The RLC circuit uses the PCB editor's standard rectangular board.

## Edit a solid in FreeCAD

1. In [CAD](https://andrefp-co.github.io/flighttrace/#cad), choose **Sketch / Extrude** or **Edit sketch / depth** on an existing sketch part. Complete the outer boundary and any through cuts.
2. Click **FreeCAD macro**. Review the downloaded Python source before running it. In [FreeCAD](https://github.com/FreeCAD/FreeCAD) open **Macro → Macros**, choose the folder containing FlightTrace.FCMacro and execute it.
3. Save the new document as FCStd. Edit **Profile** to change geometry or **Extrusion → Length Fwd** to change depth. In the sample, changing 20 mm to 40 mm doubles the volume.
4. To return to FlightTrace, select the extrusion in FreeCAD, export STEP and choose **Import STEP** in CAD. This creates a new mesh without FreeCAD feature history. Keep the original document.

The macro takes one local sketch, its offset and signed depth in mm. It does not include assembly transforms. Line endpoints share coincident constraints. Unmodified 64-point circle-tool profiles become true radius-constrained circles, so their areas differ slightly from the triangulated preview. Dragged outlines export as straight segments. Sketches are partially constrained.

## Start a board from a sketch

**KiCad outline** writes an empty two-layer board with Edge.Cuts for the outer loop and internal cutouts. Local coordinates map to KiCad X and inverted Y in mm. The nominal board thickness is 1.6 mm regardless of extrusion depth. Inspect dimensions and the stackup in KiCad. This command does not fit or reroute the PCB editor's circuit to a custom outline.

## Edit a circuit and its board in KiCad

In [PCB](https://andrefp-co.github.io/flighttrace/#pcb), rebuild the circuit and choose **KiCad project**. Extract the whole archive, then open board.kicad_pro in [KiCad](https://github.com/KiCad/kicad-source-mirror). Keep SWORT.pretty, SWORT.kicad_sym and both library tables with the project.

The schematic uses global labels on passive two-pin symbols. J1 represents the external input. Diode pad 1 is the cathode. Run ERC and DRC with schematic parity after changing the design. The BOM and board.json capture the original export. Loading board.json restores that snapshot only. Native changes are independent. Use **PCB file** for the standalone routed board.

Footprints are generic through-hole patterns without component bodies or courtyards. Verify actual package drawings, polarity, clearances, ratings and fabrication rules separately. The examples are for prototyping.

## Repeat the desktop checks

With Node 22+, KiCad CLI 10 and a Python interpreter that imports FreeCAD, Part and Sketcher, run from the repository root. Adjust the example Linux paths to match the installation.

```sh
PYTHONPATH=/usr/lib/freecad/lib PYTHON=/usr/bin/python3 node tools/verify-native.cjs
```

The script prints its temporary directory. In FreeCAD 1.0.0 it saved and reopened XY, XZ and YZ extrusions and checked volumes before and after resizing. KiCad CLI 10.0.8 reported zero enabled ERC and DRC violations, open connections or schematic parity issues across RC, diode clamp and RLC circuits with front and back returns. Exported XML netlists were compared pin by pin. This exercises only the tested configurations and enabled rules.

For a 100 × 60 mm rectangle with a 20 mm diameter cutout, KiCad's board-only STEP export measured 1.53 mm thick in FreeCAD. The script checks the measured thickness separately and compares volume divided by thickness with the analytical area of 5,685.841 mm². Use the actual stackup for mechanical fit.

These integrations use desktop software installed by the user. FlightTrace does not distribute the desktop engines or run them on GitHub Pages.
