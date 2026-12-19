# FlightTrace browser workbenches

Open [FreeCAD](https://andrefp-co.github.io/flighttrace/?desk=freecad#cad) or [KiCad](https://andrefp-co.github.io/flighttrace/?desk=kicad#pcb) in a current desktop Chrome or Edge browser on Windows. No installation or terminal is needed. Allow site storage and service workers. The first launch saves the studio project and reloads the page to enable shared memory. Back up unsaved recordings first. The browser ports depend on their hosts, connectivity and available memory. Desktop add-ons, workbenches, libraries and peripheral support can differ.

The studio rail switches workspaces. On narrow screens, scroll across the navigation row. **More** opens FreeCAD, KiCad Web, World, Flight deck, Log analysis and Research. In CAD, use **Templates** to start from an aircraft or active flight and **Export** in the drawing toolbar for geometry. The project bar exports the whole project.

Use the top strip to switch editors or return to **Studio**. Switching within the same page keeps both sessions alive. Opening a different page, including Log analysis or Research, ends the session.

## FreeCAD

![FreeCAD with a FlightTrace extrusion](images/browser-freecad.jpg)

1. Select a plain extruded sketch in CAD and choose **More → FreeCAD** to open a copy in local coordinates. With no eligible sketch, choose **Start FreeCAD** and create or open a document. The initial application download is about 115 MB.
2. Edit the geometry. Leave the desired solid visible. The active document saves every 20 seconds while visible and on switching away. **Sync now** requests a save. Wait for the assembly confirmation in the footer before leaving.
3. Return to CAD. **FreeCAD · linked solid** is a mesh in metres. Subsequent changes update the same part. The original sketch remains separate. Set the linked part's mass and role yourself and check for duplicate geometry before simulating. Assembly transforms stay in FlightTrace.

Only approve **Allow and open in FreeCAD** if you can share the file with the external editor at `freecad.virtastic.app`. Opening the workspace from a URL does not approve a handoff. Once approved, the editor remains active until the document changes or the page closes. Changing the active document can replace its saved copy.

In local mode the editable FCStd lives in an IndexedDB store for that device profile. Guest mode uses a separate store. Only the working copy retains the link. Project exports, transferred revisions and imported JSON use the synced geometry and bookmarks with the native link detached. Files from the previous shared store remain intact. Because their owner cannot be established, they do not reopen automatically. Reopen a separate FCStd backup to continue editing.

**In an account session, download the FCStd before leaving the page.** The native buffer stays in memory. Working copies and cloud projects contain the synced mesh. A saved document can have a pending mesh update, for example above 40,000 triangles or during an unfinished sketch. FlightTrace does not propagate mesh edits back to the feature tree.

## KiCad

![KiCad PCB Editor with the PCBJam demo board inside FlightTrace](images/browser-kicad.jpg)

Choose a PCBJam project, then its schematic or board editor. For a first run, select **Demo Board**, **Open in PCB Editor**, then **Download & open** to load the browser package. **Download the project ZIP from PCBJam before leaving or refreshing.** The isolated session is temporary. The editor is independent of the selected FlightTrace project, even when the studio title changes. There is no automatic transfer of nets, boards or simulation models. The FlightTrace PCB tab remains a separate editor.

## Board Link

[Open Board Link](https://andrefp-co.github.io/flighttrace/?desk=board#cad). A saved linked board opens first. Otherwise the studio previews the current valid PCB build without changing the assembly. Choose **Use project PCB** to follow that circuit again.

![Board Link with the current project preview](images/studio-board.jpg)

Pick a part. **Mount in CAD** commits the preview. Once mounted, edits in the inspector update that assembly part. Only one Board Link slot is available. Check the source before replacing a mounted part.

![Board Link showing a supplier model and clearance warnings](images/board-review.jpg)

### Where changes come from

| Source | Update behavior |
| --- | --- |
| Use project PCB | Valid builds in FlightTrace's PCB editor regenerate a KiCad board in memory. The linked CAD part follows the same board ID, including after reload. Rebuild after editing the netlist. |
| Link GitHub | Paste a public GitHub or raw URL for a .kicad_pcb file. A branch opens a preview, polled around once a minute while visible. Choose **Link commit** and paste a permalink with the full 40-character commit ID. Inspect that exact snapshot before mounting. The project records its path, commit and SHA-256 digest. Pinned sources do not follow the branch. |
| Link local file | Choose a PCB or single-board ZIP in a supported browser. After mounting, changes in file size or modification time open a preview within about three seconds while visible. The CAD snapshot stays fixed pending approval. |
| Open PCB / ZIP | One snapshot, including downloaded PCBJam projects. |
| KiCad Web | PCBJam has a separate session. Unsaved edits do not stream into Board Link. Back up the ZIP before leaving. |

Use **Review changes** in the inspector to compare dimensions, outline, cutouts, package position, fit and thermal warnings, and individual pad nets. The comparison covers only the supported geometry, straight segments and pads. Verify the original in KiCad before manufacture. **Approve update** saves a **Before PCB update** revision, then replaces the mounted board. If you need to roll back, open Revisions and restore that snapshot. If the backup fails, the update stops. The digest identifies the downloaded bytes. It does not prove the designer's identity or establish release approval.

File and GitHub watches end on reload or project change. The GitHub reader enforces 12 MiB as data arrives, including when the response omits its length. Reselect the source to resume. A failed read pauses the watch. The last mounted snapshot stays in CAD. Revisions carry assignments forward by reference, footprint and value. Recheck assignments when packages change. Board Link never pushes edits back to a repository or rewrites routed copper.

### Model and fit

Select a pad, or filter by reference, value, footprint or net. Coordinates use millimetres from the upper left of the board bounds, viewed from above. Drag the 3D view to orbit, scroll to zoom and rotate past horizontal to see the other face.

The six meshes come from [Adafruit CAD Parts](https://github.com/adafruit/Adafruit_CAD_Parts/tree/0be074c1c4855bdb660f1d18809d5897756d6f3c), [MIT notice](ADAFRUIT-LICENSE.txt). They cover the 610 panel jack, 805 slide switch, 1092 tactile switch, 1426 NeoPixel stick and both 5413 magnetic connector halves. The STEP files were tessellated with occt-import-js 0.0.23, using 0.05 mm linear and 0.4 radian angular deflection. Vertices are stored in integer micrometres. The 805 has been rotated about X. Supplier STEP import uses the existing verified kernel and the project retains the mesh. Assign models manually. A library selection does not confirm electrical compatibility.

Board Link reads a single closed outer loop from straight Edge.Cuts segments, a rectangle or a polygon. Separate internal loops and circles remove substrate. Circular cutouts use 48 segments in the 3D preview and the recorded radius for fit. Open, intersecting, touching or nested cutouts and curved outlines require correction in KiCad. Reimport older snapshots to replace their rectangular bounds. The editable PCB can refresh straight outlines and circular holes from matching KiCad boards. Use Board Link to inspect polygonal cutouts.

**Fit** checks same-face axis-aligned package bounds for positive overlap, board overhang, cutout intersection and top or bottom enclosure gaps measured from the substrate faces. Default estimates use the pad bounds and a 1 mm height. Attached models use the center of their XY bounds and place their lowest point on the seating plane. Leads or overhangs can make that assumption inaccurate. Missing geometry, curved outlines, exact surfaces and arbitrary CAD enclosures are outside these checks.

**Check connector center** compares the footprint origin plus model offsets against an XY target. Error is the Euclidean distance in the board plane. **Align model to target** adjusts model offsets only. Check pin registration, Z, rotation and mating clearance separately. Assign measured mass in CAD.

### Thermal estimate

**Thermal** applies a constant loss to each independent lumped thermal resistance and capacitance. For an initial temperature equal to ambient, the estimate is `T(t) = Tamb + P R (1 - exp(-t / (R C)))`. The limit margin uses the selected time. The steady temperature assumes indefinite constant dissipation. A negative margin at the selected time raises a warning. The heat view shades component bounds, with red for a negative margin. Zero loss indicates an unpowered or uncharacterized part.

Project resistors use the simulated pulse-average dissipation when available. Other components require a loss input. Replace the illustrative 80 K/W, 1 J/K and 85 °C parameters with applicable measured or datasheet values. This model omits mutual heating, airflow, copper spreading, temperature-dependent loss and junction-to-case gradients. Use for screening only.

The Board Link preview limits are 12 MiB per board, 64 MB per archive, 1,500 footprints, 12,000 pads, 20,000 straight tracks and 40,000 imported triangles per assembly. The editable PCB supports up to 12,000 pads. When CAD capacity is tight, a visible notice identifies simplified packages, top faces or a substrate-only preview. This preserves the electrical design, routing and PCB files. STL export of reduced previews is blocked. Large projects can exceed browser autosave capacity. Export JSON if saving fails.

## Data and credits

[FreeCAD Web by Virtastic](https://freecad.virtastic.app/) and [PCBJam](https://demo.pcbjam.com/) are external applications running in frames. Their hosts receive normal network requests. The FreeCAD frame receives the selected sketch copy or saved document when opened. Files opened inside the editors are accessible to those applications. Check provider terms and data handling before sharing sensitive designs. FlightTrace does not host the editor binaries.

**Libraries** searches local reference indexes, loaded on demand, and saves up to 100 references per project. These previews omit details such as custom pad outlines. Confirm the actual pin mapping, footprint and part ratings before fabrication. References do not place devices or include 3D packages or simulation models.

- KiCad Library Team and contributors, [symbols](https://gitlab.com/kicad/libraries/kicad-symbols) and [footprints](https://gitlab.com/kicad/libraries/kicad-footprints). KiCad 10 library data adapted to compressed JSON by [catalog.py](../tools/catalog.py). The 22,911 symbol references include available pin records, inheritance and footprint links. The 15,468 footprint references include nominal pad data. Both indexes retain [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) with the [KiCad library exception](https://www.kicad.org/libraries/license/).
- 119 names and numeric densities from [FreeCAD standard materials](https://github.com/FreeCAD/FreeCAD/tree/main/src/Mod/Material), in kg/m³. Original cards credit Bernd Hahnebach, DaviKaur, David Carter, Juergen Riegel, M. Münch, Mandeep Singh, Przemo Firszt, Uwe Stöhr, Yorik van Havre, vlk and FreeCAD contributors. See individual cards for terms including [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), GPL and LGPL. Only reference facts are indexed.
