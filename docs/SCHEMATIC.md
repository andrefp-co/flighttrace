# Analog sheet, board and assembly

For multi-pin symbols and routing, see [Linked electronics](MULTILAYER.md). [Open Analog sheet](https://andrefp-co.github.io/flighttrace/?v=51#wiring) for circuit simulation. The sheet shows the active project board. **New board** starts an empty draft and preserves existing boards. **New two-rail example** adds a board to your project.

![5 V and 12 V sheet with thermal analysis](images/schematic-study.png)

## Build a circuit

1. Choose **New board**, choose **+ Rail** and click on the grid. V1 defaults to 5 V with its second terminal connected to return 0.
2. Choose **Resistor** and place R1. Click the left pin on V1, then the left pin on R1. Repeat with the two right pins. The default 1 kΩ load draws 5 mA.
3. Select R1 and change its value to 470. Commit the edit with Tab. The final current should be about 10.64 mA. Positive current flows from the first net to the second. A source supplying power shows negative current.
4. Drag and rotate symbols independently of physical placement. Edit a terminal's label to reconnect it, or clear the label to disconnect it. Pin 1 on a diode is the cathode. Its netlist lists the anode first.
5. Add a child sheet and place a second source and load. All named nets are global. Give unrelated nets distinct names. Select a pin, change sheets and select another pin to wire across sheets. The net navigator identifies shared ports. Crossings alone do not create connections.
6. Inspect the PCB and CAD assembly. PCB footprint placement is stored by source reference. The PCB text editor still requires **Rebuild & simulate**. Rebuilding a changed netlist restores the matching symbol positions and thermal settings by reference. It supersedes pending schematic changes.

## What synchronizes

Each completed sheet edit rebuilds the board and mounts or updates its CAD envelope. Changes to a board already managed by Board Link follow that workflow. Finish open sketches if CAD sync pauses. Incomplete or unroutable sheets stay as drafts with the previous built revision intact. A PCB export from that revision excludes unfinished edits. Undo history is per editor session. Browser autosave and project JSON include the sheet. This workflow does not write to a separate KiCad or FreeCAD desktop session.

The accessory bus retains the board's explicit inclusion policy. For independent supplies use an ideal aggregate load or model the feeds separately. No converter or regulator is inferred from the rail labels.

## Electrical assumptions

The board compiler supports up to 24 two-terminal components including external sources on the fixed prototype outline. New boards use DC rails up to 48 V and common return 0. Each Vn maps to Jn. This software range is not a physical voltage rating. Pulse mode still uses one 3.3 V or 5 V source. DC mode omits the Arduino drive sketch. Board checks are preliminary. Confirm footprints, ratings, clearance, polarity and thermal limits before fabrication. KiCad export flattens the named nets into one sheet.

The diode selector uses numerical parameters from Diodes Incorporated for [1N4148W](https://www.diodes.com/spice/download/1589/1N4148W.spice.txt), [1N4001G](https://www.diodes.com/spice/download/395/1N4001G.spice.txt) and [1N4007G](https://www.diodes.com/spice/download/344/1N4007G.spice.txt). The browser uses IS, N and RS at fixed electrical temperature. Exported SPICE decks also include the cards' BV, IBV, CJO, M and TT parameters. Browser results omit reverse breakdown and charge storage. The models do not supply manufacturer geometry. Verify the actual package, especially for surface-mount parts. The PCB uses generic through-hole envelopes.

## Heat model

The thermal solver applies average resistor and diode dissipation over the electrical simulation interval as a constant heat input. It assumes that interval is representative of the full requested exposure. Each device connects through a thermal resistance to one board node, which cools to fixed ambient. All nodes start at ambient. Implicit Euler advances the coupled system in 1024 steps. For a device with temperature T, heat capacity C, thermal resistance R, heat input P and board temperature B, the balance is C dT/dt = P − (T − B)/R. The board receives the sum of those flows and loses (B − ambient)/Rboard.

The defaults are illustrative. Enter measured or justified properties before interpreting results. The model omits capacitor ESR, inductor winding resistance, copper heating, spatial gradients, airflow fields and temperature feedback into the circuit. Use it for first-order estimates only.
